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

/**
 * サイドバーの辞書カテゴリ件数バッジを実データへ同期する
 */
function updateDictCategoryCounts() {
    const counts = { all: dictionaryData.length, io: 0, types: 0, syntax: 0 };
    dictionaryData.forEach(item => {
        if (counts[item.category] !== undefined) counts[item.category]++;
    });
    Object.entries(counts).forEach(([cat, cnt]) => {
        const el = document.getElementById(`dictcatCount-${cat}`);
        if (el) el.innerText = String(cnt);
    });
}

function getDictCategoryLabelHtml(category) {
    const keyMap = {
        io: 'sidebar.dictCatIo',
        types: 'sidebar.dictCatTypes',
        syntax: 'sidebar.dictCatSyntax'
    };
    const key = keyMap[category];
    return key ? tHtml(key) : escapeHtml(category || '');
}

function getDictLanguageDisplayName(lang) {
    const map = { python: 'Python', java: 'Java', javascript: 'JS', c: 'C言語' };
    return map[lang] || 'Python';
}

/**
 * カード・一覧行用のコンパクトな 1 行コードプレビューを取得する
 */
function getDictPreviewOneLine(langData) {
    const src = String(langData?.snippet || langData?.example || '').trim();
    const lines = src.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#') && !l.startsWith('//'));
    return lines[0] || src.split('\n')[0] || '';
}

function updateDictCardGridColumns(hasDrawer) {
    const grid = document.getElementById('dictCardGrid');
    if (!grid) return;
    grid.classList.toggle('xl:grid-cols-4', !hasDrawer);
}

function selectDictDetailItem(itemId, event) {
    if (event) event.stopPropagation();
    const prevId = selectedDictDetailId;
    const nextId = (selectedDictDetailId === itemId) ? null : itemId;
    selectedDictDetailId = nextId;
    if (nextId) {
        dictDetailLang = currentSelectedLang;
    }

    if (prevId) {
        const prevCard = document.getElementById(`dictCard-${prevId}`);
        if (prevCard) prevCard.classList.remove('dict-card-selected');
    }
    if (nextId) {
        const nextCard = document.getElementById(`dictCard-${nextId}`);
        if (nextCard) nextCard.classList.add('dict-card-selected');
    }

    const nextItem = nextId ? dictionaryData.find(d => d.id === nextId) || null : null;
    updateDictCardGridColumns(Boolean(nextItem));
    renderDictDetailDrawer(nextItem, !prevId && Boolean(nextItem));
    if (window.lucide) lucide.createIcons();
}

function closeDictDetailDrawer(event) {
    if (event) event.stopPropagation();
    const prevId = selectedDictDetailId;
    selectedDictDetailId = null;
    if (prevId) {
        const prevCard = document.getElementById(`dictCard-${prevId}`);
        if (prevCard) prevCard.classList.remove('dict-card-selected');
    }
    updateDictCardGridColumns(false);
    renderDictDetailDrawer(null, false);
}

function switchDictDetailLanguage(lang, event) {
    if (event) event.stopPropagation();
    dictDetailLang = lang;
    if (dictViewLayout === 'list') {
        if (expandedDictAccordionId) {
            const item = dictionaryData.find(d => d.id === expandedDictAccordionId);
            const detailBox = document.getElementById(`dictListDetail-${expandedDictAccordionId}`);
            if (item && detailBox) {
                detailBox.innerHTML = buildDictListDetailHtml(item);
            }
        }
        return;
    }
    if (selectedDictDetailId) {
        const item = dictionaryData.find(d => d.id === selectedDictDetailId) || null;
        renderDictDetailDrawer(item, false);
        if (window.lucide) lucide.createIcons();
    }
}

