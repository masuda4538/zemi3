// ===================================================================
// 課題演習（フィルタ・カード描画・課題選択・続きから再開）
// ===================================================================

let taskSearchQuery = '';

const TASK_CATEGORY_LABELS = {
    all: 'すべての課題',
    output: '基本出力 (print)',
    calc: '変数・計算',
    branch: '条件分岐 (if)',
    loop: 'リスト・ループ'
};

function renderResumeTaskCard() {
    const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
    const titleEl = document.getElementById('resumeTaskTitle');
    const descEl = document.getElementById('resumeTaskDesc');
    const accessEl = document.getElementById('resumeLastAccess');
    if (titleEl) titleEl.innerText = task.title;
    if (descEl) descEl.innerText = task.desc;
    if (accessEl) {
        const latest = studyHistoryRecords.find(r => r.taskId === task.taskId) || studyHistoryRecords[0];
        accessEl.innerText = latest
            ? `最終学習: ${formatDisplayTimestamp(latest.timestamp)}`
            : '白紙から挑戦してみよう';
    }
}

function resumeLastTask() {
    selectTask(lastWorkedTaskId);
}

function updateTaskFilterUi() {
    const dropdown = document.getElementById('headerCategoryDropdown');
    if (dropdown && dropdown.value !== selectedCategory) {
        dropdown.value = selectedCategory;
    }

    const titleEl = document.getElementById('categoryTitle');
    if (titleEl) {
        titleEl.innerHTML = `<span>${escapeHtml(TASK_CATEGORY_LABELS[selectedCategory] || 'すべての課題')}</span>`;
    }

    const hasActiveFilters = selectedCategory !== 'all' || selectedDifficulty !== 'all' || taskSearchQuery !== '';
    const resetBtn = document.getElementById('headerResetFiltersBtn');
    if (resetBtn) {
        resetBtn.disabled = !hasActiveFilters;
        resetBtn.className = hasActiveFilters
            ? 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 border border-rose-300/80 dark:border-rose-800/80 shadow-xs transition-all shrink-0 flex items-center gap-1.5 active:scale-95 cursor-pointer'
            : 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-200/50 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 border border-slate-300/40 dark:border-slate-700/40 transition-all shrink-0 flex items-center gap-1.5 opacity-60 cursor-default';
    }
}

function handleTaskSearch() {
    const input = document.getElementById('taskSearchInput');
    taskSearchQuery = (input?.value || '').trim().toLowerCase();
    const clearBtn = document.getElementById('clearTaskSearchBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', !taskSearchQuery);
    renderTasks();
}

function clearTaskSearch() {
    const input = document.getElementById('taskSearchInput');
    if (input) input.value = '';
    taskSearchQuery = '';
    const clearBtn = document.getElementById('clearTaskSearchBtn');
    if (clearBtn) clearBtn.classList.add('hidden');
    renderTasks();
}

function resetTaskFilters() {
    selectedCategory = 'all';
    selectedDifficulty = 'all';
    taskSearchQuery = '';

    const input = document.getElementById('taskSearchInput');
    if (input) input.value = '';
    const clearBtn = document.getElementById('clearTaskSearchBtn');
    if (clearBtn) clearBtn.classList.add('hidden');

    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-all';
    });
    const allCatBtn = document.getElementById('cat-all');
    if (allCatBtn) allCatBtn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-slate-800 text-brand-600 dark:text-brand-400 transition-all';

    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.className = 'diff-btn px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all';
    });
    const allDiffBtn = document.getElementById('diff-all');
    if (allDiffBtn) allDiffBtn.className = 'diff-btn px-2.5 py-1 rounded-lg text-xs font-bold bg-brand-600 text-white shadow-xs transition-all';

    renderTasks();
}

function setCategory(cat) {
    selectedCategory = cat;
    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-all';
    });
    const activeBtn = document.getElementById(`cat-${cat}`);
    if (activeBtn) activeBtn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200/80 dark:bg-slate-800 text-brand-600 dark:text-brand-400 transition-all';
    renderTasks();
}

function setDifficulty(diff) {
    selectedDifficulty = diff;
    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.className = 'diff-btn px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all';
    });
    const activeBtn = document.getElementById(`diff-${diff}`);
    if (activeBtn) activeBtn.className = 'diff-btn px-2.5 py-1 rounded-lg text-xs font-bold bg-brand-600 text-white shadow-xs transition-all';
    renderTasks();
}

