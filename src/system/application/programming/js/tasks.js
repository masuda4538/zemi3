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

const TASK_CATEGORY_I18N_KEYS = {
    all: 'tasks.allTitle',
    output: 'sidebar.catOutput',
    calc: 'sidebar.catCalc',
    branch: 'sidebar.catBranch',
    loop: 'sidebar.catLoop'
};

/**
 * 課題のローカライズ済みタイトル HTML（ふりがな対応）を返す
 */
function getLocalizedTaskTitleHtml(task) {
    if (!task) return '';
    if (task.taskId && typeof tHtml === 'function') {
        const key = `taskTexts.${task.taskId}.title`;
        const val = tHtml(key, {}, '');
        if (val && val !== key) return val;
    }
    return escapeHtml(task.title || '');
}

/**
 * 課題のローカライズ済み説明 HTML（ふりがな対応）を返す
 */
function getLocalizedTaskDescHtml(task) {
    if (!task) return '';
    if (task.taskId && typeof tHtml === 'function') {
        const key = `taskTexts.${task.taskId}.desc`;
        const val = tHtml(key, {}, '');
        if (val && val !== key) return val;
    }
    return escapeHtml(task.desc || '');
}

/**
 * 課題のローカライズ済みプレーンテキスト（title 属性用）を返す
 */
function getLocalizedTaskTitleText(task) {
    if (!task) return '';
    if (task.taskId && typeof t === 'function') {
        const key = `taskTexts.${task.taskId}.title`;
        const val = t(key, {}, '');
        if (val && val !== key) return val;
    }
    return String(task.title || '');
}

function renderResumeTaskCard() {
    const section = document.getElementById('resumeTaskSection');
    const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
    const titleEl = document.getElementById('resumeTaskTitle');
    const accessEl = document.getElementById('resumeLastAccess');
    if (titleEl && task) titleEl.innerHTML = getLocalizedTaskTitleHtml(task);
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
        btn.className = 'comp-btn px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
    });
    const activeBtn = document.getElementById(`comp-${selectedCompletionFilter}`);
    if (activeBtn) {
        activeBtn.className = 'comp-btn px-3 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors';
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
        const catKey = TASK_CATEGORY_I18N_KEYS[selectedCategory] || 'tasks.allTitle';
        titleEl.innerHTML = `<span>${tHtml(catKey)}</span>`;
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
            ? 'h-8 px-2.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25 transition-colors shrink-0 flex items-center gap-1 cursor-pointer'
            : 'h-8 px-2.5 rounded-lg text-xs font-medium bg-transparent text-slate-400 dark:text-slate-500 border border-slate-900/[0.08] dark:border-white/[0.08] transition-colors shrink-0 flex items-center gap-1 opacity-55 cursor-default';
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
        btn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] transition-colors';
    });
    const allCatBtn = document.getElementById('cat-all');
    if (allCatBtn) allCatBtn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-white/[0.08] text-slate-900 dark:text-white transition-colors';

    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.className = 'diff-btn px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
    });
    const allDiffBtn = document.getElementById('diff-all');
    if (allDiffBtn) allDiffBtn.className = 'diff-btn px-3 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors';

    document.querySelectorAll('.comp-btn').forEach(btn => {
        btn.className = 'comp-btn px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
    });
    const allCompBtn = document.getElementById('comp-all');
    if (allCompBtn) allCompBtn.className = 'comp-btn px-3 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors';

    renderTasks();
}

function setCategory(cat) {
    selectedCategory = cat;
    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] transition-colors';
    });
    const activeBtn = document.getElementById(`cat-${cat}`);
    if (activeBtn) activeBtn.className = 'cat-btn w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-white/[0.08] text-slate-900 dark:text-white transition-colors';
    renderTasks();
}