function syncDictListRowUi(itemId, isExpanded) {
    const rowWrap = document.getElementById(`dictListRow-${itemId}`);
    if (!rowWrap) return;
    const header = rowWrap.querySelector('.dict-list-row-header');
    const codePreview = rowWrap.querySelector('.dict-list-code-preview');
    const chevron = rowWrap.querySelector('.dict-list-chevron');
    const detailBox = document.getElementById(`dictListDetail-${itemId}`);

    if (header) {
        header.classList.toggle('dict-list-row-expanded', isExpanded);
        header.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    }
    if (codePreview) {
        codePreview.classList.toggle('md:opacity-0', isExpanded);
    }
    if (chevron) {
        chevron.classList.toggle('rotate-180', isExpanded);
    }
    if (detailBox) {
        if (isExpanded) {
            const item = dictionaryData.find(d => d.id === itemId);
            if (item) detailBox.innerHTML = buildDictListDetailHtml(item);
            detailBox.classList.remove('hidden');
        } else {
            detailBox.classList.add('hidden');
            detailBox.innerHTML = '';
        }
    }
}

function toggleDictListAccordion(itemId, event) {
    if (event) event.stopPropagation();
    const prevId = expandedDictAccordionId;
    const nextId = (expandedDictAccordionId === itemId) ? null : itemId;
    expandedDictAccordionId = nextId;
    if (nextId) {
        dictDetailLang = currentSelectedLang;
    }

    if (prevId && prevId !== nextId) {
        syncDictListRowUi(prevId, false);
    }
    if (nextId) {
        syncDictListRowUi(nextId, true);
    } else if (prevId) {
        syncDictListRowUi(prevId, false);
    }
}

function switchCardLanguage(itemId, lang, event) {
    switchDictDetailLanguage(lang, event);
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
    if (!item) return;
    item.isFavorite = !item.isFavorite;
    saveDictionaryFavorites();

    if (showFavoritesOnly) {
        renderDictCards();
    } else {
        document.querySelectorAll(`[data-dict-fav="${id}"]`).forEach(btn => {
            const icon = btn.querySelector('svg, i');
            if (!icon) return;
            icon.classList.toggle('text-amber-400', item.isFavorite);
            icon.classList.toggle('fill-amber-400', item.isFavorite);
        });
    }
    renderSideDictCards();
}

function openDictHelpFromConsole(keyword) {
    switchView('dict-view');
    const searchInput = document.getElementById('dictSearchInput');
    if (searchInput) {
        searchInput.value = keyword;
        handleDictSearch();
    }
}