function renderTasks() {
    const grid = document.getElementById('taskGrid');
    const notice = document.getElementById('emptyNotice');
    if (!grid) return;
    grid.innerHTML = '';

    updateTaskFilterUi();

    const filtered = tasks.filter(t => {
        const matchCat = (selectedCategory === 'all' || t.category === selectedCategory);
        const matchDiff = (selectedDifficulty === 'all' || t.difficulty === selectedDifficulty);
        const matchQuery = !taskSearchQuery ||
            t.title.toLowerCase().includes(taskSearchQuery) ||
            t.desc.toLowerCase().includes(taskSearchQuery) ||
            (t.relatedDictIds || []).some(d => d.toLowerCase().includes(taskSearchQuery));
        return matchCat && matchDiff && matchQuery;
    });

    document.getElementById('matchCountBadge').innerText = `${filtered.length} 件`;
    if (filtered.length === 0) {
        notice.classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        return;
    }
    notice.classList.add('hidden');

    filtered.forEach(task => {
        const diffBadgeClass = task.difficulty === 'easy'
            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
            : (task.difficulty === 'medium'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300');

        let dictTagsHtml = '';
        if (task.relatedDictIds && task.relatedDictIds.length > 0) {
            const tagBadges = task.relatedDictIds.map(dId => {
                const dObj = dictionaryData.find(d => d.id === dId);
                const label = dObj ? dObj.langs.python.name.split(' ')[0] : dId;
                return `
                    <button onclick="jumpToDictFromTaskCard('${dId}', event)" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 transition-colors" title="辞書を見る: ${escapeHtml(label)}">
                        <i data-lucide="book-open" class="w-2.5 h-2.5 text-indigo-500"></i>
                        <span>${escapeHtml(label)}</span>
                    </button>
                `;
            }).join('');

            dictTagsHtml = `
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 flex-wrap">
                    <span class="text-[9px] font-bold text-slate-400">使う関数:</span>
                    <div class="flex flex-wrap gap-1">${tagBadges}</div>
                </div>
            `;
        }

        const card = document.createElement('div');
        card.className = 'focus-ring card-hover-effect bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 cursor-pointer flex flex-col justify-between min-h-[12.5rem] shadow-xs space-y-2.5 group';
        card.innerHTML = `
            <div>
                <div class="flex items-center justify-between mb-2">
                    <span class="text-[10px] font-extrabold px-2 py-0.5 rounded ${diffBadgeClass}">${task.diffLabel}</span>
                    <span class="text-[10px] text-slate-400 font-mono">目安: ${task.time}</span>
                </div>
                <h3 class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-[1.4] mb-1.5">${escapeHtml(task.title)}</h3>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 leading-[1.45] line-clamp-2">${escapeHtml(task.desc)}</p>
            </div>

            <div class="space-y-2">
                ${dictTagsHtml}
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex justify-between items-center text-xs">
                    <span class="text-[10px] text-slate-400 font-mono">task_${task.id}.py</span>
                    <span class="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 group-hover:bg-brand-500 group-hover:text-white dark:group-hover:bg-brand-600 text-slate-700 dark:text-slate-200 rounded text-[11px] font-bold transition-all flex items-center space-x-0.5">
                        <span>挑戦する</span>
                        <i data-lucide="chevron-right" class="w-3 h-3"></i>
                    </span>
                </div>
            </div>
        `;
        card.onclick = () => selectTask(task.id, true);
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

function jumpToDictFromTaskCard(dictId, event) {
    if (event) event.stopPropagation();
    switchView('dict-view');
    const searchInput = document.getElementById('dictSearchInput');
    if (searchInput) {
        searchInput.value = dictId;
        handleDictSearch();
    }
}

function selectTask(taskId, isNewSelect = true) {
    // 切替前の古い非同期AI応答・構文チェック結果を無効化
    invalidateAsyncRequests();

    lastWorkedTaskId = taskId;
    try {
        localStorage.setItem('codelab_last_task', taskId.toString());
    } catch (e) {}

    resetLastRunState();
    resetAiHintLevel();
    aiHintFetchedForCurrentRun = false;

    const task = tasks.find(t => t.id === taskId) || tasks[0];

    document.getElementById('taskBannerTitle').innerText = task.title;

    const formattedExpected = task.expected.includes('\n')
        ? task.expected.replace(/\n/g, ' ↵ ')
        : task.expected;
    document.getElementById('taskBannerExpected').innerText = formattedExpected;

    document.getElementById('rightTaskTitle').innerText = task.title;
    document.getElementById('rightTaskDesc').innerText = task.desc;
    document.getElementById('rightTaskExpectedBadge').innerText = `目標: ${formattedExpected}`;

    // 初回選択時は必ず白紙（''）で開始。入力途中コードがあれば空文字も含め正確に復元
    const hasSavedCode = Object.prototype.hasOwnProperty.call(userTaskCodes, taskId);
    const initialEditorCode = hasSavedCode ? userTaskCodes[taskId] : '';
    if (!isNewSelect || isNewSelect) {
        document.getElementById('codeEditor').value = initialEditorCode;
    }

    document.getElementById('currentEditorFileName').innerHTML = `<i data-lucide="terminal" class="w-3.5 h-3.5 text-brand-500"></i> task_${taskId}.py`;
    document.getElementById('consoleBody').innerHTML = `<span class="text-slate-500">「うごかす！」ボタンを押すと2段階自動採点（要件50点＋テスト30点＋AI妥当性20点）が実行されます。</span>`;

    const aiText = document.getElementById('aiAdviceText');
    if (aiText) {
        aiText.innerHTML = '「うごかす！」を押したあと、下のコンソールから「💡 AIの解説・ヒントを見る」を押すと段階的なアドバイスが表示されるよ！';
    }

    switchView('editor-task');
    updateLineNumbers();
    scheduleSyntaxCheck();
}