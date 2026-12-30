/* =====================================================================
 * デッキ共有機能
 *  - 共有リンク (#share=...) : デッキ内容を圧縮して URL のハッシュに埋め込む
 *  - ファイル共有           : .quizdeck.json の書き出し / 取り込み
 *  - 取り込み               : リンク・コード貼り付け・ファイルから新規デッキとして追加
 *
 * 共有するのは「デッキ名・説明・種類・問題内容」のみ。
 * 学習進捗(stage/due)・メモ・学習履歴・テスト履歴は共有しません。
 * 取り込んだ問題は常に新規扱い(stage 0 / 今日出題)で、既存デッキは上書きしません。
 * ===================================================================== */
(function () {
    'use strict';

    const SHARE_FORMAT = 'quiz-deck';
    const SHARE_VERSION = 1;
    const MAX_QUESTIONS = 2000;
    const MAX_TEXT = 5000;
    const MAX_OPTIONS = 10;
    // ブラウザ/チャットアプリで安全に扱える URL 長の目安
    const LINK_WARN_LENGTH = 8000;
    const LINK_MAX_LENGTH = 60000;

    let pendingImport = null; // { deck, questions }

    // ---------- Base64URL / 圧縮 ----------
    function bytesToB64url(bytes) {
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function b64urlToBytes(str) {
        let s = str.replace(/-/g, '+').replace(/_/g, '/');
        while (s.length % 4) s += '=';
        const bin = atob(s);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
    }

    async function streamBytes(bytes, stream) {
        const out = new Blob([bytes]).stream().pipeThrough(stream);
        return new Uint8Array(await new Response(out).arrayBuffer());
    }

    async function encodePayload(obj) {
        const raw = new TextEncoder().encode(JSON.stringify(obj));
        if (typeof CompressionStream === 'function') {
            try {
                const z = await streamBytes(raw, new CompressionStream('deflate-raw'));
                return 'z.' + bytesToB64url(z);
            } catch (e) { /* 非圧縮にフォールバック */ }
        }
        return 'r.' + bytesToB64url(raw);
    }

    async function decodePayload(code) {
        const idx = code.indexOf('.');
        if (idx < 0) throw new Error('bad code');
        const kind = code.slice(0, idx);
        const bytes = b64urlToBytes(code.slice(idx + 1));
        let raw;
        if (kind === 'z') {
            if (typeof DecompressionStream !== 'function') throw new Error('unsupported');
            raw = await streamBytes(bytes, new DecompressionStream('deflate-raw'));
        } else if (kind === 'r') {
            raw = bytes;
        } else {
            throw new Error('bad code');
        }
        return JSON.parse(new TextDecoder().decode(raw));
    }

    // ---------- 共有データの作成 / 検証 ----------
    function buildSharePayload(deckId) {
        const deck = (state.decks || []).find(d => d.id === deckId);
        if (!deck) return null;
        const questions = (state.questions || []).filter(q => q.deckId === deckId).map(q => {
            const o = { format: q.format };
            if (q.format === 'CARD') { o.front = q.front; o.back = q.back; }
            else if (q.format === 'QUIZ_SINGLE') { o.prompt = q.prompt; o.options = q.options; o.correctIndex = q.correctIndex; }
            else if (q.format === 'QUIZ_TEXT') { o.prompt = q.prompt; o.textCorrect = q.textCorrect; }
            if (q.explanation) o.explanation = q.explanation;
            return o;
        });
        return {
            app: SHARE_FORMAT,
            v: SHARE_VERSION,
            deck: { name: deck.name || '', desc: deck.desc || '', type: getDeckType(deck) },
            questions
        };
    }

    function str(v, max = MAX_TEXT) {
        return typeof v === 'string' ? v.slice(0, max) : '';
    }

    // 外部から来たデータは信頼せず、形式を厳密に検証して作り直す
    function sanitizePayload(data) {
        if (!data || data.app !== SHARE_FORMAT || !data.deck || !Array.isArray(data.questions)) {
            throw new Error('このデータはデッキ共有形式ではありません。');
        }
        if (typeof data.v === 'number' && data.v > SHARE_VERSION) {
            throw new Error('新しいバージョンのアプリで作成された共有データです。アプリを更新してください。');
        }
        const name = str(data.deck.name, 100).trim();
        if (!name) throw new Error('デッキ名が空のため取り込めません。');
        const type = data.deck.type === 'test' ? 'test' : 'study';
        const deck = { name, desc: str(data.deck.desc, 500).trim(), type };

        let skipped = 0;
        const questions = [];
        data.questions.slice(0, MAX_QUESTIONS).forEach(q => {
            if (!q || typeof q !== 'object') { skipped++; return; }
            const explanation = str(q.explanation);
            if (q.format === 'CARD') {
                const front = str(q.front).trim(), back = str(q.back).trim();
                if (!front || !back || type === 'test') { skipped++; return; } // テストデッキはカード不可
                questions.push({ format: 'CARD', front, back, explanation });
            } else if (q.format === 'QUIZ_SINGLE') {
                const prompt = str(q.prompt).trim();
                const options = Array.isArray(q.options) ? q.options.slice(0, MAX_OPTIONS).map(o => str(o, 500)) : [];
                const ci = q.correctIndex;
                if (!prompt || options.length < 2 || options.some(o => !o.trim()) ||
                    !Number.isInteger(ci) || ci < 0 || ci >= options.length) { skipped++; return; }
                questions.push({ format: 'QUIZ_SINGLE', prompt, options, correctIndex: ci, explanation });
            } else if (q.format === 'QUIZ_TEXT') {
                const prompt = str(q.prompt).trim(), textCorrect = str(q.textCorrect, 500).trim();
                if (!prompt || !textCorrect) { skipped++; return; }
                questions.push({ format: 'QUIZ_TEXT', prompt, textCorrect, explanation });
            } else {
                skipped++;
            }
        });
        skipped += Math.max(0, data.questions.length - MAX_QUESTIONS);
        if (questions.length === 0) throw new Error('取り込める問題がありませんでした。');
        return { deck, questions, skipped };
    }


    // ---------- ローカル共有ライブラリ (server.py 経由) ----------
    let libraryAvailable = null; // null=未確認

    async function apiFetch(path, options) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 8000);
        try {
            const res = await fetch(path, { ...options, signal: ctl.signal });
            let data = null;
            try { data = await res.json(); } catch (e) { /* 本文なし */ }
            if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
            return data;
        } finally { clearTimeout(timer); }
    }

    async function detectLibrary() {
        if (location.protocol !== 'http:' && location.protocol !== 'https:') { libraryAvailable = false; return false; }
        try {
            const h = await apiFetch('/api/health');
            libraryAvailable = !!(h && h.app === 'quiz-share');
        } catch (e) { libraryAvailable = false; }
        return libraryAvailable;
    }

    function getPublisherName() {
        try { return localStorage.getItem('app_quiz_publisher') || ''; } catch (e) { return ''; }
    }
    function setPublisherName(v) {
        try { localStorage.setItem('app_quiz_publisher', v); } catch (e) { /* 保存できなくても続行 */ }
    }

    async function publishDeckToLibrary() {
        const payload = buildSharePayload(shareDeckId);
        if (!payload) return;
        const btn = $('share-publish-btn');
        const publisher = $('share-publisher-input').value.trim();
        setPublisherName(publisher);
        btn.disabled = true;
        try {
            await apiFetch('/api/shared-decks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ publisher, payload })
            });
            showStatus('share-status', '共有ライブラリに公開しました。他の端末の「デッキを取り込む」に表示されます。', 'ok');
        } catch (e) {
            showStatus('share-status', `公開に失敗しました: ${e.message}`, 'error');
        } finally { btn.disabled = false; }
    }

    function renderLibraryList(decks) {
        const list = $('import-library-list');
        list.textContent = '';
        if (!decks.length) {
            const empty = document.createElement('div');
            empty.className = 'text-[11px] text-slate-500 italic py-2';
            empty.textContent = 'まだ公開されたデッキはありません';
            list.appendChild(empty);
            return;
        }
        decks.forEach(d => {
            const row = document.createElement('div');
            row.className = 'flex items-stretch gap-1.5';

            const pick = document.createElement('button');
            pick.type = 'button';
            pick.className = 'flex-1 min-w-0 text-left px-3 py-2 rounded-lg border border-cyber-border bg-cyber-bg hover:border-cyber-cyan transition-colors';
            const title = document.createElement('div');
            title.className = 'font-bold text-white truncate';
            title.textContent = d.name;
            const meta = document.createElement('div');
            meta.className = 'text-[10px] font-mono text-slate-400 truncate';
            meta.textContent = `${d.deck_type === 'test' ? '📝 テスト' : '📚 学習'} ／ ${d.question_count} 問` +
                (d.publisher ? ` ／ ${d.publisher}` : '') + ` ／ ${String(d.created_at).slice(0, 16)}`;
            pick.append(title, meta);
            pick.addEventListener('click', () => pickLibraryDeck(d.id));

            const del = document.createElement('button');
            del.type = 'button';
            del.title = 'ライブラリから削除';
            del.setAttribute('aria-label', `${d.name} をライブラリから削除`);
            del.className = 'shrink-0 px-2 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 text-[11px]';
            del.textContent = '削除';
            del.addEventListener('click', () => deleteLibraryDeck(d));

            row.append(pick, del);
            list.appendChild(row);
        });
    }

    async function refreshSharedLibrary() {
        const section = $('import-library-section');
        if (libraryAvailable === null) await detectLibrary();
        section.classList.toggle('hidden', !libraryAvailable);
        if (!libraryAvailable) return;
        try {
            const data = await apiFetch('/api/shared-decks');
            renderLibraryList(Array.isArray(data.decks) ? data.decks : []);
        } catch (e) {
            showStatus('import-status', `共有ライブラリを読み込めませんでした: ${e.message}`, 'error');
        }
    }

    async function pickLibraryDeck(id) {
        $('import-code-input').value = '';
        try {
            const data = await apiFetch(`/api/shared-decks/${encodeURIComponent(id)}`);
            showImportPreview(sanitizePayload(data));
        } catch (e) {
            pendingImport = null;
            $('import-preview').classList.add('hidden');
            showStatus('import-status', e && e.message ? e.message : 'デッキを取得できませんでした。', 'error');
        }
    }

    async function deleteLibraryDeck(d) {
        if (!confirm(`「${d.name}」を共有ライブラリから削除しますか？\n他の人も取り込めなくなります（取り込み済みのデッキには影響しません）。`)) return;
        try {
            await apiFetch(`/api/shared-decks/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
            await refreshSharedLibrary();
        } catch (e) {
            showStatus('import-status', `削除に失敗しました: ${e.message}`, 'error');
        }
    }

    // ---------- 共有モーダル ----------
    let shareDeckId = null;
    let shareLinkCache = '';

    function $(id) { return document.getElementById(id); }

    function showStatus(id, message, kind) {
        const el = $(id);
        if (!el) return;
        el.textContent = message || '';
        el.className = 'text-[11px] leading-relaxed min-h-[1rem] ' +
            (kind === 'error' ? 'text-red-400' : kind === 'warn' ? 'text-amber-400' : 'text-emerald-400');
    }

    async function openShareDeckModal(deckId) {
        const id = deckId || (typeof selectedDeckIdForManage !== 'undefined' ? selectedDeckIdForManage : null);
        const payload = id ? buildSharePayload(id) : null;
        if (!payload) { alert('共有するデッキが見つかりません。'); return; }
        if (payload.questions.length === 0) {
            alert('このデッキには問題がありません。問題を追加してから共有してください。');
            return;
        }
        shareDeckId = id;
        shareLinkCache = '';
        $('share-deck-name').textContent = payload.deck.name || '名称未設定';
        $('share-deck-count').textContent = `${payload.questions.length} 問`;
        $('share-link-input').value = '生成中...';
        showStatus('share-status', '');
        $('share-native-btn').classList.toggle('hidden', !navigator.share);
        $('share-publisher-input').value = getPublisherName();
        $('share-library-section').classList.add('hidden');
        openModal('modal-share-deck');
        detectLibrary().then(ok => $('share-library-section').classList.toggle('hidden', !ok));
        if (window.lucide) lucide.createIcons();

        try {
            const code = await encodePayload(payload);
            const base = location.protocol === 'file:' ? location.href.split('#')[0] : (location.origin + location.pathname + location.search);
            shareLinkCache = `${base}#share=${code}`;
            $('share-link-input').value = shareLinkCache;
            if (shareLinkCache.length > LINK_MAX_LENGTH) {
                showStatus('share-status', 'データが大きすぎてリンクでは共有できません。「ファイルで共有」を使ってください。', 'error');
            } else if (shareLinkCache.length > LINK_WARN_LENGTH) {
                showStatus('share-status', 'リンクが長いため、アプリによっては途中で切れる場合があります。確実に送るには「ファイルで共有」がおすすめです。', 'warn');
            }
            if (location.protocol === 'file:') {
                showStatus('share-status', 'このアプリをファイルとして開いているため、リンクは同じパソコンでしか使えません。他の人に送るには「ファイルで共有」を使うか、server.py を起動して http:// で開いてください。', 'warn');
            }
        } catch (e) {
            $('share-link-input').value = '';
            showStatus('share-status', 'リンクの生成に失敗しました。', 'error');
        }
    }

    async function copyShareLink() {
        const text = shareLinkCache;
        if (!text || text.length > LINK_MAX_LENGTH) return;
        try {
            await navigator.clipboard.writeText(text);
        } catch (e) {
            const input = $('share-link-input');
            input.focus(); input.select();
            try { document.execCommand('copy'); } catch (_) { /* 手動コピー */ }
        }
        showStatus('share-status', 'リンクをコピーしました。', 'ok');
    }

    async function nativeShareDeck() {
        if (!navigator.share || !shareLinkCache) return;
        const deck = (state.decks || []).find(d => d.id === shareDeckId);
        try {
            await navigator.share({ title: `デッキ「${deck ? deck.name : ''}」`, text: 'クイズアプリのデッキを共有します', url: shareLinkCache });
        } catch (e) { /* キャンセルは無視 */ }
    }

    function safeFileName(name) {
        return (name || 'deck').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 50) || 'deck';
    }

    // デッキ1つをJSONファイルとして保存する (共有画面・JSON入出力タブ共通)
    function exportDeckJSON(deckId) {
        const payload = buildSharePayload(deckId);
        if (!payload) { alert('デッキが見つかりません。'); return false; }
        if (payload.questions.length === 0) { alert('このデッキには問題がないため書き出せません。'); return false; }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeFileName(payload.deck.name)}.quizdeck.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
    }

    function downloadDeckFile() {
        if (exportDeckJSON(shareDeckId)) {
            showStatus('share-status', 'ファイルを書き出しました。相手に送って「デッキを取り込む」から読み込んでもらってください。', 'ok');
        }
    }

    // ---------- JSON入出力タブ ----------
    let jsonDeckSearch = '';
    let jsonDeckTypeFilter = 'ALL';

    const CHIP_ON = ['bg-cyber-cyan/15', 'border-cyber-cyan', 'text-cyber-cyan'];
    const CHIP_OFF = ['bg-cyber-surface', 'border-cyber-border', 'text-slate-400'];

    // 検索用の正規化: 全角/半角・大文字/小文字・ひらがな/カタカナの違いを無視する
    function normalizeForSearch(text) {
        return String(text || '')
            .normalize('NFKC') // 全角英数→半角、半角カナ→全角カナ、濁点の結合など
            .toLocaleLowerCase()
            .replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60)); // カタカナ→ひらがな
    }

    function setJsonDeckSearch(v) { jsonDeckSearch = String(v || ''); renderJsonTab(); }
    function setJsonDeckTypeFilter(f) { jsonDeckTypeFilter = ['study', 'test'].includes(f) ? f : 'ALL'; renderJsonTab(); }

    function renderJsonTab() {
        const list = $('json-deck-list');
        if (!list) return;
        list.textContent = '';
        const allDecks = Array.isArray(state.decks) ? state.decks : [];

        // 種類チップ(件数と選択状態)
        const counts = {
            ALL: allDecks.length,
            study: allDecks.filter(d => getDeckType(d) === 'study').length,
            test: allDecks.filter(d => getDeckType(d) === 'test').length
        };
        document.querySelectorAll('#json-deck-type-filter .json-type-chip').forEach(chip => {
            const f = chip.dataset.filter;
            const on = f === jsonDeckTypeFilter;
            CHIP_ON.forEach(c => chip.classList.toggle(c, on));
            CHIP_OFF.forEach(c => chip.classList.toggle(c, !on));
            chip.setAttribute('aria-pressed', String(on));
            const cnt = chip.querySelector('[data-count-for]');
            if (cnt) cnt.textContent = String(counts[f] ?? 0);
        });

        // 空白区切りの複数語は AND 検索(例: 「えいたんご basic」)
        const terms = normalizeForSearch(jsonDeckSearch).split(/\s+/).filter(Boolean);
        const decks = allDecks.filter(d => {
            if (jsonDeckTypeFilter !== 'ALL' && getDeckType(d) !== jsonDeckTypeFilter) return false;
            if (!terms.length) return true;
            const haystack = normalizeForSearch(`${d.name || ''} ${d.desc || ''}`);
            return terms.every(t => haystack.includes(t));
        });
        const countEl = $('json-deck-count');
        if (countEl) countEl.textContent = `${decks.length} / ${allDecks.length} デッキ`;

        if (!decks.length) {
            const empty = document.createElement('div');
            empty.className = 'md:col-span-2 text-xs text-slate-500 italic py-2';
            empty.textContent = allDecks.length ? '条件に合うデッキがありません' : 'デッキがありません';
            list.appendChild(empty);
            return;
        }
        decks.forEach(deck => {
            const count = (state.questions || []).filter(q => q.deckId === deck.id).length;
            const row = document.createElement('div');
            row.className = 'flex items-center justify-between gap-3 rounded-lg border border-cyber-border bg-cyber-bg px-3.5 py-2.5';

            const info = document.createElement('div');
            info.className = 'min-w-0';
            const name = document.createElement('div');
            name.className = 'text-sm font-bold text-white truncate';
            name.textContent = deck.name || '名称未設定';
            const meta = document.createElement('div');
            meta.className = 'text-[11px] font-mono text-slate-400 mt-0.5';
            meta.textContent = `${getDeckType(deck) === 'test' ? '📝 テストデッキ' : '📚 学習デッキ'} ／ ${count} 問`;
            info.append(name, meta);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'shrink-0 px-3 py-2 rounded-lg border text-xs font-mono font-bold flex items-center gap-1.5 transition-all ' +
                (count ? 'bg-cyber-surface hover:bg-cyber-card border-cyber-cyan/50 text-cyber-cyan'
                       : 'bg-cyber-surface border-cyber-border text-slate-600 cursor-not-allowed');
            btn.disabled = !count;
            if (!count) btn.title = '問題がないため書き出せません';
            btn.setAttribute('aria-label', `${deck.name || '名称未設定'} をJSONで保存`);
            const icon = document.createElement('i');
            icon.setAttribute('data-lucide', 'download');
            icon.className = 'w-4 h-4';
            btn.append(icon, document.createTextNode(' JSON保存'));
            btn.addEventListener('click', () => exportDeckJSON(deck.id));

            row.append(info, btn);
            list.appendChild(row);
        });
        if (window.lucide) lucide.createIcons();
    }

    // タブからのデッキJSON取り込み: 取り込みモーダルを開いてファイルの内容をプレビュー
    function importDeckJsonFromTab(event) {
        openImportDeckModal();
        importDeckFromFile(event);
    }

    // ---------- 取り込み ----------
    function openImportDeckModal() {
        $('import-code-input').value = '';
        showStatus('import-status', '');
        $('import-preview').classList.add('hidden');
        $('import-confirm-btn').disabled = true;
        $('import-confirm-btn').classList.add('opacity-40', 'cursor-not-allowed');
        pendingImport = null;
        openModal('modal-import-deck');
        if (window.lucide) lucide.createIcons();
        refreshSharedLibrary().then(() => { if (window.lucide) lucide.createIcons(); });
    }

    function showImportPreview(parsed) {
        pendingImport = parsed;
        const typeLabel = parsed.deck.type === 'test' ? '📝 テストデッキ' : '📚 学習デッキ';
        $('import-preview-name').textContent = parsed.deck.name;
        $('import-preview-desc').textContent = parsed.deck.desc || '説明なし';
        $('import-preview-meta').textContent = `${typeLabel} ／ ${parsed.questions.length} 問`;
        $('import-preview').classList.remove('hidden');
        const btn = $('import-confirm-btn');
        btn.disabled = false;
        btn.classList.remove('opacity-40', 'cursor-not-allowed');
        if (parsed.skipped > 0) {
            showStatus('import-status', `${parsed.skipped} 問は形式が不正なため除外されます。`, 'warn');
        } else {
            showStatus('import-status', '');
        }
    }

    function extractCode(text) {
        const t = (text || '').trim();
        const m = t.match(/[#&?]share=([A-Za-z0-9_\-.]+)/);
        if (m) return m[1];
        return /^[zr]\.[A-Za-z0-9_\-]+$/.test(t) ? t : '';
    }

    async function previewFromInput() {
        pendingImport = null;
        $('import-preview').classList.add('hidden');
        const text = $('import-code-input').value;
        if (!text.trim()) { showStatus('import-status', ''); return; }
        const code = extractCode(text);
        if (!code) { showStatus('import-status', '共有リンクまたは共有コードを貼り付けてください。', 'error'); return; }
        try {
            showImportPreview(sanitizePayload(await decodePayload(code)));
        } catch (e) {
            showStatus('import-status', e && e.message && /デッキ|取り込|バージョン/.test(e.message)
                ? e.message : '共有データを読み取れませんでした。リンクが途中で切れていないか確認してください。', 'error');
        }
    }

    function importDeckFromFile(event) {
        const input = event.target;
        const file = input.files && input.files[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            showStatus('import-status', 'ファイルが大きすぎます（上限 5MB）。', 'error');
            input.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = e => {
            try {
                const data = JSON.parse(e.target.result);
                if (data && Array.isArray(data.decks) && !data.deck) {
                    throw new Error('これは全データのバックアップです。設定画面の「復元」から読み込んでください。');
                }
                $('import-code-input').value = '';
                showImportPreview(sanitizePayload(data));
            } catch (err) {
                const known = err && err.message && /デッキ|取り込|バージョン|バックアップ/.test(err.message);
                showStatus('import-status', known ? err.message : 'ファイルを読み取れませんでした。', 'error');
            }
            input.value = '';
        };
        reader.readAsText(file);
    }

    function uniqueDeckName(base) {
        const names = new Set((state.decks || []).map(d => d.name));
        if (!names.has(base)) return base;
        let n = 2;
        while (names.has(`${base} (${n})`)) n++;
        return `${base} (${n})`;
    }

    function confirmImportDeck() {
        if (!pendingImport) return;
        const { deck, questions } = pendingImport;
        const stamp = Date.now();
        const today = getLocalDateStr();
        const deckId = `deck-${stamp}`;
        const newDeck = { id: deckId, name: uniqueDeckName(deck.name), desc: deck.desc, type: deck.type, createdAt: today };
        if (deck.type === 'test') newDeck.testHistory = [];
        state.decks.push(newDeck);
        questions.forEach((q, i) => {
            state.questions.push({ ...q, id: `q-${stamp}-${i}`, deckId, stage: 0, due: today, notes: [] });
        });
        saveState();
        pendingImport = null;
        closeModal('modal-import-deck');
        if (location.hash.startsWith('#share=')) {
            history.replaceState(null, '', location.pathname + location.search);
        }
        renderDashboard();
        renderCrudTab();
        renderJsonTab();
        alert(`デッキ「${newDeck.name}」（${questions.length} 問）を取り込みました。`);
    }

    // 共有リンクから開かれた場合は自動で取り込みモーダルを開く
    async function handleIncomingShareLink() {
        const m = location.hash.match(/^#share=([A-Za-z0-9_\-.]+)$/);
        if (!m) return;
        openImportDeckModal();
        $('import-code-input').value = location.href;
        await previewFromInput();
    }

    window.openShareDeckModal = openShareDeckModal;
    window.copyShareLink = copyShareLink;
    window.nativeShareDeck = nativeShareDeck;
    window.downloadDeckFile = downloadDeckFile;
    window.openImportDeckModal = openImportDeckModal;
    window.previewFromInput = previewFromInput;
    window.importDeckFromFile = importDeckFromFile;
    window.confirmImportDeck = confirmImportDeck;
    window.exportDeckJSON = exportDeckJSON;
    window.renderJsonTab = renderJsonTab;
    window.setJsonDeckSearch = setJsonDeckSearch;
    window.setJsonDeckTypeFilter = setJsonDeckTypeFilter;
    window.importDeckJsonFromTab = importDeckJsonFromTab;
    window.publishDeckToLibrary = publishDeckToLibrary;
    window.refreshSharedLibrary = refreshSharedLibrary;

    document.addEventListener('DOMContentLoaded', () => {
        const input = $('import-code-input');
        if (input) input.addEventListener('input', previewFromInput);
        handleIncomingShareLink();
    });
    window.addEventListener('hashchange', handleIncomingShareLink);
})();