function renderDictDetailDrawer(item, animateOpen = false) {
    const drawer = document.getElementById('dictDetailDrawer');
    if (!drawer) return;

    if (!item) {
        drawer.classList.add('hidden');
        drawer.classList.remove('flex', 'anim-panel-reveal');
        drawer.innerHTML = '';
        return;
    }

    const activeLang = (dictDetailLang && item.langs[dictDetailLang]) ? dictDetailLang : currentSelectedLang;
    const langData = item.langs[activeLang] || item.langs.python;
    const localizedSummaryHtml = tHtml(`dictItems.${item.id}.summary`, {}, escapeHtml(item.summary));

    const langButtonsHtml = [
        { id: 'python', label: 'Python' },
        { id: 'java', label: 'Java' },
        { id: 'javascript', label: 'JS' },
        { id: 'c', label: 'C' }
    ].map(l => {
        const isCurrent = activeLang === l.id;
        return `
            <button type="button" onclick="switchDictDetailLanguage('${l.id}', event)"
                class="flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition-colors ${
                    isCurrent
                        ? 'bg-brand-600 text-white'
                        : 'bg-slate-900/[0.04] dark:bg-white/[0.05] text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.10]'
                }">${l.label}</button>
        `;
    }).join('');

    const relatedTasksHtml = (item.relatedTaskIds && item.relatedTaskIds.length > 0)
        ? item.relatedTaskIds.map(tId => {
            const tObj = tasks.find(t => t.id === tId);
            if (!tObj) return '';
            const numLabel = String(tObj.id).padStart(2, '0');
            return `
                <button type="button" onclick="jumpToTaskFromDict(${tObj.id}, event)"
                    class="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-slate-900/[0.05] hover:bg-slate-900/[0.10] dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 transition-colors tabular-nums"
                    title="${escapeHtml(tObj.title)}">
                    ${tHtml('dict.taskBadge', { num: numLabel })}
                </button>
            `;
        }).join('')
        : `<span class="text-xs text-slate-400">${tHtml('dict.mainTasksFree')}</span>`;

    drawer.innerHTML = `
        <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
                <button type="button" onclick="closeDictDetailDrawer(event)" aria-label="詳細を閉じる" title="閉じる"
                    class="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] transition-colors shrink-0">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
                <span class="px-2 py-0.5 rounded-md bg-slate-900/[0.05] dark:bg-white/[0.07] text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                    ${getDictCategoryLabelHtml(item.category)}
                </span>
            </div>
            <button type="button" data-dict-fav="${item.id}" onclick="toggleFavoriteItem('${item.id}', event)" aria-label="お気に入り登録" title="お気に入り登録"
                class="p-1 rounded-md text-slate-400 hover:text-amber-400 transition-colors shrink-0">
                <i data-lucide="star" class="w-4 h-4 ${item.isFavorite ? 'text-amber-400 fill-amber-400' : ''}"></i>
            </button>
        </div>

        <div class="space-y-1.5">
            <div>
                <h3 class="text-lg font-bold font-mono text-slate-900 dark:text-white leading-snug break-words">${escapeHtml(langData.name)}</h3>
                ${isRubyEnabled && langData.kana ? `<span class="text-[11px] text-slate-400 block mt-0.5">${escapeHtml(langData.kana)}</span>` : ''}
            </div>
            <p class="text-xs font-medium text-slate-700 dark:text-slate-200">${localizedSummaryHtml}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">${escapeHtml(item.desc || '')}</p>
        </div>

        <div class="flex items-center gap-1.5" role="tablist" aria-label="言語比較">
            ${langButtonsHtml}
        </div>

        <div class="p-3.5 rounded-lg bg-[#141a26] text-slate-100 font-mono text-xs overflow-x-auto border border-slate-800/80">
            <pre class="leading-relaxed whitespace-pre-wrap break-words m-0"><code>${escapeHtml(langData.example)}</code></pre>
        </div>

        <div class="space-y-1.5">
            <h4 class="text-xs font-semibold text-slate-900 dark:text-white">${tHtml('dict.explanationTitle')}</h4>
            <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">[${activeLang.toUpperCase()}] ${escapeHtml(langData.note)}</p>
        </div>

        <div class="space-y-2">
            <h4 class="text-xs font-semibold text-slate-900 dark:text-white">${tHtml('dict.relatedTasksTitle')}</h4>
            <div class="flex flex-wrap gap-1.5">${relatedTasksHtml}</div>
        </div>

        <div class="space-y-1.5 pt-1 border-t border-slate-900/[0.06] dark:border-white/[0.06]">
            <h4 class="text-xs font-semibold text-slate-900 dark:text-white">${tHtml('dict.syntaxUsageTitle')}</h4>
            <pre class="p-2.5 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-900/[0.07] dark:border-white/[0.07] text-[11px] font-mono text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed m-0">${escapeHtml(langData.syntax)}</pre>
        </div>
    `;

    drawer.classList.remove('hidden');
    drawer.classList.add('flex');
    drawer.classList.toggle('anim-panel-reveal', Boolean(animateOpen));
}

function buildDictListTaskBadgesHtml(item) {
    if (!item.relatedTaskIds || item.relatedTaskIds.length === 0) {
        return `<span class="text-[11px] text-slate-400">—</span>`;
    }
    return item.relatedTaskIds.map(tId => {
        const tObj = tasks.find(t => t.id === tId);
        if (!tObj) return '';
        const numLabel = String(tObj.id).padStart(2, '0');
        return `
            <button type="button" onclick="jumpToTaskFromDict(${tObj.id}, event)"
                class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-900/[0.05] hover:bg-slate-900/[0.10] dark:bg-white/[0.07] dark:hover:bg-white/[0.13] text-slate-700 dark:text-slate-200 transition-colors tabular-nums"
                title="${escapeHtml(tObj.title)}">
                ${tHtml('dict.taskBadge', { num: numLabel })}
            </button>
        `;
    }).join('');
}