function setDifficulty(diff) {
    selectedDifficulty = diff;
    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.className = 'diff-btn px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
    });
    const activeBtn = document.getElementById(`diff-${diff}`);
    if (activeBtn) activeBtn.className = 'diff-btn px-3 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors';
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
    task_python_010: '入力した数字を2倍にして表示する',
    task_python_011: 'len() で文字数を数えて表示する',
    task_python_012: '3教科の点数から平均を計算して表示する',
    task_python_013: '年齢に応じて入場料を3区分で判定する',
    task_python_014: 'while文で3から1へカウントダウンする',
    task_python_015: 'リストの中から最大値を探して表示する',
    task_python_016: 'append() でリストへ要素を追加する',
    task_python_017: 'def でオリジナルのあいさつ関数を作る',
    task_python_018: 'return で合計金額を返す関数を作る',
    task_python_019: '1〜10の偶数だけを合計して表示する',
    task_python_020: '辞書とinput()で商品の価格を調べて表示する'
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

/**
 * カード上の Q01 バッジと重複しないよう、タイトル先頭の「課題01: / もんだい01:」接頭辞を取り除く
 */
function stripTaskNumberPrefixHtml(titleHtml) {
    return String(titleHtml || '')
        .replace(/^(?:<ruby>課題<rt>[^<]*<\/rt><\/ruby>|課題|もんだい)\s*\d+\s*[:：]\s*/i, '')
        .trim();
}

/**
 * 次に挑戦すべき1問の課題IDを返す（直前課題が未クリアならそれ、それ以外は先頭の未クリア課題）
 */
function resolveNextRecommendedTaskId(passedSet) {
    if (!Array.isArray(tasks) || tasks.length === 0) return null;
    if (lastWorkedTaskId) {
        const lastObj = tasks.find(t => t.id === lastWorkedTaskId);
        if (lastObj && !passedSet.has(lastObj.id)) {
            return lastObj.id;
        }
    }
    const firstUnfinished = tasks.find(t => !passedSet.has(t.id));
    return firstUnfinished ? firstUnfinished.id : null;
}

