// ===================================================================
// 多言語構文辞書ビュー & サイドピックアップカード（お気に入り永続化・Python実行専用保護）
// ===================================================================

/**
 * 保存済みの辞書お気に入りを localStorage から復元する
 */
function loadDictionaryFavorites() {
    try {
        const raw = localStorage.getItem(DICT_FAVORITES_STORAGE_KEY);
        if (!raw) return;
        const favIds = JSON.parse(raw);
        if (Array.isArray(favIds)) {
            dictionaryData.forEach(item => {
                item.isFavorite = favIds.includes(item.id);
            });
        }
    } catch (e) {
        console.warn('辞書お気に入り読込スキップ:', e);
    }
}

/**
 * 現在の辞書お気に入り一覧を localStorage へ保存する
 */
function saveDictionaryFavorites() {
    try {
        const favIds = dictionaryData.filter(d => d.isFavorite).map(d => d.id);
        localStorage.setItem(DICT_FAVORITES_STORAGE_KEY, JSON.stringify(favIds));
        if (typeof sqliteSaveDictFavorites === 'function') {
            sqliteSaveDictFavorites(favIds);
        }
    } catch (e) {
        console.warn('辞書お気に入り保存エラー:', e);
    }
}

function switchCardLanguage(itemId, lang, event) {
    if (event) event.stopPropagation();
    const cardEl = document.getElementById(`dictCard-${itemId}`);
    if (!cardEl) return;

    const item = dictionaryData.find(d => d.id === itemId);
    if (!item || !item.langs[lang]) return;

    const langData = item.langs[lang];

    cardEl.querySelectorAll('.card-lang-tab').forEach(tab => {
        const isCurrent = tab.getAttribute('data-lang') === lang;
        tab.className = isCurrent
            ? 'card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-700 text-white'
            : 'card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-400 hover:text-white';
    });

    const codeEl = cardEl.querySelector('.card-syntax-code');
    const noteEl = cardEl.querySelector('.card-syntax-note');
    const titleEl = cardEl.querySelector('.card-func-title');
    const kanaEl = cardEl.querySelector('.card-func-kana');
    if (codeEl) codeEl.innerText = langData.example;
    if (noteEl) noteEl.innerText = `[${lang.toUpperCase()}] ${langData.note}`;
    if (titleEl) titleEl.innerText = langData.name;
    if (kanaEl) kanaEl.innerText = langData.kana || '';
}

function tryDictSnippetInEditor(id, event) {
    if (event) event.stopPropagation();
    const item = dictionaryData.find(d => d.id === id);
    if (!item) return;

    // 実行対象は Python のみ（AC-09）：他言語比較中の場合は Python 構文を挿入し比較例はコメントで添える
    const pyData = item.langs.python;
    const compareData = (currentSelectedLang !== 'python') ? item.langs[currentSelectedLang] : null;
    goBackFromDict();

    setTimeout(() => {
        const ed = document.getElementById('codeEditor');
        if (ed) {
            const compareComment = compareData
                ? `# 参考 (${currentSelectedLang.toUpperCase()}): ${compareData.syntax.split('\n')[0]}\n`
                : '';
            ed.value += `\n# --- [Python: ${pyData.name}] のサンプル ---\n${compareComment}${pyData.snippet}\n`;
            ed.scrollTop = ed.scrollHeight;
            if (typeof commitEditorHistorySnapshot === 'function') {
                commitEditorHistorySnapshot(true);
            }
            updateLineNumbers();
            scheduleSyntaxCheck();
            if (activeMode === 'free' && typeof scheduleProjectFileSave === 'function') {
                scheduleProjectFileSave();
            }
        }
    }, 50);
}

function jumpToTaskFromDict(taskId, event) {
    if (event) event.stopPropagation();
    navigationHistoryStack.push({
        view: 'dict-view',
        taskId: lastWorkedTaskId,
        savedCode: document.getElementById('codeEditor').value,
        projectKey: currentProjectKey,
        fileKey: currentFileKey
    });
    selectTask(taskId, true);
}

function setDictCategory(cat) {
    selectedDictCategory = cat;
    document.querySelectorAll('.dictcat-btn').forEach(btn => {
        btn.className = 'dictcat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] transition-colors';
    });
    const activeBtn = document.getElementById(`dictcat-${cat}`);
    if (activeBtn) activeBtn.className = 'dictcat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-white/[0.08] text-slate-900 dark:text-white transition-colors';
    renderDictCards();
}

function toggleDictFavoritesOnly() {
    showFavoritesOnly = !showFavoritesOnly;
    const btn = document.getElementById('dictFavFilterBtn');
    btn.className = showFavoritesOnly
        ? 'h-8 px-3 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg text-xs font-semibold border border-slate-900 dark:border-slate-100 flex items-center gap-1.5 transition-colors'
        : 'h-8 px-3 bg-white dark:bg-[#12161f] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-medium border border-slate-900/[0.09] dark:border-white/[0.09] flex items-center gap-1.5 transition-colors';
    renderDictCards();
}

