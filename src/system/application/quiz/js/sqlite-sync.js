/* 学習データの保存先を SQLite (server.py の /api/data, /api/state, /api/prefs) にする。
 *
 * - 起動時 (boot): サーバーのデータを読み込み、従来コードが読む localStorage に反映する。
 *     サーバーが空でこのブラウザに既存データがあれば、そのまま SQLite へ移行する。
 * - 保存時: localStorage (バックアップ兼キャッシュ) に書き、少し待ってから SQLite へ送る。
 * - サーバーに繋がらない (file:// で開いた等) 場合は、従来どおり localStorage のみで動く。
 */
(function () {
    'use strict';

    const KEYS = {
        state: { ls: 'app_quiz_state_v05', dirty: 'app_quiz_state_dirty', url: '/api/state' },
        prefs: { ls: 'app_quiz_prefs_v05', dirty: 'app_quiz_prefs_dirty', url: '/api/prefs' }
    };
    const DEBOUNCE_MS = 400;
    const RETRY_MS = 5000;
    const KEEPALIVE_LIMIT = 60000; // fetch keepalive の本文上限(約64KB)に収める

    let serverMode = false;
    const latest = { state: null, prefs: null };   // 最後に保存要求された JSON 文字列
    const timers = { state: null, prefs: null };
    const inflight = { state: false, prefs: false };
    const again = { state: false, prefs: false };

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* 無視 */ } }

    // ---- 画面右下の小さな状態表示 ----
    let statusTimer = null;
    function showStatus(text, kind, autoHideMs) {
        let el = document.getElementById('sqlite-sync-status');
        if (!text) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('div');
            el.id = 'sqlite-sync-status';
            el.setAttribute('role', 'status');
            el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99999;max-width:min(90vw,420px);' +
                'padding:8px 12px;border-radius:8px;font:12px/1.5 system-ui,sans-serif;color:#fff;' +
                'box-shadow:0 2px 10px rgba(0,0,0,.35);pointer-events:none;';
            (document.body || document.documentElement).appendChild(el);
        }
        el.textContent = text;
        el.style.background = kind === 'error' ? '#b91c1c' : kind === 'warn' ? '#a16207' : '#047857';
        clearTimeout(statusTimer);
        if (autoHideMs) statusTimer = setTimeout(() => showStatus(null), autoHideMs);
    }

    // ---- 送信 ----
    async function flush(kind, unloading) {
        const cfg = KEYS[kind];
        if (!serverMode || latest[kind] == null) return;
        if (inflight[kind]) { again[kind] = true; return; }
        inflight[kind] = true;
        const sent = latest[kind];
        let retry = false;
        try {
            const res = await fetch(cfg.url, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: '{"' + kind + '":' + sent + '}',
                keepalive: !!unloading && sent.length < KEEPALIVE_LIMIT
            });
            if (!res.ok) {
                let msg = 'HTTP ' + res.status;
                try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (e) { /* 本文なし */ }
                retry = res.status >= 500;
                const err = new Error(msg);
                err.fatal = !retry;
                throw err;
            }
            if (latest[kind] === sent) lsDel(cfg.dirty);   // 送信中に新しい変更が無ければ「同期済み」
            showStatus(null);
        } catch (e) {
            retry = e.fatal ? false : true;
            console.warn('[sqlite-sync] 保存に失敗:', e);
            showStatus('SQLiteへの保存に失敗しました: ' + (e.message || e) +
                (retry ? '（自動で再試行します）' : ''), 'error');
            if (retry) { clearTimeout(timers[kind]); timers[kind] = setTimeout(() => flush(kind), RETRY_MS); }
        } finally {
            inflight[kind] = false;
            if (again[kind]) { again[kind] = false; flush(kind, unloading); }
        }
    }

    function save(kind, json) {
        const cfg = KEYS[kind];
        latest[kind] = json;
        const ok = lsSet(cfg.ls, json);
        lsSet(cfg.dirty, '1');
        if (!serverMode) {
            if (!ok) showStatus('保存できませんでした（ブラウザの保存容量が不足しています）。サーバー経由で開くと SQLite に保存できます。', 'error');
            return;
        }
        clearTimeout(timers[kind]);
        timers[kind] = setTimeout(() => flush(kind), DEBOUNCE_MS);
    }

    function flushPending() {
        ['state', 'prefs'].forEach(kind => {
            if (timers[kind]) { clearTimeout(timers[kind]); timers[kind] = null; flush(kind, true); }
        });
    }
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPending(); });

    // ---- 起動時の読み込み ----
    async function fetchServerData() {
        if (location.protocol !== 'http:' && location.protocol !== 'https:') return null;
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 4000);
        try {
            const res = await fetch('/api/data', { cache: 'no-store', signal: ctl.signal });
            if (!res.ok) return null;
            const data = await res.json();
            return data && data.app === 'quiz-share' ? data : null;
        } catch (e) {
            return null;
        } finally { clearTimeout(t); }
    }

    async function boot() {
        const data = await fetchServerData();
        if (!data) {
            serverMode = false;
            if (location.protocol === 'http:' || location.protocol === 'https:') {
                showStatus('サーバーに接続できないため、データはこのブラウザ内にのみ保存されます。', 'warn', 8000);
            }
            return;
        }
        serverMode = true;
        let migrated = false;
        ['state', 'prefs'].forEach(kind => {
            const cfg = KEYS[kind];
            const serverVal = data[kind];
            const localRaw = lsGet(cfg.ls);
            const unsynced = lsGet(cfg.dirty) === '1';
            if (serverVal != null && !(unsynced && localRaw != null)) {
                // 通常: SQLite が正。localStorage(従来コードの読み込み元)へ反映する
                lsSet(cfg.ls, JSON.stringify(serverVal));
                lsDel(cfg.dirty);
            } else if (localRaw != null) {
                // 未送信の変更が残っている / サーバーがまだ空でこのブラウザに既存データがある → SQLite へ送る
                if (serverVal == null && kind === 'state') migrated = true;
                latest[kind] = localRaw;
                lsSet(cfg.dirty, '1');
                flush(kind);
            }
        });
        if (migrated) showStatus('このブラウザの既存データを SQLite（db/app.db）に移行しました。', 'ok', 6000);
    }

    window.QuizSync = {
        boot,
        saveState: json => save('state', json),
        savePrefs: json => save('prefs', json),
        isServerMode: () => serverMode
    };
})();
