// ===================================================================
// 課題演習（フィルタ・カード描画・課題選択・続きから再開）
// ===================================================================

let taskSearchQuery = '';
const CUSTOM_TASKS_STORAGE_KEY = 'codelab_custom_tasks';
let problemsDirPathCache = '';

/**
 * 課題オブジェクトに対応する専用フォルダ内の JSON ファイル名を返す
 */
function getProblemJsonFileName(task) {
    const base = (task?.taskId && String(task.taskId).trim())
        ? String(task.taskId).trim()
        : `task_${task?.id ?? Date.now()}`;
    return base.endsWith('.json') ? base : `${base}.json`;
}

/**
 * サイドバーおよびヘッダーのカテゴリ件数表示を現在の tasks 配列に合わせて更新する
 */
function updateTaskCategoryCounts() {
    const counts = {
        all: tasks.length,
        output: tasks.filter(t => t.category === 'output').length,
        calc: tasks.filter(t => t.category === 'calc').length,
        branch: tasks.filter(t => t.category === 'branch').length,
        loop: tasks.filter(t => t.category === 'loop').length
    };

    Object.entries(counts).forEach(([key, cnt]) => {
        const catBtn = document.getElementById(`cat-${key}`);
        if (catBtn) {
            const countSpan = catBtn.querySelector('span.font-mono');
            if (countSpan) countSpan.innerText = String(cnt);
        }
    });

    const dropdown = document.getElementById('headerCategoryDropdown');
    if (dropdown) {
        const labelMap = {
            all: `すべて (${counts.all})`,
            output: `基本出力・入力 (${counts.output})`,
            calc: `変数・計算 (${counts.calc})`,
            branch: `条件分岐 (${counts.branch})`,
            loop: `リスト・ループ (${counts.loop})`
        };
        Array.from(dropdown.options).forEach(opt => {
            if (labelMap[opt.value]) opt.textContent = labelMap[opt.value];
        });
    }
}

/**
 * 専用問題フォルダ（problems/）から全 JSON 問題を読み込み、tasks 配列を同期する
 * - フォルダが空の初回起動時は初期課題を JSON ファイルとして書き出す
 * - 旧 localStorage の自作課題があれば専用フォルダへ自動移行保存する
 */
async function loadProblemsFromDisk() {
    try {
        const dirPath = await invokeRust('get_problems_dir').catch(() => '');
        if (dirPath) problemsDirPathCache = dirPath;

        const loaded = await invokeRust('list_problem_files');
        if (Array.isArray(loaded) && loaded.length > 0) {
            const valid = loaded.filter(item => item && item.id !== undefined && item.title);
            if (valid.length > 0) {
                tasks.splice(0, tasks.length, ...valid);
            }
        } else if (tasks.length > 0) {
            // 初回起動でフォルダが空の場合は標準課題を JSON ファイルとして書き出す
            for (const t of tasks) {
                await invokeRust('save_problem_file', {
                    fileName: getProblemJsonFileName(t),
                    problem: t
                }).catch(() => {});
            }
        }

        // 旧 localStorage の自作課題が専用フォルダに未保存なら自動移行する
        try {
            const raw = localStorage.getItem(CUSTOM_TASKS_STORAGE_KEY);
            const legacyList = raw ? JSON.parse(raw) : [];
            if (Array.isArray(legacyList) && legacyList.length > 0) {
                for (const ct of legacyList) {
                    if (!ct || !ct.id) continue;
                    const exists = tasks.some(t => t.id === ct.id || (ct.taskId && t.taskId === ct.taskId));
                    if (!exists) {
                        tasks.push(ct);
                        await invokeRust('save_problem_file', {
                            fileName: getProblemJsonFileName(ct),
                            problem: ct
                        }).catch(() => {});
                    }
                }
            }
        } catch (e) {}

        tasks.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));

        // SQLite の programming_problems テーブルへ全問題（json_path 付き）を自動同期し、各課題へ jsonPath を付与
        try {
            const dbProblems = await invokeRust('sqlite_sync_problems_from_dir');
            if (Array.isArray(dbProblems) && dbProblems.length > 0) {
                const pathByTaskId = new Map(dbProblems.map(p => [p.taskId, p.jsonPath]));
                const pathByNumId = new Map(dbProblems.map(p => [Number(p.problemNumId), p.jsonPath]));
                tasks.forEach(t => {
                    t.jsonPath = pathByTaskId.get(t.taskId)
                        || pathByNumId.get(Number(t.id))
                        || `problems/${getProblemJsonFileName(t)}`;
                });
            }
        } catch (syncErr) {
            console.warn('SQLite 問題テーブル同期スキップ:', syncErr);
        }
    } catch (e) {
        console.warn('専用問題フォルダの読込スキップ（フォールバックデータで継続）:', e);
        loadCustomTasksFromStorage();
    }

    if (typeof backfillPassedTaskScoresFromHistory === 'function') {
        backfillPassedTaskScoresFromHistory();
    }
    updateTaskCategoryCounts();
    renderTasks();
    renderResumeTaskCard();
    if (typeof renderStudyHistory === 'function') renderStudyHistory();
}

