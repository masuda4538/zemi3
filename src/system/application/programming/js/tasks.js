// ===================================================================
// 課題演習（フィルタ・カード描画・課題選択・続きから再開）
// ===================================================================

let taskSearchQuery = '';
const CUSTOM_TASKS_STORAGE_KEY = 'codelab_custom_tasks';

/**
 * ローカル保存された自作シナリオ（カスタム課題）を tasks 配列へ復元する
 */
function loadCustomTasksFromStorage() {
    try {
        const raw = localStorage.getItem(CUSTOM_TASKS_STORAGE_KEY);
        const list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return;
        list.forEach(ct => {
            if (ct && ct.id && !tasks.some(t => t.id === ct.id)) {
                tasks.push(ct);
            }
        });
    } catch (e) {
        console.warn('自作課題の読込スキップ:', e);
    }
}

function saveCustomTasksToStorage() {
    try {
        const customs = tasks.filter(t => t.isCustomScenario);
        localStorage.setItem(CUSTOM_TASKS_STORAGE_KEY, JSON.stringify(customs));
    } catch (e) {
        console.warn('自作課題の保存エラー:', e);
    }
}

function toggleCustomTaskCreator(forceState = null) {
    const panel = document.getElementById('customTaskCreatorPanel');
    if (!panel) return;
    const show = forceState === null ? panel.classList.contains('hidden') : Boolean(forceState);
    panel.classList.toggle('hidden', !show);
    if (show && window.lucide) lucide.createIcons();
}

