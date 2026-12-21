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
            ? 'card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-600 text-white'
            : 'card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold text-slate-400 hover:text-white';
    });

    const codeEl = cardEl.querySelector('.card-syntax-code');
    const noteEl = cardEl.querySelector('.card-syntax-note');
    const titleEl = cardEl.querySelector('.card-func-title');
    if (codeEl) codeEl.innerText = langData.example;
    if (noteEl) noteEl.innerText = `💡 [${lang.toUpperCase()}] ${langData.note}`;
    if (titleEl) titleEl.innerText = langData.name;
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
        btn.className = 'dictcat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800';
    });
    const activeBtn = document.getElementById(`dictcat-${cat}`);
    if (activeBtn) activeBtn.className = 'dictcat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400';
    renderDictCards();
}

function toggleDictFavoritesOnly() {
    showFavoritesOnly = !showFavoritesOnly;
    const btn = document.getElementById('dictFavFilterBtn');
    btn.className = showFavoritesOnly
        ? 'px-2.5 py-1.5 bg-amber-500 text-white rounded-lg text-xs font-bold border border-amber-600 flex items-center gap-1 shadow-xs'
        : 'px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 flex items-center gap-1';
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

    filtered.forEach(item => {
        const currentLangData = item.langs[currentSelectedLang] || item.langs.python;

        let relatedTasksHtml = '';
        if (item.relatedTaskIds && item.relatedTaskIds.length > 0) {
            const taskBadges = item.relatedTaskIds.map(tId => {
                const tObj = tasks.find(t => t.id === tId);
                if (!tObj) return '';
                const numLabel = String(tObj.id).padStart(2, '0');
                return `
                    <button type="button" onclick="jumpToTaskFromDict(${tObj.id}, event)" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 transition-colors" title="「${escapeHtml(tObj.title)}」を解く">
                        <span>課題${numLabel}</span>
                        <i data-lucide="chevron-right" class="w-3 h-3"></i>
                    </button>
                `;
            }).join('');

            relatedTasksHtml = `
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 flex-wrap">
                    <span class="text-[11px] font-bold text-slate-400 shrink-0">主な課題:</span>
                    <div class="flex flex-wrap gap-1">${taskBadges}</div>
                </div>
            `;
        } else {
            relatedTasksHtml = `
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                    <span>主な課題: 自由制作・応用</span>
                </div>
            `;
        }

        // 課題演習カードと同じ微角丸(5px)・フラット単色・すっきり3段構成へ統一
        const card = document.createElement('div');
        card.id = `dictCard-${item.id}`;
        card.className = 'focus-ring task-card-item bg-white dark:bg-slate-900 p-3 border border-slate-200/90 dark:border-slate-800/90 shadow-xs flex flex-col justify-between gap-2.5 min-w-0';
        card.innerHTML = `
            <div class="space-y-1 min-w-0">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <h3 class="font-extrabold text-sm text-slate-900 dark:text-white font-mono card-func-title leading-snug truncate">${escapeHtml(currentLangData.name)}</h3>
                        ${isKidMode ? `<span class="text-[10px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                    </div>
                    <button type="button" onclick="toggleFavoriteItem('${item.id}', event)" aria-label="お気に入り登録" title="お気に入り登録" class="p-0.5 text-slate-400 hover:text-amber-400 transition-colors shrink-0">
                        <i data-lucide="star" class="w-4 h-4 ${item.isFavorite ? 'text-amber-400 fill-amber-400' : ''}"></i>
                    </button>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 truncate" title="${escapeHtml(item.summary)}">${escapeHtml(item.summary)}</p>
            </div>

            <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[10px] font-bold text-slate-400">言語比較</span>
                    <div class="flex bg-slate-900 p-0.5 rounded gap-0.5">
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'python', event)" data-lang="python" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold ${currentSelectedLang === 'python' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">Python</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'java', event)" data-lang="java" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold ${currentSelectedLang === 'java' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">Java</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'javascript', event)" data-lang="javascript" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold ${currentSelectedLang === 'javascript' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">JS</button>
                        <button type="button" onclick="switchCardLanguage('${item.id}', 'c', event)" data-lang="c" class="card-lang-tab px-1.5 py-0.5 rounded text-[10px] font-bold ${currentSelectedLang === 'c' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}">C</button>
                    </div>
                </div>
                <div class="px-2.5 py-2 rounded bg-slate-900 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-20">
                    <code class="card-syntax-code leading-snug whitespace-pre">${escapeHtml(currentLangData.example)}</code>
                </div>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-2 card-syntax-note">
                    💡 [${currentSelectedLang.toUpperCase()}] ${escapeHtml(currentLangData.note)}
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
            taskLinkHtml = `
                <button onclick="jumpToTaskFromDict(${firstTaskId}, event); toggleDetailPanel();" class="text-[9px] text-blue-600 dark:text-blue-400 font-bold hover:underline flex items-center gap-0.5">
                    <span>課題0${firstTaskId}で挑戦</span>
                    <i data-lucide="chevron-right" class="w-2.5 h-2.5"></i>
                </button>
            `;
        }

        const card = document.createElement('div');
        card.className = 'p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 rounded space-y-1.5';
        card.innerHTML = `
            <div class="flex items-center justify-between">
                <span class="font-bold text-xs text-brand-600 dark:text-brand-400 font-mono">${escapeHtml(currentLangData.name)}</span>
                ${taskLinkHtml}
            </div>
            <div class="p-1.5 rounded bg-slate-900 text-slate-200 font-mono text-[10px]">
                <code>${escapeHtml(currentLangData.example.split('\n')[0])}</code>
            </div>
            <div class="text-[9px] text-slate-400">
                【${escapeHtml(item.summary)}】 (${currentSelectedLang.toUpperCase()})
            </div>
        `;
        container.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

// ===================================================================
// サイド辞書パネルのアコーディオン開閉制御（初期閉・閉じている間は上のパネルを下まで詰めて表示）
// ===================================================================

let isDictAccordionOpen = false;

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