function getTaskDifficultyStarsHtml(task) {
    const diff = task.difficulty || task.diff || 'easy';
    if (diff === 'hard') {
        return '<span class="text-[10px] tracking-tighter text-rose-500/80 dark:text-rose-400/85" title="上級">★★★</span>';
    }
    if (diff === 'medium') {
        return '<span class="text-[10px] tracking-tighter text-amber-500/85 dark:text-amber-400/85" title="中級">★★☆</span>';
    }
    return '<span class="text-[10px] tracking-tighter text-slate-400 dark:text-slate-500" title="初級">★☆☆</span>';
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
    const nextRecommendedTaskId = resolveNextRecommendedTaskId(passedSet);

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

    filtered.forEach((task, idx) => {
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
        const isNextTarget = !isCleared && task.id === nextRecommendedTaskId;

        // 使う関数タグ（モノトーン基調＋ヘアライン）
        const dictIds = Array.isArray(task.relatedDictIds) ? task.relatedDictIds : [];
        const tagBadges = dictIds.length > 0
            ? dictIds.map(dId => {
                const dObj = dictionaryData.find(d => d.id === dId);
                const label = dObj ? dObj.langs.python.name.split(' ')[0] : dId;
                return `
                    <button type="button" onclick="jumpToDictFromTaskCard('${escapeHtml(dId)}', event)" class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-900/[0.04] hover:bg-slate-900/[0.08] dark:bg-white/[0.06] dark:hover:bg-white/[0.11] text-slate-600 dark:text-slate-300 transition-colors" title="辞書を見る: ${escapeHtml(label)}">
                        <span>${escapeHtml(label)}</span>
                    </button>
                `;
            }).join('')
            : `<span class="text-[11px] text-slate-400">${tHtml('tasks.cardNone')}</span>`;

        const card = document.createElement('div');
        const stateClass = isPerfect
            ? 'task-card-perfect'
            : (isCleared
                ? 'task-card-passed'
                : (isNextTarget ? 'task-card-next' : 'task-card-unstarted'));
        card.className = `focus-ring task-card-item anim-card-stagger ${stateClass} p-3.5 pl-4 border cursor-pointer flex flex-col justify-between gap-2.5 group min-w-0`;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.style.setProperty('--anim-delay', `${Math.min(idx * 25, 250)}ms`);

        // スコアピルバッジ（＋次に解く1問には青い「次へ」ピル）
        const nextPillHtml = isNextTarget
            ? `<span class="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-600 text-white whitespace-nowrap leading-none">${tHtml('tasks.nextBadge')}</span>`
            : '';

        const scorePillHtml = isPerfect
            ? '<span class="shrink-0 font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 whitespace-nowrap leading-none tabular-nums">✓ 100点</span>'
            : (isCleared
                ? `<span class="shrink-0 font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-400 border border-amber-500/25 whitespace-nowrap leading-none tabular-nums">✓ ${displayScore !== null ? `${displayScore}点` : tHtml('tasks.cardPassed')}</span>`
                : (displayScore !== null
                    ? `<span class="shrink-0 font-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-600 dark:text-slate-300 border border-slate-900/[0.08] dark:border-white/[0.08] whitespace-nowrap leading-none tabular-nums">${displayScore}点</span>`
                    : '<span class="shrink-0 font-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-900/[0.04] dark:bg-white/[0.05] text-slate-400 dark:text-slate-500 border border-slate-900/[0.07] dark:border-white/[0.07] whitespace-nowrap leading-none tabular-nums">--点</span>'));

        const locTitleHtml = getLocalizedTaskTitleHtml(task);
        const cleanTitleHtml = stripTaskNumberPrefixHtml(locTitleHtml) || locTitleHtml;
        const locTitleText = getLocalizedTaskTitleText(task);
        const locDescHtml = getLocalizedTaskDescHtml(task);
        const briefDesc = (typeof audienceMode !== 'undefined' && audienceMode !== 'adult' && task.taskId)
            ? locDescHtml
            : escapeHtml(getBriefTaskSummary(task));

        const numTagHtml = task.isCustomScenario
            ? `<span class="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 leading-none shrink-0">${tHtml('tasks.customBadge')}</span>`
            : `<span class="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                isNextTarget
                    ? 'bg-brand-500/12 text-brand-700 dark:text-brand-300'
                    : 'bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-500 dark:text-slate-400'
            } leading-none shrink-0 tabular-nums">Q${String(task.id).padStart(2, '0')}</span>`;

        const starsHtml = getTaskDifficultyStarsHtml(task);

        // 左アクセントバー + Q番号＆難易度星 + ピルスコア + 1行説明 + 使う関数＆右下極小 ›
        card.innerHTML = `
            <div class="space-y-1.5 min-w-0">
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 min-w-0">
                        ${numTagHtml}
                        ${starsHtml}
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        ${nextPillHtml}
                        ${scorePillHtml}
                    </div>
                </div>
                <div class="space-y-0.5 min-w-0">
                    <h3 class="font-semibold text-[13.5px] text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors leading-snug truncate" title="${escapeHtml(locTitleText)}">${cleanTitleHtml}</h3>
                    ${briefDesc ? `<p class="text-xs text-slate-500 dark:text-slate-400 truncate leading-relaxed">${briefDesc}</p>` : ''}
                </div>
            </div>

            <div class="flex items-end justify-between gap-2 pt-0.5">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span class="text-[11px] font-medium text-slate-400 shrink-0">${tHtml('tasks.cardUsedFuncs')}</span>
                    <div class="flex flex-wrap gap-1">${tagBadges}</div>
                </div>
                <span aria-hidden="true" class="task-card-chevron text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 text-base font-medium leading-none shrink-0 pl-1">›</span>
            </div>
        `;
        card.onclick = (e) => {
            hideTaskHoverPreview();
            if (taskCardClickTimer) {
                clearTimeout(taskCardClickTimer);
                taskCardClickTimer = null;
            }
            if (e.detail >= 2) return;
            taskCardClickTimer = setTimeout(() => {
                taskCardClickTimer = null;
                openTaskDetailDrawer(task.id);
            }, 210);
        };
        card.ondblclick = (e) => {
            e.preventDefault();
            hideTaskHoverPreview();
            if (taskCardClickTimer) {
                clearTimeout(taskCardClickTimer);
                taskCardClickTimer = null;
            }
            if (isTaskDetailDrawerOpen()) closeTaskDetailDrawer();
            handleTaskCardClick(task.id, e);
        };
        card.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                hideTaskHoverPreview();
                openTaskDetailDrawer(task.id);
            }
        };
        card.addEventListener('mouseenter', () => scheduleTaskHoverPreview(task, card));
        card.addEventListener('mouseleave', () => hideTaskHoverPreview());
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
    if (activeTaskDetailDrawerId !== null && isTaskDetailDrawerOpen()) {
        openTaskDetailDrawer(activeTaskDetailDrawerId);
    }
}