function saveCustomTaskFromForm() {
    const title = (document.getElementById('customTaskTitleInput')?.value || '').trim();
    const desc = (document.getElementById('customTaskDescInput')?.value || '').trim();
    const expectedRaw = (document.getElementById('customTaskExpectedInput')?.value || '').trim();
    const stdinRaw = (document.getElementById('customTaskStdinInput')?.value || '').trim();
    const tokensRaw = (document.getElementById('customTaskTokensInput')?.value || '').trim();
    const difficulty = document.getElementById('customTaskDiffInput')?.value || 'easy';
    const category = document.getElementById('customTaskCatInput')?.value || 'output';

    if (!title || !expectedRaw) {
        alert('タイトルと「期待される出力」を入力してください。');
        return;
    }

    const expected = expectedRaw.replace(/\\n/g, '\n');
    const stdinVal = stdinRaw.replace(/\\n/g, '\n');
    const diffLabelMap = { easy: '初級', medium: '中級', hard: '上級' };
    const tokens = tokensRaw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

    // 要件合計が必ず 50 点になるように配分（仕様 6.1 厳守）
    const requirements = tokens.length > 0
        ? [
            { reqId: 'req_1', description: 'print() 関数で出力していること', points: 25, checkType: 'contains_call', tokens: ['print'] },
            { reqId: 'req_2', description: `指定キーワード（${tokens.join(', ')}）を使っていること`, points: 25, checkType: 'contains_all', tokens }
        ]
        : [
            { reqId: 'req_1', description: 'print() 関数で出力していること', points: 25, checkType: 'contains_call', tokens: ['print'] },
            { reqId: 'req_2', description: 'プログラムコードが記述されていること', points: 25, checkType: 'non_empty', tokens: [] }
        ];

    const nextId = Math.max(100, ...tasks.map(t => Number(t.id) || 0)) + 1;
    const newTask = {
        id: nextId,
        taskId: `custom_python_${nextId}`,
        isCustomScenario: true,
        category,
        difficulty,
        diffLabel: diffLabelMap[difficulty] || '初級',
        title,
        desc: desc || '自作シナリオ課題です。期待される出力を目指してコードを書こう！',
        time: '自由',
        stdin: stdinVal,
        expected,
        code: '',
        relatedDictIds: stdinVal ? ['input', 'print'] : ['print'],
        requirements,
        testCases: [
            { caseId: 'tc_1', input: stdinVal, expectedOutput: expected, points: 30, isHidden: false }
        ],
        limits: { timeoutMs: 5000, maxOutputBytes: 1048576 }
    };

    tasks.push(newTask);
    saveCustomTasksToStorage();

    // フォーム初期化して閉じる
    ['customTaskTitleInput', 'customTaskDescInput', 'customTaskExpectedInput', 'customTaskStdinInput', 'customTaskTokensInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    toggleCustomTaskCreator(false);
    renderTasks();
}

function deleteCustomTask(taskId, event) {
    if (event) event.stopPropagation();
    const idx = tasks.findIndex(t => t.id === taskId && t.isCustomScenario);
    if (idx === -1) return;
    if (!confirm(`自作課題「${tasks[idx].title}」を削除してもよろしいですか？`)) return;
    tasks.splice(idx, 1);
    delete userTaskCodes[taskId];
    saveCustomTasksToStorage();
    renderTasks();
}

const TASK_CATEGORY_LABELS = {
    all: 'すべての課題',
    output: '基本出力 (print)',
    calc: '変数・計算',
    branch: '条件分岐 (if)',
    loop: 'リスト・ループ'
};

function renderResumeTaskCard() {
    const section = document.getElementById('resumeTaskSection');
    const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
    const titleEl = document.getElementById('resumeTaskTitle');
    const accessEl = document.getElementById('resumeLastAccess');
    if (titleEl && task) titleEl.innerText = task.title;
    if (accessEl && task) {
        const latest = studyHistoryRecords.find(r => r.taskId === task.taskId) || studyHistoryRecords[0];
        accessEl.innerText = latest ? `(${formatDisplayTimestamp(latest.timestamp)})` : '';
    }
    if (section) {
        section.classList.toggle('hidden', Boolean(resumeFloatingDismissed));
    }
}

function dismissResumeFloatingCard() {
    resumeFloatingDismissed = true;
    const section = document.getElementById('resumeTaskSection');
    if (section) section.classList.add('hidden');
}

function resumeLastTask() {
    selectTask(lastWorkedTaskId);
}

function setCompletionFilter(filter) {
    selectedCompletionFilter = filter || 'all';
    document.querySelectorAll('.comp-btn').forEach(btn => {
        btn.className = 'comp-btn px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all';
    });
    const activeBtn = document.getElementById(`comp-${selectedCompletionFilter}`);
    if (activeBtn) {
        const activeColor = selectedCompletionFilter === 'incomplete'
            ? 'bg-amber-600 text-white shadow-xs'
            : selectedCompletionFilter === 'completed'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-800 dark:bg-slate-700 text-white shadow-xs';
        activeBtn.className = `comp-btn px-2.5 py-1 rounded-lg text-xs font-bold ${activeColor} transition-all`;
    }
    renderTasks();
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

    const hasActiveFilters =
        selectedCategory !== 'all' ||
        selectedDifficulty !== 'all' ||
        selectedCompletionFilter !== 'all' ||
        taskSearchQuery !== '';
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
    selectedCompletionFilter = 'all';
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

    document.querySelectorAll('.comp-btn').forEach(btn => {
        btn.className = 'comp-btn px-2.5 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all';
    });
    const allCompBtn = document.getElementById('comp-all');
    if (allCompBtn) allCompBtn.className = 'comp-btn px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 dark:bg-slate-700 text-white shadow-xs transition-all';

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

    const passedIds = typeof getPassedTaskIds === 'function' ? getPassedTaskIds() : [];
    const passedSet = new Set(passedIds);

    const progressBadge = document.getElementById('taskProgressSummaryBadge');
    if (progressBadge) {
        const clearedCount = tasks.filter(t => passedSet.has(t.id)).length;
        progressBadge.innerText = `クリア ${clearedCount}/${tasks.length}`;
    }
    const navCountBadge = document.getElementById('navTasksCountBadge');
    if (navCountBadge) navCountBadge.innerText = String(tasks.length);

    const filtered = tasks.filter(t => {
        const matchCat = (selectedCategory === 'all' || t.category === selectedCategory);
        const matchDiff = (selectedDifficulty === 'all' || t.difficulty === selectedDifficulty);
        const isCleared = passedSet.has(t.id);
        const matchComp =
            selectedCompletionFilter === 'all' ||
            (selectedCompletionFilter === 'completed' && isCleared) ||
            (selectedCompletionFilter === 'incomplete' && !isCleared);
        const matchQuery = !taskSearchQuery ||
            t.title.toLowerCase().includes(taskSearchQuery) ||
            t.desc.toLowerCase().includes(taskSearchQuery) ||
            (t.relatedDictIds || []).some(d => d.toLowerCase().includes(taskSearchQuery));
        return matchCat && matchDiff && matchComp && matchQuery;
    });

    document.getElementById('matchCountBadge').innerText = `${filtered.length} 件`;
    if (filtered.length === 0) {
        notice.classList.remove('hidden');
        if (window.lucide) lucide.createIcons();
        return;
    }
    notice.classList.add('hidden');

    filtered.forEach(task => {
        const isCleared = passedSet.has(task.id);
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

        const hasStdin = Boolean((task.stdin || task.testCases?.[0]?.input || '').trim());
        const card = document.createElement('div');
        card.className = isCleared
            ? 'focus-ring card-hover-effect bg-emerald-50/40 dark:bg-emerald-950/15 p-4 rounded-xl border-2 border-emerald-400/70 dark:border-emerald-700/70 cursor-pointer flex flex-col justify-between min-h-[12.5rem] shadow-xs space-y-2.5 group'
            : 'focus-ring card-hover-effect bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 cursor-pointer flex flex-col justify-between min-h-[12.5rem] shadow-xs space-y-2.5 group';
        card.innerHTML = `
            <div>
                <div class="flex items-center justify-between gap-1 mb-2">
                    <div class="flex items-center gap-1 flex-wrap">
                        <span class="text-[10px] font-extrabold px-2 py-0.5 rounded ${diffBadgeClass}">${task.diffLabel}</span>
                        ${task.isCustomScenario ? '<span class="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">自作</span>' : ''}
                        ${hasStdin ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">⌨ input</span>' : ''}
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        ${isCleared
                            ? '<span class="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-extrabold shadow-xs">✓ クリア済み</span>'
                            : `<span class="text-[10px] text-slate-400 font-mono">目安: ${task.time}</span>`}
                        ${task.isCustomScenario ? `<button onclick="deleteCustomTask(${task.id}, event)" class="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-500 transition-all" title="自作課題を削除"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
                    </div>
                </div>
                <h3 class="font-bold text-xs text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-[1.4] mb-1.5">${escapeHtml(task.title)}</h3>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 leading-[1.45] line-clamp-2">${escapeHtml(task.desc)}</p>
            </div>

            <div class="space-y-2">
                ${dictTagsHtml}
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex justify-between items-center text-xs">
                    <span class="text-[10px] text-slate-400 font-mono">task_${task.id}.py</span>
                    <span class="px-2.5 py-1 ${isCleared ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-600 group-hover:text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-brand-500 group-hover:text-white dark:group-hover:bg-brand-600'} rounded text-[11px] font-bold transition-all flex items-center space-x-0.5">
                        <span>${isCleared ? 'もう一度解く' : '挑戦する'}</span>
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
    // 切替前の古い非同期AI応答・構文チェック結果・対話セッションを無効化
    invalidateAsyncRequests();
    if (typeof stopInteractiveSessionIfRunning === 'function') {
        stopInteractiveSessionIfRunning();
    }

    lastWorkedTaskId = taskId;
    try {
        localStorage.setItem('codelab_last_task', taskId.toString());
    } catch (e) {}

    resetLastRunState();
    resetTargetSessionCounters();
    resetAiHintLevel();

    const task = tasks.find(t => t.id === taskId) || tasks[0];

    document.getElementById('taskBannerTitle').innerText = task.title;

    const formattedExpected = task.expected.includes('\n')
        ? task.expected.replace(/\n/g, ' ↵ ')
        : task.expected;
    document.getElementById('taskBannerExpected').innerText = formattedExpected;

    const rightKind = document.getElementById('rightTaskKindLabel');
    if (rightKind) {
        rightKind.innerHTML = '<i data-lucide="target" class="w-3.5 h-3.5"></i> 現在のお題';
    }
    document.getElementById('rightTaskTitle').innerText = task.title;
    document.getElementById('rightTaskDesc').innerText = task.desc;
    const rightExpectedWrap = document.getElementById('rightTaskExpectedWrap');
    if (rightExpectedWrap) rightExpectedWrap.classList.remove('hidden');
    document.getElementById('rightTaskExpectedBadge').innerText = task.expected;

    const readerBtnLabel = document.getElementById('btnOpenPromptReaderLabel');
    if (readerBtnLabel) readerBtnLabel.innerText = '問題文・期待結果を大きく見る';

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

// ===================================================================
// 問題文・期待出力 / 自由制作シナリオ 拡大閲覧＆編集モーダル制御
// ===================================================================

let currentPromptReaderMode = 'task';
let promptReaderProjectKey = null;

function openPromptReaderModal(mode = null, projectKeyOverride = null) {
    const targetMode = mode || (activeMode === 'free' ? 'free' : 'task');
    currentPromptReaderMode = targetMode;
    const isListPreview = Boolean(projectKeyOverride);
    promptReaderProjectKey = projectKeyOverride || currentProjectKey;

    const modal = document.getElementById('promptReaderModal');
    const kindBadge = document.getElementById('promptReaderKindBadge');
    const metaBadge = document.getElementById('promptReaderMetaBadge');
    const titleEl = document.getElementById('promptReaderTitle');
    const bodyLabel = document.getElementById('promptReaderBodyLabel');
    const bodyView = document.getElementById('promptReaderBodyView');
    const editBtn = document.getElementById('btnToggleScenarioEdit');
    const editBox = document.getElementById('promptReaderScenarioEditBox');
    const expectedSec = document.getElementById('promptReaderExpectedSection');
    const expectedPre = document.getElementById('promptReaderExpectedPre');
    const reqSec = document.getElementById('promptReaderReqSection');
    const reqList = document.getElementById('promptReaderReqList');
    const freeAiSec = document.getElementById('promptReaderFreeAiSection');
    const footerLinks = document.getElementById('promptReaderFooterLinks');
    if (!modal) return;

    if (editBox) editBox.classList.add('hidden');
    if (bodyView) bodyView.classList.remove('hidden');

    if (targetMode === 'task') {
        const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
        if (!task) return;

        if (kindBadge) {
            kindBadge.innerText = task.isCustomScenario ? '自作課題' : '演習課題';
            kindBadge.className = 'px-2 py-0.5 rounded-md bg-brand-600 text-[10px] font-extrabold';
        }
        if (metaBadge) metaBadge.innerText = `${task.diffLabel} / 目安: ${task.time}`;
        if (titleEl) titleEl.innerText = task.title;
        if (bodyLabel) {
            bodyLabel.innerHTML = '<i data-lucide="file-text" class="w-4 h-4"></i><span>問題文・お題の内容</span>';
        }
        if (bodyView) {
            const stdinSample = (task.stdin || task.testCases?.[0]?.input || '').trim();
            bodyView.innerText = stdinSample
                ? `${task.desc}\n\n【⌨️ 採点時の自動入力値 (input() で受け取る値)】\n${stdinSample}`
                : task.desc;
        }
        if (editBtn) editBtn.classList.add('hidden');
        if (expectedSec) expectedSec.classList.remove('hidden');
        if (expectedPre) expectedPre.innerText = task.expected;
        if (freeAiSec) freeAiSec.classList.add('hidden');

        if (reqSec && reqList) {
            const reqs = task.requirements || [];
            if (reqs.length > 0) {
                reqSec.classList.remove('hidden');
                reqList.innerHTML = reqs.map(r => `
                    <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 text-xs">
                        <span class="text-slate-700 dark:text-slate-200 font-medium">✔ ${escapeHtml(r.description)}</span>
                        <span class="font-mono font-bold text-sky-700 dark:text-sky-300 shrink-0">${escapeHtml(r.points)}点</span>
                    </div>
                `).join('');
            } else {
                reqSec.classList.add('hidden');
            }
        }

        if (footerLinks) {
            const dictIds = task.relatedDictIds || [];
            footerLinks.innerHTML = dictIds.map(dId => `
                <button onclick="closePromptReaderModal(); openDictHelpFromConsole('${escapeHtml(dId)}')" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-[11px] font-bold">
                    📖 辞書(${escapeHtml(dId)})を見る
                </button>
            `).join('');
        }
    } else {
        const targetKey = promptReaderProjectKey || currentProjectKey;
        const proj = projectsData[targetKey];
        if (!proj) return;

        const fileNames = Object.keys(proj.files || {}).sort();

        if (kindBadge) {
            kindBadge.innerText = isListPreview ? 'プロジェクトのシナリオ確認' : '自由制作シナリオ';
            kindBadge.className = 'px-2 py-0.5 rounded-md bg-emerald-600 text-[10px] font-extrabold';
        }
        if (metaBadge) {
            metaBadge.innerText = isListPreview
                ? `ファイル: ${fileNames.join(', ') || 'main.py'}`
                : `${proj.name} / ${currentFileKey || 'main.py'}`;
        }
        if (titleEl) titleEl.innerText = proj.desc ? `${proj.name} — ${proj.desc}` : proj.name;
        if (bodyLabel) {
            bodyLabel.innerHTML = '<i data-lucide="scroll-text" class="w-4 h-4 text-emerald-500"></i><span>作りたいシナリオ・目標</span>';
        }
        if (editBtn) editBtn.classList.remove('hidden');
        if (expectedSec) expectedSec.classList.add('hidden');
        if (reqSec) reqSec.classList.add('hidden');
        if (freeAiSec) freeAiSec.classList.toggle('hidden', isListPreview);

        const scenarioText = (proj.scenario || '').trim();
        if (scenarioText) {
            if (bodyView) {
                bodyView.innerText = scenarioText;
            }
        } else {
            if (bodyView) {
                bodyView.innerText = 'まだシナリオが書かれていません。「シナリオを編集」から作りたい動きや期待する結果を書くと、問題文のように表示され、AIが結果を予測してエラーや修正内容を助言してくれます。';
            }
            // エディタ内から未設定シナリオを開いたときはそのまま入力しやすいように編集フォームを自動展開
            if (!isListPreview) {
                toggleScenarioInlineEdit(true);
            }
        }

        if (footerLinks) {
            if (isListPreview) {
                footerLinks.innerHTML = `
                    <button onclick="closePromptReaderModal(); openProject('${escapeHtml(targetKey)}')" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5">
                        <i data-lucide="folder-open" class="w-3.5 h-3.5"></i>
                        <span>このプロジェクトを開く</span>
                    </button>
                `;
            } else {
                footerLinks.innerHTML = `<span class="text-[11px] text-slate-400">シナリオは project.json に自動保存されます</span>`;
            }
        }
    }

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

function closePromptReaderModal() {
    const modal = document.getElementById('promptReaderModal');
    if (modal) modal.classList.add('hidden');
}

function toggleScenarioInlineEdit(forceOpen = null) {
    const bodyView = document.getElementById('promptReaderBodyView');
    const editBox = document.getElementById('promptReaderScenarioEditBox');
    const textarea = document.getElementById('promptReaderScenarioTextarea');
    if (!bodyView || !editBox || !textarea) return;

    const shouldOpen = forceOpen === null ? editBox.classList.contains('hidden') : Boolean(forceOpen);
    if (shouldOpen) {
        const targetKey = promptReaderProjectKey || currentProjectKey;
        const proj = projectsData[targetKey];
        textarea.value = proj?.scenario || '';
        bodyView.classList.add('hidden');
        editBox.classList.remove('hidden');
        setTimeout(() => textarea.focus(), 30);
    } else {
        editBox.classList.add('hidden');
        bodyView.classList.remove('hidden');
    }
}

async function saveEditedProjectScenario() {
    const targetKey = promptReaderProjectKey || currentProjectKey;
    const proj = projectsData[targetKey];
    const textarea = document.getElementById('promptReaderScenarioTextarea');
    if (!proj || !textarea) return;

    const nextScenario = textarea.value.trim();
    proj.scenario = nextScenario;
    proj.updated = typeof formatNowStamp === 'function' ? formatNowStamp() : proj.updated;

    if (typeof setProjectSaveStatus === 'function' && targetKey === currentProjectKey) setProjectSaveStatus('saving');
    try {
        await invokeRust('update_project_metadata', {
            projectName: targetKey,
            desc: proj.desc || null,
            scenario: nextScenario
        });
        if (typeof setProjectSaveStatus === 'function' && targetKey === currentProjectKey) setProjectSaveStatus('saved');
    } catch (e) {
        console.warn('シナリオ保存エラー:', e);
        if (typeof setProjectSaveStatus === 'function' && targetKey === currentProjectKey) setProjectSaveStatus('error');
    }

    if (typeof renderFreeScenarioUi === 'function' && targetKey === currentProjectKey) renderFreeScenarioUi();
    if (typeof renderProjectCards === 'function') renderProjectCards();

    const bodyView = document.getElementById('promptReaderBodyView');
    if (bodyView) {
        bodyView.innerText = nextScenario || 'まだシナリオが書かれていません。';
    }
    toggleScenarioInlineEdit(false);
}

async function askAiScenarioReviewFromModal() {
    // 編集欄が開いていれば先に保存してから AI へ送る
    const editBox = document.getElementById('promptReaderScenarioEditBox');
    if (editBox && !editBox.classList.contains('hidden')) {
        await saveEditedProjectScenario();
    }
    closePromptReaderModal();
    if (typeof openAiScenarioReview === 'function') {
        await openAiScenarioReview();
    }
}