function buildDictListDetailHtml(item) {
    const activeLang = (dictDetailLang && item.langs[dictDetailLang]) ? dictDetailLang : currentSelectedLang;
    const detailLangData = item.langs[activeLang] || item.langs.python;
    const taskBadgesHtml = buildDictListTaskBadgesHtml(item);

    const detailTabsHtml = [
        { id: 'python', label: 'Python' },
        { id: 'java', label: 'Java' },
        { id: 'javascript', label: 'JS' },
        { id: 'c', label: 'C' }
    ].map(l => {
        const isCurrent = activeLang === l.id;
        return `
            <button type="button" onclick="switchDictDetailLanguage('${l.id}', event)"
                class="px-2.5 py-1.5 text-xs transition-colors border-b-2 -mb-px ${
                    isCurrent
                        ? 'border-brand-600 text-brand-600 dark:text-brand-400 font-semibold'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium'
                }">${l.label}</button>
        `;
    }).join('');

    return `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div class="lg:col-span-6 space-y-3 min-w-0">
                <div class="flex items-center gap-2 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                    ${detailTabsHtml}
                </div>
                <div class="p-4 rounded-lg bg-[#141a26] text-slate-100 font-mono text-xs overflow-x-auto border border-slate-800/80">
                    <pre class="leading-relaxed whitespace-pre-wrap break-words m-0"><code>${escapeHtml(detailLangData.example)}</code></pre>
                </div>
            </div>
            <div class="lg:col-span-6 space-y-3.5 pt-1 min-w-0">
                <p class="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">[${activeLang.toUpperCase()}] ${escapeHtml(detailLangData.note)}</p>
                <div class="space-y-1">
                    <span class="text-[11px] font-semibold text-slate-400 block">${tHtml('dict.syntaxUsageTitle')}</span>
                    <pre class="p-2.5 rounded-lg bg-white dark:bg-[#12161f] border border-slate-900/[0.08] dark:border-white/[0.08] text-[11px] font-mono text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed m-0">${escapeHtml(detailLangData.syntax)}</pre>
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-xs font-medium text-slate-400 shrink-0">${tHtml('dict.mainTasks')}</span>
                    <div class="flex flex-wrap gap-1.5">${taskBadgesHtml}</div>
                </div>
            </div>
        </div>
    `;
}