/**
 * ローカル保存された自作シナリオ（カスタム課題）を tasks 配列へ復元する（Tauri外フォールバック用）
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

async function saveCustomTaskFromForm() {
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

    // 専用問題フォルダへ JSON ファイルとして保存（SQLite の programming_problems テーブルへも自動登録）
    try {
        const uid = typeof getCurrentSyncUserId === 'function' ? getCurrentSyncUserId() : 'guest';
        await invokeRust('save_problem_file', {
            fileName: getProblemJsonFileName(newTask),
            problem: newTask,
            createdBy: uid !== 'guest' ? uid : null
        });
        newTask.jsonPath = `problems/${getProblemJsonFileName(newTask)}`;
    } catch (e) {
        console.warn('問題JSONファイル保存スキップ（ローカルメモリへ保存済み）:', e);
    }

    // フォーム初期化して閉じる
    ['customTaskTitleInput', 'customTaskDescInput', 'customTaskExpectedInput', 'customTaskStdinInput', 'customTaskTokensInput'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    toggleCustomTaskCreator(false);
    updateTaskCategoryCounts();
    renderTasks();
}

async function deleteCustomTask(taskId, event) {
    if (event) event.stopPropagation();
    const idx = tasks.findIndex(t => t.id === taskId && t.isCustomScenario);
    if (idx === -1) return;
    const target = tasks[idx];
    if (!confirm(`自作課題「${target.title}」を削除してもよろしいですか？`)) return;

    tasks.splice(idx, 1);
    delete userTaskCodes[taskId];
    saveCustomTasksToStorage();

    try {
        await invokeRust('delete_problem_file', {
            fileName: getProblemJsonFileName(target)
        });
    } catch (e) {
        console.warn('問題JSONファイル削除スキップ:', e);
    }

    updateTaskCategoryCounts();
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

const BRIEF_TASK_SUMMARY_MAP = {
    task_python_001: '画面に「hello」と表示する',
    task_python_002: '「1行目」「2行目」の2行を表示する',
    task_python_003: '変数を使って年齢を表示する',
    task_python_004: '合計金額を人数で割って表示する',
    task_python_005: '数が偶数か奇数かを判定する',
    task_python_006: '点数から A / B / C 評価を判定する',
    task_python_007: '1〜5 の数字を順番に表示する',
    task_python_008: 'リストの数値を合計して表示する',
    task_python_009: '入力した名前にあいさつを表示する',
    task_python_010: '入力した数字を2倍にして表示する'
};

/**
 * 課題カード用に問題文をごく簡潔な1行へ要約して返す
 */