// ===================================================================
// 課題詳細 オーバーレイ・サイドモーダル制御（暗幕＋右端スライドイン）
// ===================================================================

let activeTaskDetailDrawerId = null;
let taskCardClickTimer = null;

function isTaskDetailDrawerOpen() {
    const overlay = document.getElementById('taskDetailDrawerOverlay');
    return Boolean(overlay && !overlay.classList.contains('hidden'));
}

function openTaskDetailDrawer(taskId) {
    const task = tasks.find(t => t.id === taskId);
    const overlay = document.getElementById('taskDetailDrawerOverlay');
    if (!task || !overlay) return;

    hideTaskHoverPreview(240);
    activeTaskDetailDrawerId = task.id;

    const passedIds = typeof getPassedTaskIds === 'function' ? getPassedTaskIds() : [];
    const isCleared = passedIds.includes(task.id);
    const passedScores = typeof getPassedTaskScores === 'function' ? getPassedTaskScores() : {};
    const rawScore = passedScores[String(task.id)];
    let displayScore = (typeof rawScore === 'number' && !Number.isNaN(rawScore)) ? rawScore : null;
    if (displayScore === null && Array.isArray(studyHistoryRecords)) {
        const matchedScores = studyHistoryRecords
            .filter(rec => rec && typeof rec.score === 'number' && (rec.taskId === task.taskId || rec.taskTitle === task.title))
            .map(rec => Math.max(0, Math.min(100, Math.round(rec.score))));
        if (matchedScores.length > 0) displayScore = Math.max(...matchedScores);
    }
    const isPerfect = isCleared && displayScore === 100;

    // 1. カテゴリバッジ
    const catEl = document.getElementById('taskDetailDrawerCategory');
    if (catEl) {
        const catKey = TASK_CATEGORY_I18N_KEYS[task.category] || 'tasks.allTitle';
        catEl.innerHTML = tHtml(catKey);
    }

    // 2. 難易度バッジ（セマンティック色控えめ＋星表示）
    const diffEl = document.getElementById('taskDetailDrawerDifficulty');
    if (diffEl) {
        const diff = task.difficulty || task.diff || 'easy';
        const diffInfo = diff === 'hard'
            ? { key: 'tasks.diffHard', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-400' }
            : (diff === 'medium'
                ? { key: 'tasks.diffMedium', cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-400' }
                : { key: 'tasks.diffEasy', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400' });
        diffEl.className = `px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${diffInfo.cls}`;
        diffEl.innerHTML = tHtml(diffInfo.key);
    }

    // 3. タイトル＆ステータス
    const titleEl = document.getElementById('taskDetailDrawerTitle');
    if (titleEl) titleEl.innerHTML = getLocalizedTaskTitleHtml(task);

    const statusEl = document.getElementById('taskDetailDrawerStatus');
    if (statusEl) {
        const statusTextHtml = isPerfect
            ? tHtml('tasks.drawerStatusPerfect')
            : (isCleared ? tHtml('tasks.drawerStatusPassed') : tHtml('tasks.drawerStatusIncomplete'));
        const scoreStr = displayScore !== null ? `${displayScore}点` : '--点';
        const statusColorCls = isPerfect
            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
            : (isCleared ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500 dark:text-slate-400');
        statusEl.innerHTML = `${tHtml('tasks.drawerStatusPrefix')}<span class="${statusColorCls}">${statusTextHtml}</span> / ${escapeHtml(scoreStr)}`;
    }

    // 4. 問題文
    const descEl = document.getElementById('taskDetailDrawerDesc');
    if (descEl) descEl.innerHTML = getLocalizedTaskDescHtml(task);

    // 5. 使う関数（クリックでパネルを閉じて辞書へ移動）
    const funcsEl = document.getElementById('taskDetailDrawerFuncs');
    if (funcsEl) {
        const dictIds = Array.isArray(task.relatedDictIds) ? task.relatedDictIds : [];
        funcsEl.innerHTML = dictIds.length > 0
            ? dictIds.map(dId => {
                const dObj = dictionaryData.find(d => d.id === dId);
                const label = dObj ? dObj.langs.python.name.split(' ')[0] : dId;
                return `
                    <button type="button" onclick="closeTaskDetailDrawer(); jumpToDictFromTaskCard('${escapeHtml(dId)}', event)"
                        class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-medium bg-slate-900/[0.05] hover:bg-slate-900/[0.10] dark:bg-white/[0.07] dark:hover:bg-white/[0.13] text-slate-700 dark:text-slate-200 transition-colors"
                        title="辞書を見る: ${escapeHtml(label)}">
                        ${escapeHtml(label)}
                    </button>
                `;
            }).join('')
            : `<span class="text-xs text-slate-400">${tHtml('tasks.cardNone')}</span>`;
    }

    // 6. 入出力例（stdin / expected）
    const ioTitleEl = document.getElementById('taskDetailDrawerIoTitle');
    const inWrap = document.getElementById('taskDetailDrawerInputWrap');
    const inPre = document.getElementById('taskDetailDrawerInputPre');
    const outWrap = document.getElementById('taskDetailDrawerOutputWrap');
    const outPre = document.getElementById('taskDetailDrawerOutputPre');

    const sampleInput = (task.stdin && String(task.stdin).trim() !== '')
        ? String(task.stdin)
        : ((Array.isArray(task.testCases) && task.testCases[0] && task.testCases[0].input)
            ? String(task.testCases[0].input)
            : '');
    const sampleOutput = (task.expected && String(task.expected).trim() !== '')
        ? String(task.expected)
        : ((Array.isArray(task.testCases) && task.testCases[0] && task.testCases[0].expectedOutput)
            ? String(task.testCases[0].expectedOutput)
            : '');

    if (ioTitleEl) {
        ioTitleEl.innerHTML = sampleInput ? tHtml('tasks.drawerIoTitle') : tHtml('tasks.drawerOutputOnlyTitle');
    }
    if (inWrap && inPre) {
        if (sampleInput) {
            inPre.textContent = sampleInput;
            inWrap.classList.remove('hidden');
        } else {
            inPre.textContent = '';
            inWrap.classList.add('hidden');
        }
    }
    if (outWrap && outPre) {
        outPre.textContent = sampleOutput || '（出力例なし）';
    }

    // 7. 自作課題なら削除アクションを表示
    const customWrap = document.getElementById('taskDetailDrawerCustomActions');
    const delBtn = document.getElementById('taskDetailDrawerDeleteBtn');
    if (customWrap && delBtn) {
        if (task.isCustomScenario) {
            customWrap.classList.remove('hidden');
            delBtn.onclick = (e) => {
                closeTaskDetailDrawer();
                deleteCustomTask(task.id, e);
            };
        } else {
            customWrap.classList.add('hidden');
            delBtn.onclick = null;
        }
    }

    overlay.classList.remove('hidden');
    if (typeof applyI18nToDom === 'function') applyI18nToDom(overlay);
    if (window.lucide) lucide.createIcons();
}

function closeTaskDetailDrawer() {
    const overlay = document.getElementById('taskDetailDrawerOverlay');
    if (overlay) overlay.classList.add('hidden');
    activeTaskDetailDrawerId = null;
}

function startTaskFromDetailDrawer() {
    const targetId = activeTaskDetailDrawerId;
    closeTaskDetailDrawer();
    if (targetId !== null && targetId !== undefined) {
        handleTaskCardClick(targetId);
    }
}

// ===================================================================
// 課題カード ホバー時の問題文浮き出しプレビュー制御
// ===================================================================

let taskHoverPreviewTimer = null;
let suppressTaskHoverPreviewUntil = 0;

function scheduleTaskHoverPreview(task, cardEl) {
    if (isTaskDetailDrawerOpen()) return;
    if (Date.now() < suppressTaskHoverPreviewUntil) return;
    if (taskHoverPreviewTimer) clearTimeout(taskHoverPreviewTimer);
    taskHoverPreviewTimer = setTimeout(() => {
        if (isTaskDetailDrawerOpen()) return;
        if (Date.now() < suppressTaskHoverPreviewUntil) return;
        showTaskHoverPreview(task, cardEl);
    }, 180);
}

function showTaskHoverPreview(task, cardEl) {
    const popover = document.getElementById('taskHoverPreviewPopover');
    if (!popover || !task || !cardEl) return;

    const titleEl = document.getElementById('taskHoverPreviewTitle');
    const diffEl = document.getElementById('taskHoverPreviewDiff');
    const descEl = document.getElementById('taskHoverPreviewDesc');
    const expWrap = document.getElementById('taskHoverPreviewExpectedWrap');
    const expEl = document.getElementById('taskHoverPreviewExpected');
    const metaEl = document.getElementById('taskHoverPreviewMeta');

    if (titleEl) titleEl.innerHTML = getLocalizedTaskTitleHtml(task);
    if (diffEl) {
        const diffKey = task.diff === 'easy' ? 'tasks.diffEasy' : (task.diff === 'hard' ? 'tasks.diffHard' : 'tasks.diffMedium');
        diffEl.innerHTML = tHtml(diffKey);
    }
    if (descEl) descEl.innerHTML = getLocalizedTaskDescHtml(task);
    if (expWrap && expEl) {
        const expText = (task.expected || '').trim();
        if (expText) {
            expEl.textContent = expText;
            expWrap.classList.remove('hidden');
        } else {
            expWrap.classList.add('hidden');
        }
    }
    if (metaEl) metaEl.textContent = task.time ? `⏱ ${task.time}` : '';
    if (typeof applyI18nToDom === 'function') applyI18nToDom(popover);

    // 仮表示してサイズ計測し、画面端からはみ出さない位置へ配置
    popover.classList.remove('hidden', 'hover-popover-show');
    popover.style.left = '-9999px';
    popover.style.top = '-9999px';

    const rect = cardEl.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // まずカードの上側、入らなければ下側、横はカード中央基準でクランプ
    let left = rect.left + (rect.width - popRect.width) / 2;
    left = Math.max(margin, Math.min(vw - popRect.width - margin, left));

    let top = rect.top - popRect.height - 10;
    if (top < margin) {
        top = rect.bottom + 10;
    }
    if (top + popRect.height > vh - margin) {
        top = Math.max(margin, vh - popRect.height - margin);
    }

    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
    void popover.offsetWidth;
    popover.classList.add('hover-popover-show');
}

function hideTaskHoverPreview(suppressMs = 0) {
    if (suppressMs > 0) {
        suppressTaskHoverPreviewUntil = Math.max(suppressTaskHoverPreviewUntil, Date.now() + suppressMs);
    }
    if (taskHoverPreviewTimer) {
        clearTimeout(taskHoverPreviewTimer);
        taskHoverPreviewTimer = null;
    }
    const popover = document.getElementById('taskHoverPreviewPopover');
    if (popover) {
        popover.classList.add('hidden');
        popover.classList.remove('hover-popover-show');
    }
}

document.addEventListener('scroll', () => hideTaskHoverPreview(180), true);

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

    const qBadgeEl = document.getElementById('taskBannerQBadge');
    if (qBadgeEl) {
        qBadgeEl.innerHTML = task.isCustomScenario
            ? tHtml('tasks.customBadge')
            : `Q${String(task.id).padStart(2, '0')}`;
    }
    const rawTitleHtml = getLocalizedTaskTitleHtml(task);
    document.getElementById('taskBannerTitle').innerHTML = stripTaskNumberPrefixHtml(rawTitleHtml) || rawTitleHtml;
    const starsEl = document.getElementById('taskBannerDiffStars');
    if (starsEl) {
        starsEl.innerHTML = getTaskDifficultyStarsHtml(task);
    }

    const formattedExpected = task.expected.includes('\n')
        ? task.expected.replace(/\n/g, ' ↵ ')
        : task.expected;
    document.getElementById('taskBannerExpected').innerText = formattedExpected;

    const rightKind = document.getElementById('rightTaskKindLabel');
    if (rightKind) {
        rightKind.innerHTML = `<i data-lucide="target" class="w-3.5 h-3.5"></i> ${tHtml('tasks.currentTaskLabel')}`;
    }
    document.getElementById('rightTaskTitle').innerHTML = getLocalizedTaskTitleHtml(task);
    document.getElementById('rightTaskDesc').innerHTML = getLocalizedTaskDescHtml(task);
    const rightExpectedWrap = document.getElementById('rightTaskExpectedWrap');
    if (rightExpectedWrap) rightExpectedWrap.classList.remove('hidden');
    document.getElementById('rightTaskExpectedBadge').innerText = task.expected;

    const readerBtnLabel = document.getElementById('btnOpenPromptReaderLabel');
    if (readerBtnLabel) readerBtnLabel.innerHTML = tHtml('editor.openPromptReader');

    // 初回選択時は必ず白紙（''）で開始。入力途中コードがあれば空文字も含め正確に復元
    const hasSavedCode = Object.prototype.hasOwnProperty.call(userTaskCodes, taskId);
    const initialEditorCode = hasSavedCode ? userTaskCodes[taskId] : '';
    if (!isNewSelect || isNewSelect) {
        document.getElementById('codeEditor').value = initialEditorCode;
    }
    if (typeof syncEditorHistoryOnTargetLoad === 'function') {
        syncEditorHistoryOnTargetLoad(`task:${taskId}`, initialEditorCode);
    }
    if (typeof setEditorErrorLine === 'function') {
        setEditorErrorLine(null);
    }

    document.getElementById('currentEditorFileName').innerHTML = `<i data-lucide="terminal" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i><span>task_${taskId}.py</span>`;
    document.getElementById('consoleBody').innerHTML = `<span class="text-slate-500">${tHtml('tasks.consoleInitial')}</span>`;

    const aiText = document.getElementById('aiAdviceText');
    if (aiText) {
        aiText.innerHTML = tHtml('tasks.aiInitial');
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
    if (!confirm(t('tasks.resetConfirm'))) {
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
            kindBadge.innerHTML = task.isCustomScenario ? tHtml('tasks.modalKindCustom') : tHtml('tasks.modalKindNormal');
            kindBadge.className = 'px-2 py-0.5 rounded-md bg-brand-600 text-[10px] font-extrabold';
        }
        const diffKey = task.diff === 'easy' ? 'tasks.diffEasy' : (task.diff === 'hard' ? 'tasks.diffHard' : 'tasks.diffMedium');
        if (metaBadge) metaBadge.innerHTML = tHtml('tasks.modalMetaTime', { diff: t(diffKey), time: task.time });
        if (titleEl) titleEl.innerHTML = getLocalizedTaskTitleHtml(task);
        if (bodyLabel) {
            bodyLabel.innerHTML = `<i data-lucide="file-text" class="w-4 h-4"></i><span>${tHtml('tasks.modalBodyLabel')}</span>`;
        }
        if (bodyView) {
            const stdinSample = (task.stdin || task.testCases?.[0]?.input || '').trim();
            const descHtml = getLocalizedTaskDescHtml(task);
            bodyView.innerHTML = stdinSample
                ? `${descHtml}\n\n${tHtml('tasks.modalStdinHeader')}\n${escapeHtml(stdinSample)}`
                : descHtml;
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
                    ${tHtml('tasks.modalDictBtn', { id: dId })}
                </button>
            `).join('');
            const deleteBtn = (isTaskListPreview && task.isCustomScenario)
                ? `<button onclick="closePromptReaderModal(); deleteCustomTask(${task.id})" class="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg text-[11px] font-bold flex items-center gap-1">
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>${tHtml('tasks.modalDeleteBtn')}</span>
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
            kindBadge.innerHTML = isProjectListPreview ? tHtml('tasks.modalFreeKindPreview') : tHtml('tasks.modalFreeKindEdit');
            kindBadge.className = 'px-2 py-0.5 rounded-md bg-emerald-600 text-[10px] font-extrabold';
        }
        if (metaBadge) {
            metaBadge.innerText = isProjectListPreview
                ? `ファイル: ${fileNames.join(', ') || 'main.py'}`
                : `${proj.name} / ${currentFileKey || 'main.py'}`;
        }
        if (titleEl) titleEl.innerText = proj.desc ? `${proj.name} — ${proj.desc}` : proj.name;
        if (bodyLabel) {
            bodyLabel.innerHTML = `<i data-lucide="scroll-text" class="w-4 h-4 text-emerald-500"></i><span>${tHtml('tasks.modalFreeBodyLabel')}</span>`;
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