function renderDictListLayout(filtered) {
    const listBody = document.getElementById('dictListBody');
    const colCodeLabel = document.getElementById('dictListColCodeLabel');
    if (!listBody) return;
    listBody.innerHTML = '';

    if (colCodeLabel) {
        colCodeLabel.innerHTML = tHtml('dict.colCodeExample', { lang: getDictLanguageDisplayName(currentSelectedLang) });
    }

    if (expandedDictAccordionId && !filtered.some(it => it.id === expandedDictAccordionId)) {
        expandedDictAccordionId = null;
    }

    filtered.forEach((item, idx) => {
        const currentLangData = item.langs[currentSelectedLang] || item.langs.python;
        const isExpanded = expandedDictAccordionId === item.id;
        const localizedSummaryHtml = tHtml(`dictItems.${item.id}.summary`, {}, escapeHtml(item.summary));
        const oneLineCode = getDictPreviewOneLine(currentLangData);
        const taskBadgesHtml = buildDictListTaskBadgesHtml(item);

        const rowWrap = document.createElement('div');
        rowWrap.id = `dictListRow-${item.id}`;
        rowWrap.className = 'anim-list-item';
        rowWrap.style.setProperty('--anim-delay', `${Math.min(idx * 20, 200)}ms`);

        rowWrap.innerHTML = `
            <div role="button" tabindex="0" aria-expanded="${isExpanded ? 'true' : 'false'}"
                onclick="toggleDictListAccordion('${item.id}', event)"
                onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleDictListAccordion('${item.id}', event); }"
                class="dict-list-row-header grid grid-cols-1 md:grid-cols-[minmax(140px,1.05fr)_minmax(180px,1.4fr)_minmax(180px,1.45fr)_minmax(110px,0.9fr)_92px] items-center gap-2 md:gap-3 px-5 py-3.5 cursor-pointer transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.03] ${isExpanded ? 'dict-list-row-expanded' : ''}">
                <div class="min-w-0">
                    <div class="font-semibold text-[13px] font-mono text-slate-900 dark:text-white truncate">${escapeHtml(currentLangData.name)}</div>
                    ${isRubyEnabled && currentLangData.kana ? `<span class="text-[10px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                </div>
                <div class="text-xs text-slate-600 dark:text-slate-300 truncate">${localizedSummaryHtml}</div>
                <div class="dict-list-code-preview font-mono text-xs text-slate-700 dark:text-slate-300 truncate transition-opacity ${isExpanded ? 'md:opacity-0' : ''}">${escapeHtml(oneLineCode)}</div>
                <div class="flex items-center gap-1 flex-wrap">${taskBadgesHtml}</div>
                <div class="flex items-center justify-end gap-2 shrink-0">
                    <button type="button" data-dict-fav="${item.id}" onclick="toggleFavoriteItem('${item.id}', event)" aria-label="お気に入り登録" title="お気に入り登録"
                        class="p-1 text-slate-400 hover:text-amber-400 transition-colors">
                        <i data-lucide="star" class="w-4 h-4 ${item.isFavorite ? 'text-amber-400 fill-amber-400' : ''}"></i>
                    </button>
                    <span class="dict-list-chevron p-1 text-slate-400 transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}">
                        <i data-lucide="chevron-down" class="w-4 h-4"></i>
                    </span>
                </div>
            </div>
            <div id="dictListDetail-${item.id}" class="${isExpanded ? '' : 'hidden'} px-5 pb-5 pt-2 bg-slate-50/40 dark:bg-white/[0.015] border-t border-slate-900/[0.05] dark:border-white/[0.05] user-select-text">
                ${isExpanded ? buildDictListDetailHtml(item) : ''}
            </div>
        `;
        listBody.appendChild(rowWrap);
    });
}

function renderDictCards() {
    updateDictCategoryCounts();

    const cardsWrap = document.getElementById('dictCardsLayoutWrap');
    const listWrap = document.getElementById('dictListLayoutWrap');
    const grid = document.getElementById('dictCardGrid');
    const notice = document.getElementById('dictEmptyNotice');
    if (!grid) return;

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
        if (cardsWrap) cardsWrap.classList.add('hidden');
        if (listWrap) listWrap.classList.add('hidden');
        if (notice) notice.classList.remove('hidden');
        renderDictDetailDrawer(null);
        if (window.lucide) lucide.createIcons();
        return;
    }
    if (notice) notice.classList.add('hidden');

    // レイアウト2：リスト＋アコーディオン表示
    if (dictViewLayout === 'list') {
        if (cardsWrap) cardsWrap.classList.add('hidden');
        if (listWrap) listWrap.classList.remove('hidden');
        renderDictDetailDrawer(null);
        renderDictListLayout(filtered);
        if (window.lucide) lucide.createIcons();
        return;
    }

    // レイアウト1：コンパクトカード＋右詳細パネル
    if (listWrap) listWrap.classList.add('hidden');
    if (cardsWrap) cardsWrap.classList.remove('hidden');
    grid.innerHTML = '';

    const selectedItem = filtered.find(it => it.id === selectedDictDetailId) || null;
    if (selectedDictDetailId && !selectedItem) {
        selectedDictDetailId = null;
    }
    renderDictDetailDrawer(selectedItem);

    // 詳細パネルが開いているときは 3 列（モック準拠）、閉じているときは大画面で 4 列へ
    grid.className = selectedItem
        ? 'w-full flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 auto-rows-fr gap-4'
        : 'w-full flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 auto-rows-fr gap-4';

    filtered.forEach((item, idx) => {
        const currentLangData = item.langs[currentSelectedLang] || item.langs.python;
        const localizedSummaryHtml = tHtml(`dictItems.${item.id}.summary`, {}, escapeHtml(item.summary));
        const oneLineCode = getDictPreviewOneLine(currentLangData);
        const isSelected = selectedItem && selectedItem.id === item.id;

        let compactTaskHtml = '';
        if (item.relatedTaskIds && item.relatedTaskIds.length > 0) {
            const nums = item.relatedTaskIds.map(n => String(n).padStart(2, '0')).join('・');
            compactTaskHtml = `
                <button type="button" onclick="jumpToTaskFromDict(${item.relatedTaskIds[0]}, event)"
                    class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-900/[0.04] hover:bg-slate-900/[0.09] dark:bg-white/[0.06] dark:hover:bg-white/[0.11] text-slate-600 dark:text-slate-300 transition-colors tabular-nums">
                    ${tHtml('dict.cardTasksCompact', { nums })}
                </button>
            `;
        } else {
            compactTaskHtml = `<span class="text-[11px] text-slate-400">${tHtml('dict.mainTasksFree')}</span>`;
        }

        const card = document.createElement('div');
        card.id = `dictCard-${item.id}`;
        card.className = `focus-ring task-card-item anim-card-stagger bg-white dark:bg-[#12161f] p-4 border border-slate-900/[0.08] dark:border-white/[0.08] cursor-pointer flex flex-col justify-between gap-3 min-w-0 ${isSelected ? 'dict-card-selected' : ''}`;
        card.style.setProperty('--anim-delay', `${Math.min(idx * 20, 220)}ms`);
        card.onclick = (e) => selectDictDetailItem(item.id, e);
        card.innerHTML = `
            <div class="space-y-1 min-w-0">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <h3 class="font-semibold text-[14px] text-slate-900 dark:text-white font-mono card-func-title leading-snug truncate">${escapeHtml(currentLangData.name)}</h3>
                        ${isRubyEnabled && currentLangData.kana ? `<span class="card-func-kana text-[10px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                    </div>
                    <button type="button" data-dict-fav="${item.id}" onclick="toggleFavoriteItem('${item.id}', event)" aria-label="お気に入り登録" title="お気に入り登録"
                        class="p-0.5 text-slate-400 hover:text-amber-400 transition-colors shrink-0">
                        <i data-lucide="star" class="w-4 h-4 ${item.isFavorite ? 'text-amber-400 fill-amber-400' : ''}"></i>
                    </button>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 truncate leading-relaxed">${localizedSummaryHtml}</p>
            </div>

            <div class="px-3 py-2 rounded-lg bg-[#141a26] text-slate-100 font-mono text-[11px] dict-code-box">
                <code class="card-syntax-code block truncate leading-snug">${escapeHtml(oneLineCode)}</code>
            </div>

            <div class="flex items-center justify-between gap-2 pt-0.5">
                ${compactTaskHtml}
            </div>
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
        card.className = 'p-2.5 bg-white dark:bg-[#12161f] border border-slate-900/[0.08] dark:border-white/[0.08] rounded-lg space-y-1.5';
        card.innerHTML = `
            <div class="flex items-start justify-between gap-1.5">
                <div class="min-w-0">
                    <span class="font-semibold text-xs text-slate-800 dark:text-slate-100 font-mono block leading-snug truncate">${escapeHtml(currentLangData.name)}</span>
                    ${isRubyEnabled && currentLangData.kana ? `<span class="text-[9px] text-slate-400 block leading-tight">${escapeHtml(currentLangData.kana)}</span>` : ''}
                </div>
                ${taskLinkHtml}
            </div>
            <div class="px-2 py-1 rounded bg-slate-100/90 dark:bg-white/[0.05] border border-slate-900/[0.06] dark:border-white/[0.06] text-slate-700 dark:text-slate-200 font-mono text-[10.5px] truncate">
                <code class="truncate">${escapeHtml(getDictPreviewOneLine(currentLangData))}</code>
            </div>
            <div class="text-[9.5px] text-slate-400 truncate">
                [${localizedSummaryHtml}] (${currentSelectedLang.toUpperCase()})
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