function getBriefTaskSummary(task) {
    if (!task) return '';
    if (task.shortDesc && String(task.shortDesc).trim()) {
        return String(task.shortDesc).trim();
    }
    if (task.taskId && BRIEF_TASK_SUMMARY_MAP[task.taskId]) {
        return BRIEF_TASK_SUMMARY_MAP[task.taskId];
    }
    const raw = String(task.desc || '').replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    const firstSentence = raw.split(/[。\n（(]/)[0].trim() || raw;
    return firstSentence.length > 28 ? `${firstSentence.slice(0, 28)}…` : firstSentence;
}

function renderTasks() {
    const grid = document.getElementById('taskGrid');
    const notice = document.getElementById('emptyNotice');
    if (!grid) return;
    grid.innerHTML = '';

    updateTaskFilterUi();
    updateTaskCategoryCounts();

    const passedIds = typeof getPassedTaskIds === 'function' ? getPassedTaskIds() : [];
    const passedSet = new Set(passedIds);
    const passedScores = typeof getPassedTaskScores === 'function' ? getPassedTaskScores() : {};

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
        const rawScore = passedScores[String(task.id)];
        let displayScore = (typeof rawScore === 'number' && !Number.isNaN(rawScore)) ? rawScore : null;

        // 合格スコア未記録でも学習履歴に過去の採点結果があれば最高点を取得
        if (displayScore === null && Array.isArray(studyHistoryRecords)) {
            const matchedScores = studyHistoryRecords
                .filter(rec => rec && typeof rec.score === 'number' && (rec.taskId === task.taskId || rec.taskTitle === task.title))
                .map(rec => Math.max(0, Math.min(100, Math.round(rec.score))));
            if (matchedScores.length > 0) {
                displayScore = Math.max(...matchedScores);
            }
        }

        const isPerfect = isCleared && displayScore === 100;

        // 使う関数タグ
        const dictIds = Array.isArray(task.relatedDictIds) ? task.relatedDictIds : [];
        const tagBadges = dictIds.length > 0
            ? dictIds.map(dId => {
                const dObj = dictionaryData.find(d => d.id === dId);
                const label = dObj ? dObj.langs.python.name.split(' ')[0] : dId;
                return `
                    <button type="button" onclick="jumpToDictFromTaskCard('${escapeHtml(dId)}', event)" class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800 transition-colors" title="辞書を見る: ${escapeHtml(label)}">
                        <span>${escapeHtml(label)}</span>
                    </button>
                `;
            }).join('')
            : '<span class="text-[11px] text-slate-400">なし</span>';

        const card = document.createElement('div');
        if (isPerfect) {
            card.className = 'focus-ring task-card-item task-card-perfect p-3 pl-4 border cursor-pointer flex flex-col justify-between gap-2.5 shadow-xs group min-w-0';
        } else if (isCleared) {
            card.className = 'focus-ring task-card-item task-card-passed p-3 pl-4 border cursor-pointer flex flex-col justify-between gap-2.5 shadow-xs group min-w-0';
        } else {
            card.className = 'focus-ring task-card-item bg-white dark:bg-slate-900 p-3 border border-slate-200/90 dark:border-slate-800/90 cursor-pointer flex flex-col justify-between gap-2.5 shadow-xs group min-w-0';
        }

        // 右上の点数表示（100点＝緑、合格＝黄色、フラット単色）
        const scoreHtml = isPerfect
            ? '<span class="shrink-0 font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap leading-none">✓ 100点</span>'
            : (isCleared
                ? `<span class="shrink-0 font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-yellow-50 dark:bg-yellow-950/60 text-yellow-700 dark:text-yellow-300 border border-yellow-300/80 dark:border-yellow-800 whitespace-nowrap leading-none">✓ ${displayScore !== null ? `${displayScore}点` : '合格'}</span>`
                : (displayScore !== null
                    ? `<span class="shrink-0 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap leading-none">${displayScore}点</span>`
                    : '<span class="shrink-0 font-mono text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap leading-none">--点</span>'));

        const challengeBtnClass = isPerfect
            ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            : (isCleared
                ? 'bg-yellow-50 hover:bg-yellow-100 dark:bg-yellow-950/50 dark:hover:bg-yellow-900/60 text-yellow-700 dark:text-yellow-300 border border-yellow-300/80 dark:border-yellow-800'
                : 'bg-brand-600 hover:bg-brand-700 text-white');

        const briefDesc = getBriefTaskSummary(task);

        card.innerHTML = `
            <div class="space-y-1 min-w-0">
                <div class="flex items-start justify-between gap-2">
                    <h3 class="font-extrabold text-sm text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-snug truncate" title="${escapeHtml(task.title)}">${escapeHtml(task.title)}</h3>
                    ${scoreHtml}
                </div>
                ${briefDesc ? `<p class="text-xs text-slate-500 dark:text-slate-400 truncate" title="${escapeHtml(briefDesc)}">${escapeHtml(briefDesc)}</p>` : ''}
            </div>

            <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] font-bold text-slate-400 shrink-0">使う関数:</span>
                <div class="flex flex-wrap gap-1">${tagBadges}</div>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-end gap-2">
                <button type="button" onclick="openTaskDetailModal(${task.id}, event)" class="px-2.5 py-1 rounded text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 transition-colors">
                    詳細
                </button>
                <button type="button" onclick="handleTaskCardClick(${task.id}, event)" class="px-3 py-1 ${challengeBtnClass} rounded text-xs font-extrabold transition-colors shadow-xs flex items-center gap-0.5">
                    <span>挑戦する</span>
                    <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
                </button>
            </div>
        `;
        card.onclick = () => handleTaskCardClick(task.id);
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

let pendingPassedTaskChoiceId = null;

/**
 * 課題一覧カードの「詳細」ボタンから、問題文・期待出力・チェック項目をモーダル表示する
 */
function openTaskDetailModal(taskId, event) {
    if (event) event.stopPropagation();
    openPromptReaderModal('task', null, taskId);
}

/**
 * 課題カード／「挑戦する」ボタンクリック時の分岐：
 * 合格済み（100点含む）課題なら「最初から」or「合格した状態から」を選択するモーダルを表示する
 */
function handleTaskCardClick(taskId, event) {
    if (event) event.stopPropagation();
    const passedIds = typeof getPassedTaskIds === 'function' ? getPassedTaskIds() : [];
    if (passedIds.includes(taskId)) {
        openPassedTaskChoiceModal(taskId);
        return;
    }
    selectTask(taskId, true);
}

function openPassedTaskChoiceModal(taskId) {
    const task = tasks.find(t => t.id === taskId);
    const modal = document.getElementById('passedTaskChoiceModal');
    if (!task || !modal) {
        selectTask(taskId, true);
        return;
    }

    pendingPassedTaskChoiceId = taskId;
    const score = typeof getPassedTaskScore === 'function' ? getPassedTaskScore(taskId) : null;
    const badge = document.getElementById('passedChoiceScoreBadge');
    const titleEl = document.getElementById('passedChoiceTitle');
    const descEl = document.getElementById('passedChoiceContinueDesc');

    if (titleEl) titleEl.innerText = task.title;
    if (badge) {
        if (score === 100) {
            badge.className = 'px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black shrink-0';
            badge.innerText = '✓ 100点 満点';
        } else if (score !== null) {
            badge.className = 'px-2 py-0.5 rounded-md bg-yellow-500 text-white text-[10px] font-extrabold shrink-0';
            badge.innerText = `✓ 合格 ${score}点`;
        } else {
            badge.className = 'px-2 py-0.5 rounded-md bg-yellow-500 text-white text-[10px] font-extrabold shrink-0';
            badge.innerText = '✓ 合格済み';
        }
    }

    if (descEl) {
        const savedCode = typeof getPassedTaskCode === 'function' ? getPassedTaskCode(taskId) : null;
        if (savedCode !== null && savedCode.trim()) {
            const lineCnt = savedCode.split('\n').length;
            descEl.innerText = `合格時のコード（${lineCnt}行）を開いて、見直しや改良を行います。`;
        } else {
            descEl.innerText = '前回保存されているコードを開いて、見直しや改良を行います。';
        }
    }

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

function closePassedTaskChoiceModal() {
    pendingPassedTaskChoiceId = null;
    const modal = document.getElementById('passedTaskChoiceModal');
    if (modal) modal.classList.add('hidden');
}

function confirmPassedTaskStartMode(mode) {
    const targetId = pendingPassedTaskChoiceId;
    closePassedTaskChoiceModal();
    if (targetId === null || targetId === undefined) return;

    if (mode === 'fresh') {
        userTaskCodes[targetId] = '';
        try {
            localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
        } catch (e) {}
        if (typeof sqliteSaveTaskProgress === 'function') {
            sqliteSaveTaskProgress(targetId, { draftCode: '' });
        }
        if (typeof resetTaskAiUsageCount === 'function') {
            resetTaskAiUsageCount(targetId);
        }
        selectTask(targetId, true);
    } else {
        const savedPassed = typeof getPassedTaskCode === 'function' ? getPassedTaskCode(targetId) : null;
        if (savedPassed !== null) {
            userTaskCodes[targetId] = savedPassed;
            try {
                localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
            } catch (e) {}
            if (typeof sqliteSaveTaskProgress === 'function') {
                sqliteSaveTaskProgress(targetId, { draftCode: savedPassed });
            }
        }
        selectTask(targetId, true);
    }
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
    // 別の問題を開くときは PiP を自動で閉じる
    if (typeof closeProblemPip === 'function') closeProblemPip();
    // 切替前の古い非同期AI応答・構文チェック結果・対話セッションを無効化
    invalidateAsyncRequests();
    if (typeof stopInteractiveSessionIfRunning === 'function') {
        stopInteractiveSessionIfRunning();
    }

    lastWorkedTaskId = taskId;
    try {
        localStorage.setItem('codelab_last_task', taskId.toString());
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_last_task', taskId.toString());
    }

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
    if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    if (typeof loadChatHistoryFromSqlite === 'function') loadChatHistoryFromSqlite();
    updateLineNumbers();
    scheduleSyntaxCheck();
}

/**
 * 現在の課題を白紙に戻し、AI利用回数を0にリセットして自力で再挑戦する
 */
function restartTaskWithoutAi(taskId = null) {
    const targetId = taskId !== null && taskId !== undefined ? Number(taskId) : lastWorkedTaskId;
    if (!confirm('現在のコードを白紙に戻して、この課題のAI利用回数を0回にリセットしますか？\n（自力で書き直すことで合格できるようになります）')) {
        return;
    }
    userTaskCodes[targetId] = '';
    try {
        localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
    } catch (e) {}
    if (typeof sqliteSaveTaskProgress === 'function') {
        sqliteSaveTaskProgress(targetId, { draftCode: '' });
    }
    if (typeof resetTaskAiUsageCount === 'function') {
        resetTaskAiUsageCount(targetId);
    }
    selectTask(targetId, true);
}

// ===================================================================
// 問題文・期待出力 / 自由制作シナリオ 拡大閲覧＆編集モーダル制御
// ===================================================================

let currentPromptReaderMode = 'task';
let promptReaderProjectKey = null;

function openPromptReaderModal(mode = null, projectKeyOverride = null, taskIdOverride = null) {
    const targetMode = mode || (activeMode === 'free' ? 'free' : 'task');
    currentPromptReaderMode = targetMode;
    const isProjectListPreview = Boolean(projectKeyOverride);
    const isTaskListPreview = taskIdOverride !== null && taskIdOverride !== undefined;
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
    const startTaskBtn = document.getElementById('btnModalStartTask');
    const pipBtn = document.getElementById('btnModalOpenPip');
    if (!modal) return;

    if (editBox) editBox.classList.add('hidden');
    if (bodyView) bodyView.classList.remove('hidden');

    if (targetMode === 'task') {
        const targetTaskId = isTaskListPreview ? Number(taskIdOverride) : lastWorkedTaskId;
        const task = tasks.find(t => t.id === targetTaskId) || tasks[0];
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
                    <div class="flex items-center gap-2 px-3 py-2 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 text-xs">
                        <span class="text-slate-700 dark:text-slate-200 font-medium">✔ ${escapeHtml(r.description)}</span>
                    </div>
                `).join('');
            } else {
                reqSec.classList.add('hidden');
            }
        }

        if (startTaskBtn) {
            if (isTaskListPreview) {
                startTaskBtn.classList.remove('hidden');
                startTaskBtn.onclick = () => {
                    closePromptReaderModal();
                    handleTaskCardClick(task.id);
                };
            } else {
                startTaskBtn.classList.add('hidden');
                startTaskBtn.onclick = null;
            }
        }
        if (pipBtn) {
            pipBtn.classList.toggle('hidden', isTaskListPreview);
        }

        if (footerLinks) {
            const dictIds = task.relatedDictIds || [];
            const dictButtons = dictIds.map(dId => `
                <button onclick="closePromptReaderModal(); ${isTaskListPreview ? `jumpToDictFromTaskCard('${escapeHtml(dId)}')` : `openDictHelpFromConsole('${escapeHtml(dId)}')`}" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg text-[11px] font-bold">
                    📖 辞書(${escapeHtml(dId)})を見る
                </button>
            `).join('');
            const deleteBtn = (isTaskListPreview && task.isCustomScenario)
                ? `<button onclick="closePromptReaderModal(); deleteCustomTask(${task.id})" class="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg text-[11px] font-bold flex items-center gap-1">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>削除</span>
                   </button>`
                : '';
            footerLinks.innerHTML = dictButtons + deleteBtn;
        }
    } else {
        const targetKey = promptReaderProjectKey || currentProjectKey;
        const proj = projectsData[targetKey];
        if (!proj) return;

        const fileNames = Object.keys(proj.files || {}).sort();

        if (kindBadge) {
            kindBadge.innerText = isProjectListPreview ? 'プロジェクトのシナリオ確認' : '自由制作シナリオ';
            kindBadge.className = 'px-2 py-0.5 rounded-md bg-emerald-600 text-[10px] font-extrabold';
        }
        if (metaBadge) {
            metaBadge.innerText = isProjectListPreview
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
        if (freeAiSec) freeAiSec.classList.toggle('hidden', isProjectListPreview);
        if (startTaskBtn) {
            startTaskBtn.classList.add('hidden');
            startTaskBtn.onclick = null;
        }
        if (pipBtn) {
            pipBtn.classList.toggle('hidden', isProjectListPreview);
        }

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
            if (!isProjectListPreview) {
                toggleScenarioInlineEdit(true);
            }
        }

        if (footerLinks) {
            if (isProjectListPreview) {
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

// ===================================================================
// 問題ピクチャーインピクチャー（PiP）フローティングウィンドウ制御
// - 常に最前面表示・ドラッグで自由配置・右下ドラッグでサイズ変更
// - 他の問題／他の画面／他のアプリへ切り替えた際に自動で閉じる
// ===================================================================

let isProblemPipOpen = false;
let problemPipInitialized = false;
const PROBLEM_PIP_SIZE_STORAGE_KEY = 'codelab_pip_size';

function saveProblemPipSize() {
    const win = document.getElementById('problemPipWindow');
    if (!win || win.classList.contains('pip-collapsed')) return;
    const rect = win.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    try {
        localStorage.setItem(PROBLEM_PIP_SIZE_STORAGE_KEY, JSON.stringify({
            width: Math.round(rect.width),
            height: Math.round(rect.height)
        }));
    } catch (e) {}
}

function restoreProblemPipSize() {
    const win = document.getElementById('problemPipWindow');
    if (!win) return;
    try {
        const raw = localStorage.getItem(PROBLEM_PIP_SIZE_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed?.width && parsed?.height) {
            const w = Math.max(260, Math.min(window.innerWidth - 16, Number(parsed.width)));
            const h = Math.max(180, Math.min(window.innerHeight - 16, Number(parsed.height)));
            win.style.width = `${Math.round(w)}px`;
            win.style.height = `${Math.round(h)}px`;
        }
    } catch (e) {}
}

/**
 * PiP ウィンドウの大きさをプリセット（小 / 中 / 大）へ即座に切り替える
 */
function setProblemPipPresetSize(sizeKey) {
    const win = document.getElementById('problemPipWindow');
    if (!win) return;
    const presets = {
        sm: { width: 310, height: 240 },
        md: { width: 410, height: 350 },
        lg: { width: 560, height: 470 }
    };
    const spec = presets[sizeKey] || presets.md;
    win.classList.remove('pip-collapsed');
    const maxW = Math.max(260, window.innerWidth - 16);
    const maxH = Math.max(180, window.innerHeight - 16);
    win.style.width = `${Math.round(Math.min(maxW, spec.width))}px`;
    win.style.height = `${Math.round(Math.min(maxH, spec.height))}px`;
    clampProblemPipIntoViewport();
    saveProblemPipSize();
}

function updateProblemPipButtonUi() {
    const btn = document.getElementById('btnToggleProblemPip');
    if (!btn) return;
    if (isProblemPipOpen) {
        btn.className = 'px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white border border-amber-500 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0';
    } else {
        btn.className = 'px-2 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/70 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0';
    }
}

function populateProblemPipContent() {
    const titleEl = document.getElementById('problemPipTitle');
    const descEl = document.getElementById('problemPipDesc');
    const expWrap = document.getElementById('problemPipExpectedWrap');
    const expEl = document.getElementById('problemPipExpected');
    const reqWrap = document.getElementById('problemPipReqWrap');
    const reqList = document.getElementById('problemPipReqList');

    if (activeMode === 'task') {
        const isTourGuide = typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode && typeof TOUR_PRACTICE_TASK !== 'undefined';
        const task = isTourGuide ? TOUR_PRACTICE_TASK : (tasks.find(t => t.id === lastWorkedTaskId) || tasks[0]);
        if (!task) return;
        if (titleEl) titleEl.innerText = task.title;
        if (descEl) {
            const stdinSample = (task.stdin || task.testCases?.[0]?.input || '').trim();
            descEl.innerText = stdinSample
                ? `${task.desc}\n\n【⌨️ 採点時の自動入力値 (input() 用)】\n${stdinSample}`
                : task.desc;
        }
        if (expWrap) expWrap.classList.remove('hidden');
        if (expEl) expEl.innerText = task.expected || '';
        if (reqWrap && reqList) {
            const reqs = task.requirements || [];
            if (reqs.length > 0) {
                reqWrap.classList.remove('hidden');
                reqList.innerHTML = reqs.map((r, i) => `
                    <div class="px-2 py-1 rounded bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] flex items-center gap-2">
                        <span>${i + 1}. ${escapeHtml(r.description)}</span>
                    </div>
                `).join('');
            } else {
                reqWrap.classList.add('hidden');
            }
        }
    } else {
        const proj = projectsData[currentProjectKey];
        if (titleEl) titleEl.innerText = proj ? `シナリオ: ${proj.name}` : '制作シナリオ';
        if (descEl) {
            const scenario = (proj?.scenario || '').trim();
            descEl.innerText = scenario || 'シナリオはまだ設定されていません。';
        }
        if (expWrap) expWrap.classList.add('hidden');
        if (reqWrap) reqWrap.classList.add('hidden');
    }
}

function clampProblemPipIntoViewport() {
    const win = document.getElementById('problemPipWindow');
    if (!win || win.classList.contains('hidden')) return;
    const rect = win.getBoundingClientRect();
    const maxW = Math.max(260, window.innerWidth - 16);
    const maxH = Math.max(160, window.innerHeight - 16);
    if (rect.width > maxW) win.style.width = `${maxW}px`;
    if (!win.classList.contains('pip-collapsed') && rect.height > maxH) win.style.height = `${maxH}px`;

    const updated = win.getBoundingClientRect();
    if (updated.left < 8 || updated.right > window.innerWidth - 8 || updated.top < 8 || updated.bottom > window.innerHeight - 8) {
        const clampedLeft = Math.max(8, Math.min(window.innerWidth - updated.width - 8, updated.left));
        const clampedTop = Math.max(8, Math.min(window.innerHeight - updated.height - 8, updated.top));
        win.style.left = `${Math.round(clampedLeft)}px`;
        win.style.top = `${Math.round(clampedTop)}px`;
        win.style.right = 'auto';
    }
}

function openProblemPip() {
    const win = document.getElementById('problemPipWindow');
    if (!win) return;
    initProblemPipInteractions();
    restoreProblemPipSize();
    populateProblemPipContent();
    win.classList.remove('hidden', 'pip-collapsed');
    isProblemPipOpen = true;
    updateProblemPipButtonUi();
    clampProblemPipIntoViewport();
    if (window.lucide) lucide.createIcons();
}

function closeProblemPip() {
    const win = document.getElementById('problemPipWindow');
    if (!win && !isProblemPipOpen) return;
    if (win) win.classList.add('hidden');
    isProblemPipOpen = false;
    updateProblemPipButtonUi();
}

function toggleProblemPip() {
    if (isProblemPipOpen) {
        closeProblemPip();
    } else {
        openProblemPip();
    }
}

function openProblemPipFromModal() {
    closePromptReaderModal();
    openProblemPip();
}

function toggleProblemPipCollapse() {
    const win = document.getElementById('problemPipWindow');
    if (!win) return;
    win.classList.toggle('pip-collapsed');
}

function initProblemPipInteractions() {
    if (problemPipInitialized) return;
    const win = document.getElementById('problemPipWindow');
    const header = document.getElementById('problemPipHeader');
    const handles = win ? win.querySelectorAll('[data-pip-resize]') : [];
    if (!win || !header || handles.length === 0) return;
    problemPipInitialized = true;

    // タイトルバードラッグによる自由配置
    header.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        const rect = win.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        win.style.left = `${Math.round(rect.left)}px`;
        win.style.top = `${Math.round(rect.top)}px`;
        win.style.right = 'auto';
        win.classList.add('pip-is-resizing');
        document.body.classList.add('is-resizing');

        const onMove = (ev) => {
            const curRect = win.getBoundingClientRect();
            const nextLeft = Math.max(4, Math.min(window.innerWidth - curRect.width - 4, ev.clientX - offsetX));
            const nextTop = Math.max(4, Math.min(window.innerHeight - curRect.height - 4, ev.clientY - offsetY));
            win.style.left = `${Math.round(nextLeft)}px`;
            win.style.top = `${Math.round(nextTop)}px`;
        };
        const onUp = () => {
            win.classList.remove('pip-is-resizing');
            document.body.classList.remove('is-resizing');
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    });

    // 8方向（上下左右の辺＋四隅）ドラッグによる自由リサイズ
    const MIN_W = 260;
    const MIN_H = 180;
    const MARGIN = 8;

    handles.forEach((handle) => {
        handle.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            const dir = handle.getAttribute('data-pip-resize') || 'se';
            const rect = win.getBoundingClientRect();
            const startX = e.clientX;
            const startY = e.clientY;
            const startLeft = rect.left;
            const startTop = rect.top;
            const startRight = rect.right;
            const startBottom = rect.bottom;
            const startW = rect.width;
            const startH = rect.height;

            win.style.left = `${Math.round(startLeft)}px`;
            win.style.top = `${Math.round(startTop)}px`;
            win.style.width = `${Math.round(startW)}px`;
            win.style.height = `${Math.round(startH)}px`;
            win.style.right = 'auto';
            win.classList.add('pip-is-resizing');
            document.body.classList.add('is-resizing');

            const onMove = (ev) => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;

                let nextLeft = startLeft;
                let nextTop = startTop;
                let nextW = startW;
                let nextH = startH;

                // 右方向へ伸縮
                if (dir.includes('e')) {
                    const maxW = Math.max(MIN_W, window.innerWidth - startLeft - MARGIN);
                    nextW = Math.max(MIN_W, Math.min(maxW, startW + dx));
                }
                // 左方向へ伸縮（右端位置を固定）
                if (dir.includes('w')) {
                    const maxLeft = startRight - MIN_W;
                    nextLeft = Math.max(MARGIN, Math.min(maxLeft, startLeft + dx));
                    nextW = startRight - nextLeft;
                }
                // 下方向へ伸縮
                if (dir.includes('s')) {
                    const maxH = Math.max(MIN_H, window.innerHeight - startTop - MARGIN);
                    nextH = Math.max(MIN_H, Math.min(maxH, startH + dy));
                }
                // 上方向へ伸縮（下端位置を固定）
                if (dir.includes('n')) {
                    const maxTop = startBottom - MIN_H;
                    nextTop = Math.max(MARGIN, Math.min(maxTop, startTop + dy));
                    nextH = startBottom - nextTop;
                }

                win.style.left = `${Math.round(nextLeft)}px`;
                win.style.top = `${Math.round(nextTop)}px`;
                win.style.width = `${Math.round(nextW)}px`;
                win.style.height = `${Math.round(nextH)}px`;
            };

            const onUp = () => {
                win.classList.remove('pip-is-resizing');
                document.body.classList.remove('is-resizing');
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                saveProblemPipSize();
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
    });

    window.addEventListener('resize', clampProblemPipIntoViewport);
}