function handleDictSearch() {
    const query = (document.getElementById('dictSearchInput')?.value || '').trim();
    const clearBtn = document.getElementById('clearDictSearchBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', !query);
    renderDictCards();
}

function clearDictSearch() {
    const input = document.getElementById('dictSearchInput');
    if (input) input.value = '';
    const clearBtn = document.getElementById('clearDictSearchBtn');
    if (clearBtn) clearBtn.classList.add('hidden');
    renderDictCards();
}

function toggleFavoriteItem(id, event) {
    if (event) event.stopPropagation();
    const item = dictionaryData.find(d => d.id === id);
    if (item) {
        item.isFavorite = !item.isFavorite;
        saveDictionaryFavorites();
        renderDictCards();
        renderSideDictCards();
    }
}

function openDictHelpFromConsole(keyword) {
    switchView('dict-view');
    const searchInput = document.getElementById('dictSearchInput');
    if (searchInput) {
        searchInput.value = keyword;
        handleDictSearch();
    }
}

function renderDictCards() {
    const grid = document.getElementById('dictCardGrid');
    const notice = document.getElementById('dictEmptyNotice');
    if (!grid) return;
    grid.innerHTML = '';

    const query = (document.getElementById('dictSearchInput')?.value || '').trim().toLowerCase();

    const filtered = dictionaryData.filter(item => {
        const matchCat = (selectedDictCategory === 'all' || item.category === selectedDictCategory);
        const matchFav = !showFavoritesOnly || item.isFavorite;
        const matchQuery = !query ||
            item.langs.python.name.toLowerCase().includes(query) ||
            (item.langs.java && item.langs.java.name.toLowerCase().includes(query)) ||
            item.langs.javascript.name.toLowerCase().includes(query) ||
            item.langs.c.name.toLowerCase().includes(query) ||
            item.summary.toLowerCase().includes(query) ||
            item.desc.toLowerCase().includes(query);
        return matchCat && matchFav && matchQuery;
    });

    const countBadge = document.getElementById('dictMatchCountBadge');
    if (countBadge) countBadge.innerText = `${filtered.length} 件`;

    if (filtered.length === 0) {
        notice.classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        return;
    }
    notice.classList.add('hidden');

    filtered.forEach((item, idx) => {
        const currentLangData = item.langs[currentSelectedLang] || item.langs.python;

        let relatedTasksHtml = '';
        if (item.relatedTaskIds && item.relatedTaskIds.length > 0) {
            const taskBadges = item.relatedTaskIds.map(tId => {
                const tObj = tasks.find(t => t.id === tId);
                if (!tObj) return '';
                const numLabel = String(tObj.id).padStart(2, '0');
                return `
                    <button type="button" onclick="jumpToTaskFromDict(${tObj.id}, event)" class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-900/[0.04] hover:bg-slate-900/[0.09] dark:bg-white/[0.06] dark:hover:bg-white/[0.11] text-slate-700 dark:text-slate-200 transition-colors tabular-nums" title="${escapeHtml(tObj.title)}">
                        <span>${tHtml('dict.taskBadge', { num: numLabel })}</span>
                    </button>
                `;
            }).join('');

            relatedTasksHtml = `
                <div class="pt-3 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] font-medium text-slate-400 shrink-0">${tHtml('dict.mainTasks')}</span>
                    <div class="flex flex-wrap gap-1">${taskBadges}</div>
                </div>
            `;
        } else {
            relatedTasksHtml = `
                <div class="pt-3 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400">
                    <span>${tHtml('dict.mainTasksFree')}</span>
                </div>
            `;
        }

        const localizedSummaryHtml = tHtml(`dictItems.${item.id}.summary`, {}, escapeHtml(item.summary));

        const card = document.createElement('div');
        card.id = `dictCard-${item.id}`;
        card.className = 'focus-ring task-card-item anim-card-stagger bg-white dark:bg-[#12161f] p-4 border border-slate-900/[0.08] dark:border-white/[0.08] flex flex-col justify-between gap-3.5 min-w-0';
        card.style.setProperty('--anim-delay', `${Math.min(idx * 25, 250)}ms`);
        card.innerHTML = `
            <div class="space-y-1.5 min-w-0">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <h3 class="font-semibold text-[14px] text-slate-900 dark:text-white font-mono card-func-title leading-snug truncate">${escapeHtml(currentLangData.name)}</h3>
                        ${isRubyEnabled ? `<span class="card-func-kana text-[10px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                    </div>
                    <button type="button" onclick="toggleFavoriteItem('${item.id}', event)" aria-label="お気に入り登録" title="お気に入り登録" class="p-0.5 text-slate-400 hover:text-amber-400 transition-colors shrink-0">
                        <i data-lucide="star" class="w-4 h-4 ${item.isFavorite ? 'text-amber-400 fill-amber-400' : ''}"></i>
                    </button>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 truncate leading-relaxed">${localizedSummaryHtml}</p>
            </div>

            <div class="space-y-2">
                <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[10px] font-medium text-slate-400">${tHtml('dict.langCompare')}</span>
                    <div class="flex bg-slate-900 p-0.5 rounded gap-0.5">
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'python', event)" data-lang="python" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-semibold ${currentSelectedLang === 'python' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}">Python</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'java', event)" data-lang="java" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-semibold ${currentSelectedLang === 'java' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}">Java</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'javascript', event)" data-lang="javascript" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-semibold ${currentSelectedLang === 'javascript' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}">JS</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'c', event)" data-lang="c" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-semibold ${currentSelectedLang === 'c' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}">C</button>
                    </div>
                </div>
                <div class="px-3 py-2 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-20">
                    <code class="card-syntax-code leading-snug whitespace-pre">${escapeHtml(currentLangData.example)}</code>
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 card-syntax-note">
                    [${currentSelectedLang.toUpperCase()}] ${escapeHtml(currentLangData.note)}
                </p>
            </div>

            ${relatedTasksHtml}
        `;
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

function renderSideDictCards() {
    const container = document.getElementById('sideDictCardsContainer');
    if (!container) return;
    container.innerHTML = '';

    dictionaryData.slice(0, 3).forEach(item => {
        const currentLangData = item.langs[currentSelectedLang] || item.langs.python;

        let taskLinkHtml = '';
        if (item.relatedTaskIds && item.relatedTaskIds.length > 0) {
            const firstTaskId = item.relatedTaskIds[0];
            const numLabel = String(firstTaskId).padStart(2, '0');
            taskLinkHtml = `
                <button onclick="jumpToTaskFromDict(${firstTaskId}, event); toggleDetailPanel();" class="text-[9px] text-blue-600 dark:text-blue-400 font-bold hover:underline flex items-center gap-0.5">
                    <span>${tHtml('dict.sideTaskLink', { num: numLabel })}</span>
                    <i data-lucide="chevron-right" class="w-2.5 h-2.5"></i>
                </button>
            `;
        }

        const localizedSummaryHtml = tHtml(`dictItems.${item.id}.summary`, {}, escapeHtml(item.summary));

        const card = document.createElement('div');
        card.className = 'p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded space-y-1.5';
        card.innerHTML = `
            <div class="flex items-start justify-between gap-1">
                <div class="min-w-0">
                    <span class="font-bold text-xs text-brand-600 dark:text-brand-400 font-mono block leading-snug">${escapeHtml(currentLangData.name)}</span>
                    ${isRubyEnabled && currentLangData.kana ? `<span class="text-[9px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                </div>
                ${taskLinkHtml}
            </div>
            <div class="p-1.5 rounded bg-slate-900 text-slate-200 font-mono text-[10px]">
                <code>${escapeHtml(currentLangData.example.split('\n')[0])}</code>
            </div>
            <div class="text-[9px] text-slate-400">
                【${localizedSummaryHtml}】 (${currentSelectedLang.toUpperCase()})
            </div>
        `;
        container.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

// ===================================================================
// サイド辞書パネルのアコーディオン開閉制御（初期開・閉じている間は上のパネルを下まで詰めて表示）
// ===================================================================

let isDictAccordionOpen = true;

/**
 * 辞書アコーディオンの見た目（開閉クラス・ARIA属性）を現在の状態へ同期する
 */
function syncDictAccordionUi() {
    const dictBox = document.getElementById('rightDictBox');
    const header = document.getElementById('rightDictAccordionHeader');
    if (!dictBox) return;

    dictBox.classList.toggle('dict-accordion-open', isDictAccordionOpen);
    dictBox.classList.toggle('dict-accordion-closed', !isDictAccordionOpen);
    if (header) {
        header.setAttribute('aria-expanded', isDictAccordionOpen ? 'true' : 'false');
    }
}

/**
 * サイド辞書パネルのアコーディオンを開閉する
 * @param {boolean|null} forceState true: 開く / false: 閉じる / null: トグル
 */
function toggleDictAccordion(forceState = null) {
    isDictAccordionOpen = (typeof forceState === 'boolean') ? forceState : !isDictAccordionOpen;
    syncDictAccordionUi();
    if (isDictAccordionOpen && typeof ensureDockSpaceForOpenedAccordion === 'function') {
        ensureDockSpaceForOpenedAccordion('dict');
    }
    if (typeof applySavedPanelSizes === 'function') {
        applySavedPanelSizes();
    } else if (typeof syncDockVerticalFill === 'function') {
        syncDockVerticalFill();
    }
    if (isDictAccordionOpen) {
        const dictBox = document.getElementById('rightDictBox');
        if (dictBox) {
            requestAnimationFrame(() => dictBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
        }
    }
    if (window.lucide) lucide.createIcons();
}