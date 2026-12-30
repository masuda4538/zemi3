// ===================================================================
// 共有状態変数 & ゼミ共通基盤 / Tauri v2 通信・共通ユーティリティ・履歴永続化
// ===================================================================

let audienceMode = 'adult'; // 'adult' | 'kid_high' | 'kid_low'
let isKidMode = false;
let isRubyEnabled = false;
let isDetailOpen = false;
let activeMode = 'task';
let currentProjectKey = 'janken_game';
let currentFileKey = 'main.py';
const navigationHistoryStack = [];
let lastWorkedTaskId = 1;
const userTaskCodes = {};
let currentSelectedLang = 'python';

let selectedDictCategory = 'all';
let showFavoritesOnly = false;
let dictViewLayout = 'cards'; // 'cards' | 'list'
let selectedDictDetailId = null;
let dictDetailLang = null;
let expandedDictAccordionId = null;
let selectedCategory = 'all';
let selectedDifficulty = 'all';
let selectedCompletionFilter = 'all'; // 'all' | 'incomplete' | 'completed'
let selectedHistoryStatusFilter = 'all'; // 'all' | 'passed' | 'runtime' | 'logic' | 'other'
let historyCalendarYear = new Date().getFullYear();
let historyCalendarMonth = new Date().getMonth(); // 0-11
let selectedHistoryDateKey = null; // 'YYYY/MM/DD' | null
let resumeFloatingDismissed = false;

// AI 段階的ヒント・実行回数連動の段階解放管理（0: 未取得 -> 1: 着眼点 -> 2: 原因・考え方 -> 3: 具体的な修正コード）
let currentAiHintLevel = 0;
let aiHintFetchedForCurrentRun = false;
let runCountForCurrentTarget = 0;
let adviceShownInCurrentRun = false;
let aiChatHistory = [];

// 対話型実行セッション管理
let activeInteractiveSessionId = null;
let interactivePollTimer = null;

// 非同期レース防止トークン（問題・ファイル切替や再実行でインクリメントし古い応答を破棄）
let aiRequestToken = 0;
let syntaxCheckToken = 0;
let gradeFinalizeToken = 0;

// 自由制作プロジェクトの作業フォルダパスキャッシュ（毎回全ファイル再保存するI/Oを削減）
const projectDirCache = {};

// 実行中状態フラグ（手動停止ボタン表示・二重実行防止用）
let isCodeRunning = false;

// 学習履歴のローカル永続化キー・状態（syncStatus: pending / synced / failed）
const STUDY_HISTORY_STORAGE_KEY = 'codelab_study_history';
const PASSED_TASKS_STORAGE_KEY = 'codelab_passed_tasks';
const PASSED_TASK_SCORES_STORAGE_KEY = 'codelab_passed_task_scores';
const PASSED_TASK_CODES_STORAGE_KEY = 'codelab_passed_task_codes';
const TASK_AI_USAGE_STORAGE_KEY = 'codelab_task_ai_usage';
const DICT_FAVORITES_STORAGE_KEY = 'codelab_dict_favorites';
const DICT_LAYOUT_STORAGE_KEY = 'codelab_dict_layout';
const TASK_AI_DISQUALIFY_THRESHOLD = 2;
let studyHistoryRecords = [];
let isProgrammingSqliteReady = false;
let programmingSqliteDbPath = '';
let taskDraftSqliteSaveTimer = null;

// 直近の実行結果（差分タブ・単一/両コード参照AIエラー分析・2段階採点・行ジャンプ用）
let lastRunState = {
    code: '',
    output: '',
    expected: '',
    passed: false,
    error: '',
    errorType: null,
    executionStatus: 'completed',
    evaluationStatus: 'completed',
    score: null,
    evaluationBreakdown: null,
    callerFile: '',
    callerLine: null,
    errorFile: '',
    errorCode: '',
    errorLine: null,
    aiReason: '',
    aiHardcoded: false
};

let editorPreferences = {
    showLineNumbers: true,
    fontSize: 'medium',
    fontSizePx: 15,
    fontFamily: 'default',
    autocompleteMode: 'off', // 'off' | 'ghost' | 'popup'
    padding: 'normal',
    fullscreenExitKey: 'Escape'
};

let aiPreferences = {
    autoHintOnError: true,
    defaultHintLevel: 1
};

let layoutConfig = {
    editorStyle: 'standard',
    activeLayoutKey: 'preset:standard',
    taskPos: 'right',
    aiPos: 'right',
    chatPos: 'right',
    dictPos: 'right'
};

/**
 * 課題・プロジェクト切替時に実行回数カウンタ・チャット履歴・固定フッターをリセットする
 */
function resetTargetSessionCounters() {
    runCountForCurrentTarget = 0;
    adviceShownInCurrentRun = false;
    aiHintFetchedForCurrentRun = false;
    if (typeof isAiHintLoading !== 'undefined') isAiHintLoading = false;
    aiChatHistory = [];
    if (typeof renderAiChatMessages === 'function') renderAiChatMessages();
    if (typeof renderAiValidityMemo === 'function') renderAiValidityMemo(null);
    if (typeof clearConsoleFixedFooter === 'function') clearConsoleFixedFooter();
}

/**
 * 問題・ファイル切替時に進行中の非同期応答（AIヒント・構文チェック）を無効化する
 */
function invalidateAsyncRequests() {
    aiRequestToken++;
    syntaxCheckToken++;
    gradeFinalizeToken++;
}

async function invokeRust(cmd, args = {}) {
    // 1. ゼミ共通基盤の app.invoke を優先使用
    if (window.app && typeof window.app.invoke === 'function') {
        return await window.app.invoke(cmd, args);
    }
    // 2. 単独起動・フォールバック用 (Tauri v2 標準)
    if (window.__TAURI__?.core?.invoke) {
        return await window.__TAURI__.core.invoke(cmd, args);
    }
    throw new Error('Rust バックエンドに接続できません。zemi3 の npm run tauri dev から開いてください。');
}

/**
 * 共通基盤の実績（アチーブ）を安全に解除する
 */
function unlockAppAchievement(achId) {
    try {
        if (window.app && typeof window.app.unlock === 'function') {
            window.app.unlock(achId);
        }
    } catch (e) {
        console.warn('実績解除スキップ:', e);
    }
}

/**
 * 共通基盤の進捗型実績（アチーブ）を安全に加算する
 */
function addAppAchievementProgress(achId, amount = 1) {
    try {
        if (window.app && typeof window.app.addProgress === 'function') {
            window.app.addProgress(achId, amount);
        }
    } catch (e) {
        console.warn('実績進捗加算スキップ:', e);
    }
}

/**
 * 共通基盤の進捗型実績（アチーブ）の現在値を安全に設定する
 */
function setAppAchievementProgress(achId, value) {
    try {
        if (window.app && typeof window.app.setProgress === 'function') {
            window.app.setProgress(achId, value);
        }
    } catch (e) {
        console.warn('実績進捗設定スキップ:', e);
    }
}

/**
 * クリア済み課題ID配列を取得する
 */
function getPassedTaskIds() {
    try {
        const raw = localStorage.getItem(PASSED_TASKS_STORAGE_KEY);
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

/**
 * 課題ごとの合格最高点マップ { [taskId]: number } を取得する
 */
function getPassedTaskScores() {
    try {
        const raw = localStorage.getItem(PASSED_TASK_SCORES_STORAGE_KEY);
        const parsed = JSON.parse(raw || '{}');
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}

/**
 * 指定課題の合格最高点（未記録なら null）を取得する
 */
function getPassedTaskScore(taskId) {
    const scores = getPassedTaskScores();
    const val = scores[String(taskId)];
    return (typeof val === 'number' && !Number.isNaN(val)) ? val : null;
}

/**
 * 課題ごとの合格時コードマップ { [taskId]: string } を取得する
 */
function getPassedTaskCodes() {
    try {
        const raw = localStorage.getItem(PASSED_TASK_CODES_STORAGE_KEY);
        const parsed = JSON.parse(raw || '{}');
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}

/**
 * 指定課題の合格時保存コード（未保存なら null）を取得する
 */
function getPassedTaskCode(taskId) {
    const map = getPassedTaskCodes();
    const key = String(taskId);
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

/**
 * 合格済み課題ID・最高点数・合格時のコードをローカルに記録し、課題一覧・履歴サマリーへ反映する
 */
function recordPassedTaskId(taskId, score = null, passedCode = null) {
    try {
        const list = getPassedTaskIds();
        if (!list.includes(taskId)) {
            list.push(taskId);
            localStorage.setItem(PASSED_TASKS_STORAGE_KEY, JSON.stringify(list));
        }
        if (typeof score === 'number' && !Number.isNaN(score)) {
            const clamped = Math.max(0, Math.min(100, Math.round(score)));
            const scores = getPassedTaskScores();
            const key = String(taskId);
            const prev = typeof scores[key] === 'number' ? scores[key] : -1;
            if (clamped > prev) {
                scores[key] = clamped;
                localStorage.setItem(PASSED_TASK_SCORES_STORAGE_KEY, JSON.stringify(scores));
            }
        }
        if (typeof passedCode === 'string') {
            const codeMap = getPassedTaskCodes();
            codeMap[String(taskId)] = passedCode;
            localStorage.setItem(PASSED_TASK_CODES_STORAGE_KEY, JSON.stringify(codeMap));
        }
        sqliteSaveTaskProgress(taskId, {
            isPassed: true,
            bestScore: (typeof score === 'number' && !Number.isNaN(score)) ? Math.max(0, Math.min(100, Math.round(score))) : null,
            passedCode: typeof passedCode === 'string' ? passedCode : null
        });
        if (typeof renderTasks === 'function') renderTasks();
    } catch (e) {}
}

/**
 * 過去の学習履歴にある合格スコアを passedTaskScores へ自動補完する
 */
function backfillPassedTaskScoresFromHistory() {
    try {
        const scores = getPassedTaskScores();
        let changed = false;
        studyHistoryRecords.forEach(rec => {
            if (!rec || !rec.isPassed || typeof rec.score !== 'number') return;
            const target = typeof resolveHistoryJumpTarget === 'function' ? resolveHistoryJumpTarget(rec) : null;
            if (target?.type !== 'task' || !target.task) return;
            const key = String(target.task.id);
            const clamped = Math.max(0, Math.min(100, Math.round(rec.score)));
            if (typeof scores[key] !== 'number' || clamped > scores[key]) {
                scores[key] = clamped;
                changed = true;
            }
        });
        if (changed) {
            localStorage.setItem(PASSED_TASK_SCORES_STORAGE_KEY, JSON.stringify(scores));
        }
    } catch (e) {}
}

/**
 * 課題ごとの AI 利用回数マップ { [taskId]: number } を取得する
 */
function getTaskAiUsageMap() {
    try {
        const raw = localStorage.getItem(TASK_AI_USAGE_STORAGE_KEY);
        const parsed = JSON.parse(raw || '{}');
        return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
        return {};
    }
}

/**
 * 指定課題の現在の挑戦における AI 利用回数を取得する
 */
function getTaskAiUsageCount(taskId) {
    if (taskId === null || taskId === undefined) return 0;
    const map = getTaskAiUsageMap();
    const val = Number(map[String(taskId)] || 0);
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
}

/**
 * 指定課題の AI 利用回数を +1 し、UI 表示を更新する
 */
function incrementTaskAiUsageCount(taskId) {
    if (taskId === null || taskId === undefined) return 0;
    const map = getTaskAiUsageMap();
    const key = String(taskId);
    const next = (Number(map[key]) || 0) + 1;
    map[key] = next;
    try {
        localStorage.setItem(TASK_AI_USAGE_STORAGE_KEY, JSON.stringify(map));
    } catch (e) {}
    sqliteSaveTaskProgress(taskId, { aiUsageCount: next });
    if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    return next;
}

/**
 * 指定課題の AI 利用回数を 0 にリセットする（合格時・白紙から自力再挑戦時）
 */
function resetTaskAiUsageCount(taskId) {
    if (taskId === null || taskId === undefined) return;
    const map = getTaskAiUsageMap();
    const key = String(taskId);
    if (Object.prototype.hasOwnProperty.call(map, key)) {
        delete map[key];
        try {
            localStorage.setItem(TASK_AI_USAGE_STORAGE_KEY, JSON.stringify(map));
        } catch (e) {}
    }
    sqliteSaveTaskProgress(taskId, { aiUsageCount: 0 });
    if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
}

/**
 * 指定課題が AI 利用超過（2回以上）により合格対象外になっているかを判定する
 */
function isTaskDisqualifiedByAi(taskId) {
    return getTaskAiUsageCount(taskId) >= TASK_AI_DISQUALIFY_THRESHOLD;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatHintMarkdown(text) {
    return escapeHtml(text)
        .replace(/&lt;ruby&gt;([^&<>]+?)&lt;rt&gt;([^&<>]+?)&lt;\/rt&gt;&lt;\/ruby&gt;/g, '<ruby>$1<rt>$2</rt></ruby>')
        .replace(/```python\s*([\s\S]*?)```/g, '<pre class="bg-slate-900 text-emerald-300 p-2 rounded my-1.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">$1</pre>')
        .replace(/```([\s\S]*?)```/g, '<pre class="bg-slate-900 text-slate-200 p-2 rounded my-1.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">$1</pre>')
        .replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-900 dark:text-white">$1</strong>')
        .replace(/`([^`]+)`/g, '<code class="bg-slate-200 dark:bg-slate-800 px-1 py-0.5 rounded text-brand-600 dark:text-brand-400 font-mono font-bold">$1</code>')
        .replace(/\n/g, '<br>');
}

function resetLastRunState() {
    lastRunState = {
        code: '',
        output: '',
        expected: '',
        passed: false,
        error: '',
        errorType: null,
        executionStatus: 'completed',
        evaluationStatus: 'completed',
        score: null,
        evaluationBreakdown: null,
        callerFile: '',
        callerLine: null,
        errorFile: '',
        errorCode: '',
        errorLine: null
    };
}

/**
 * ISO 8601 タイムゾーン付き日時を生成する（例: 2026-12-01T11:35:00+09:00）
 */
function nowIsoWithTimezone() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const offsetMin = -d.getTimezoneOffset();
    const sign = offsetMin >= 0 ? '+' : '-';
    const absOff = Math.abs(offsetMin);
    const offH = pad(Math.floor(absOff / 60));
    const offM = pad(absOff % 60);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${offH}:${offM}`;
}

/**
 * ISO 8601 日時を読みやすい表示（YYYY/MM/DD HH:MM）へ変換する
 */
function formatDisplayTimestamp(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 内部 errorType（6種固定）を初学者向けのやさしい日本語ラベルに変換する
 */
function formatErrorTypeLabel(errorType) {
    const map = {
        SyntaxError: '書き方のミス',
        RuntimeError: '実行中のエラー',
        LogicError: '結果のちがい',
        Timeout: '時間切れ（停止）',
        EnvironmentError: '実行環境のエラー',
        AIError: 'AI採点未完了'
    };
    return map[errorType] || 'エラー';
}

/**
 * 保存済みの学習履歴を localStorage から読み込む
 */
function loadStudyHistory() {
    try {
        const raw = localStorage.getItem(STUDY_HISTORY_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        studyHistoryRecords = Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        studyHistoryRecords = [];
    }
    backfillPassedTaskScoresFromHistory();
    renderStudyHistory();
}

/**
 * 学習履歴を localStorage へ保存する（最新200件まで保持）
 */
function saveStudyHistory() {
    try {
        const trimmed = studyHistoryRecords.slice(0, 200);
        studyHistoryRecords = trimmed;
        localStorage.setItem(STUDY_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {
        console.warn('学習履歴の保存エラー:', e);
    }
}

/**
 * 復元不可な SHA-256 コードハッシュを生成する（コード本文はクラウドへ送信しない）
 */
async function computeCodeHashSha256(code) {
    try {
        if (!code || !window.crypto?.subtle) return null;
        const data = new TextEncoder().encode(code);
        const hashBuf = await window.crypto.subtle.digest('SHA-256', data);
        const hex = Array.from(new Uint8Array(hashBuf))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('');
        return `sha256:${hex}`;
    } catch (e) {
        return null;
    }
}

/**
 * 現在のログインユーザーIDを取得（未ログイン時は 'guest'）
 */
function getCurrentSyncUserId() {
    const uid = window.app?.user?.userId;
    return (typeof uid === 'string' && uid.trim()) ? uid.trim() : 'guest';
}

/**
 * 正規スキーマ準拠で学習記録を追加・永続化し、履歴ビューへ反映する
 */
function recordStudyLog(entry) {
    const uid = getCurrentSyncUserId();
    const record = {
        recordId: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: uid,
        timestamp: entry.timestamp || nowIsoWithTimezone(),
        language: 'python',
        mode: entry.mode || activeMode,
        taskId: entry.taskId || null,
        taskNumId: entry.taskNumId ?? null,
        projectName: entry.projectName || null,
        title: entry.title || '無題',
        statusText: entry.statusText || '実行完了',
        badgeClass: entry.badgeClass || 'bg-slate-100 text-slate-700',
        isPassed: Boolean(entry.isPassed),
        score: typeof entry.score === 'number' ? entry.score : null,
        evaluationStatus: entry.evaluationStatus || 'completed',
        errorType: entry.errorType || null,
        callerFile: entry.callerFile || null,
        callerLine: entry.callerLine || null,
        errorFile: entry.errorFile || null,
        errorLine: entry.errorLine || null,
        codeHash: entry.codeHash || null,
        codeSnippet: String(entry.codeForHash || lastRunState?.code || '').slice(0, 6000),
        memo: entry.memo || '',
        syncStatus: entry.syncStatus || 'pending',
        syncError: null
    };

    studyHistoryRecords.unshift(record);
    saveStudyHistory();
    sqlitePersistStudyLog(record);
    renderStudyHistory();

    // 復元不可 SHA-256 ハッシュを非同期付与し、SQLite へ反映＆ログイン中なら自動同期を試行
    const sourceCode = entry.codeForHash || lastRunState?.code || '';
    computeCodeHashSha256(sourceCode).then(hash => {
        if (hash) {
            record.codeHash = hash;
            saveStudyHistory();
            sqlitePersistStudyLog(record);
        }
        if (uid !== 'guest' && navigator.onLine) {
            syncPendingStudyLogs(false);
        }
    });

    return record;
}

/**
 * 未同期・同期失敗キュー（pending / failed）をバックエンド経由で DB 同期する（AC-07）
 */
let isSyncingStudyLogs = false;
async function syncPendingStudyLogs(manual = false) {
    if (isSyncingStudyLogs) return;
    const uid = getCurrentSyncUserId();
    const msgBar = document.getElementById('historySyncMessageBar');

    if (uid === 'guest') {
        if (manual && msgBar) {
            msgBar.classList.remove('hidden');
            msgBar.innerText = 'ℹ️ ゲストモードのため端末内のみ保存されています。ログインするとクラウド同期できます。';
        }
        updateHistorySyncSummaryBadge();
        return;
    }

    const targets = studyHistoryRecords.filter(
        r => r.userId === uid && (r.syncStatus === 'pending' || r.syncStatus === 'failed')
    );

    if (targets.length === 0) {
        if (manual && msgBar) {
            msgBar.classList.remove('hidden');
            msgBar.innerText = '✔ すべての学習記録が同期済みです。';
        }
        updateHistorySyncSummaryBadge();
        return;
    }

    isSyncingStudyLogs = true;
    try {
        const payloadRecords = targets.map(r => ({
            recordId: r.recordId,
            taskId: r.taskId || null,
            timestamp: r.timestamp,
            isPassed: Boolean(r.isPassed),
            score: typeof r.score === 'number' ? r.score : null,
            errorType: r.errorType || null,
            title: r.title || null,
            memo: r.memo || null,
            callerFile: r.callerFile || null,
            callerLine: r.callerLine || null,
            errorFile: r.errorFile || null,
            errorLine: r.errorLine || null,
            codeHash: r.codeHash || null
        }));

        const res = await invokeRust('sync_study_logs', {
            userId: uid,
            records: payloadRecords
        });

        const syncedSet = new Set(res?.syncedIds || []);
        const failedMap = new Map((res?.failedItems || []).map(f => [f.recordId, f.reason]));

        const syncUpdates = [];
        studyHistoryRecords.forEach(r => {
            if (syncedSet.has(r.recordId)) {
                r.syncStatus = 'synced';
                r.syncError = null;
                syncUpdates.push({ recordId: r.recordId, syncStatus: 'synced', syncError: null });
            } else if (failedMap.has(r.recordId)) {
                r.syncStatus = res?.connected ? 'failed' : 'pending';
                r.syncError = failedMap.get(r.recordId);
                syncUpdates.push({ recordId: r.recordId, syncStatus: r.syncStatus, syncError: r.syncError });
            }
        });

        saveStudyHistory();
        if (syncUpdates.length > 0) {
            sqliteUpdateStudyLogSyncStatuses(syncUpdates);
        }
        renderStudyHistory();

        if (manual && msgBar) {
            msgBar.classList.remove('hidden');
            msgBar.innerText = res?.message || '同期処理が完了しました。';
        }
    } catch (e) {
        if (manual && msgBar) {
            msgBar.classList.remove('hidden');
            msgBar.innerText = `⚠️ 同期に失敗しました（ローカル記録は保持されています）: ${e?.message || e}`;
        }
    } finally {
        isSyncingStudyLogs = false;
        updateHistorySyncSummaryBadge();
    }
}

/**
 * 同期状態サマリーバッジ（同期済み / 同期待ち / 同期失敗）を更新する
 */
function updateHistorySyncSummaryBadge() {
    const badge = document.getElementById('historySyncSummaryBadge');
    if (!badge) return;
    const uid = getCurrentSyncUserId();
    const pendingCount = studyHistoryRecords.filter(r => r.syncStatus === 'pending').length;
    const failedCount = studyHistoryRecords.filter(r => r.syncStatus === 'failed').length;

    if (uid === 'guest') {
        badge.className = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
        const storeLabel = isProgrammingSqliteReady ? 'SQLite保存' : 'ローカル保存';
        badge.innerText = `ゲスト（${storeLabel} ${studyHistoryRecords.length}件）`;
        if (programmingSqliteDbPath) {
            badge.title = `ローカルSQLite: ${programmingSqliteDbPath}`;
        }
    } else if (failedCount > 0) {
        badge.className = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800';
        badge.innerText = `● 同期失敗 ${failedCount}件（再試行可能）`;
    } else if (pendingCount > 0) {
        badge.className = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
        badge.innerText = `● 同期待ち ${pendingCount}件`;
    } else {
        badge.className = 'text-[11px] font-bold px-2.5 py-1 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
        badge.innerText = '● 同期済み';
    }
}

let guestMergeBannerDismissed = false;

/**
 * ゲスト中の記録をログインアカウントへ統合する確認バナーを更新する（AC-08）
 */
async function refreshGuestMergeBanner() {
    const banner = document.getElementById('guestMergeBanner');
    const detail = document.getElementById('guestMergeDetailText');
    if (!banner || !detail) return;

    const uid = getCurrentSyncUserId();
    const guestRecs = studyHistoryRecords.filter(r => r.userId === 'guest');
    if (uid === 'guest' || guestRecs.length === 0 || guestMergeBannerDismissed) {
        banner.classList.add('hidden');
        return;
    }

    const sortedTs = guestRecs.map(r => r.timestamp).filter(Boolean).sort();
    const guestRange = sortedTs.length > 0
        ? `${formatDisplayTimestamp(sortedTs[0])} 〜 ${formatDisplayTimestamp(sortedTs[sortedTs.length - 1])}`
        : '期間不明';

    let cloudText = 'クラウド記録を確認中...';
    try {
        const summary = await invokeRust('fetch_cloud_study_summary', { userId: uid });
        cloudText = summary?.connected
            ? `クラウド記録: ${summary.count}件${summary.oldestAt ? `（${summary.oldestAt} 〜 ${summary.newestAt}）` : ''}`
            : 'クラウド未接続（統合後は同期待ちキューへ積まれます）';
    } catch (e) {
        cloudText = 'クラウド未接続（ローカルで安全に統合できます）';
    }

    detail.innerText = `ローカル（ゲスト）: ${guestRecs.length}件（${guestRange}） ／ ${cloudText}。既存記録を上書き削除せず recordId で重複排除して統合します。`;
    banner.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

function dismissGuestMergeBanner() {
    guestMergeBannerDismissed = true;
    const banner = document.getElementById('guestMergeBanner');
    if (banner) banner.classList.add('hidden');
}

async function mergeGuestRecordsToCurrentUser() {
    const uid = getCurrentSyncUserId();
    if (uid === 'guest') return;

    const guestCount = studyHistoryRecords.filter(r => r.userId === 'guest').length;
    if (guestCount === 0) return;
    if (!confirm(`ゲスト中の学習記録 ${guestCount} 件をアカウント「${uid}」へ統合しますか？\n（既存記録は消去されず、重複なしでマージされます）`)) {
        return;
    }

    const seenIds = new Set();
    const merged = [];
    for (const rec of studyHistoryRecords) {
        if (seenIds.has(rec.recordId)) continue;
        seenIds.add(rec.recordId);
        if (rec.userId === 'guest') {
            rec.userId = uid;
            rec.syncStatus = 'pending';
            rec.syncError = null;
        }
        merged.push(rec);
    }

    studyHistoryRecords = merged;
    saveStudyHistory();
    await sqliteMergeGuestLogsOnDisk(uid);
    renderStudyHistory();
    dismissGuestMergeBanner();
    await syncPendingStudyLogs(true);
}

function classifyHistoryRecordBucket(rec) {
    if (rec.isPassed) return 'passed';
    if (rec.errorType === 'LogicError') return 'logic';
    if (rec.errorType === 'SyntaxError' || rec.errorType === 'RuntimeError' || rec.errorType === 'Timeout') return 'runtime';
    return 'other';
}

function setHistoryStatusFilter(filter) {
    selectedHistoryStatusFilter = filter || 'all';
    document.querySelectorAll('.hist-filter-btn').forEach(btn => {
        btn.className = 'hist-filter-btn px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
    });
    const activeBtn = document.getElementById(`histFilter-${selectedHistoryStatusFilter}`);
    if (activeBtn) {
        activeBtn.className = 'hist-filter-btn px-3 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors';
    }
    renderStudyHistory();
}

function getDateGroupKey(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '日付不明';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

function formatTimeOnly(isoStr) {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateKeyFromParts(year, monthIndex, day) {
    const pad = n => String(n).padStart(2, '0');
    return `${year}/${pad(monthIndex + 1)}/${pad(day)}`;
}

function parseDateKeyParts(dateKey) {
    if (!dateKey || typeof dateKey !== 'string') return null;
    const m = dateKey.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
    if (!m) return null;
    return {
        year: Number(m[1]),
        monthIndex: Number(m[2]) - 1,
        day: Number(m[3])
    };
}

/**
 * 履歴画面を開いたときの初期状態へ整える（今月のカレンダーを先に出し、今日の日付をハイライト表示する）
 */
function resetHistoryCalendarSelection() {
    selectedHistoryDateKey = null;
    const now = new Date();
    historyCalendarYear = now.getFullYear();
    historyCalendarMonth = now.getMonth();
}

/**
 * カレンダーの表示月を前後へ移動する
 * @param {number} delta
 */
function changeHistoryCalendarMonth(delta) {
    const d = new Date(historyCalendarYear, historyCalendarMonth + delta, 1);
    historyCalendarYear = d.getFullYear();
    historyCalendarMonth = d.getMonth();
    renderStudyHistory();
}

/**
 * カレンダーの表示月を今月へ戻す
 */
function jumpHistoryCalendarToday() {
    const now = new Date();
    historyCalendarYear = now.getFullYear();
    historyCalendarMonth = now.getMonth();
    renderStudyHistory();
}

/**
 * 最新の記録がある日付へ移動して選択表示する
 */
function jumpHistoryCalendarLatest() {
    const filtered = studyHistoryRecords.filter(rec => {
        if (selectedHistoryStatusFilter === 'all') return true;
        return classifyHistoryRecordBucket(rec) === selectedHistoryStatusFilter;
    });
    const targetRec = filtered[0] || studyHistoryRecords[0];
    if (!targetRec) return;
    const dateKey = getDateGroupKey(targetRec.timestamp);
    const parts = parseDateKeyParts(dateKey);
    if (parts) {
        historyCalendarYear = parts.year;
        historyCalendarMonth = parts.monthIndex;
    }
    selectHistoryCalendarDate(dateKey);
}

/**
 * カレンダー上の日付を選択して、その日の実行結果・エラー詳細画面へ切り替える
 * @param {string} dateKey
 */
function selectHistoryCalendarDate(dateKey, recordSwipe = true) {
    if (recordSwipe && selectedHistoryDateKey !== (dateKey || null) && typeof recordNavHistoryStep === 'function') {
        recordNavHistoryStep();
    }
    selectedHistoryDateKey = dateKey || null;
    renderStudyHistory();
    const historyView = document.getElementById('view-history-container');
    if (historyView) historyView.scrollTop = 0;
}

/**
 * カレンダーの日付選択を解除してカレンダー画面へ戻る
 */
function clearHistoryCalendarSelection(recordSwipe = true) {
    if (recordSwipe && selectedHistoryDateKey && typeof recordNavHistoryStep === 'function') {
        recordNavHistoryStep();
    }
    selectedHistoryDateKey = null;
    renderStudyHistory();
    const historyView = document.getElementById('view-history-container');
    if (historyView) historyView.scrollTop = 0;
}

/**
 * 学習履歴の月間カレンダーを描画する
 * @param {Map<string, Array>} dateGroups
 * @param {string|null} latestDateKey
 */
function renderHistoryCalendar(dateGroups, latestDateKey) {
    const monthLabelEl = document.getElementById('historyCalendarMonthLabel');
    const weekdaysEl = document.getElementById('historyCalendarWeekdays');
    const gridEl = document.getElementById('historyCalendarGrid');
    const latestBtn = document.getElementById('btnHistoryJumpLatest');
    if (!gridEl) return;

    if (monthLabelEl) {
        monthLabelEl.innerHTML = tHtml('history.calendarMonthLabel', {
            year: historyCalendarYear,
            month: historyCalendarMonth + 1
        });
    }
    if (latestBtn) {
        latestBtn.classList.toggle('hidden', !latestDateKey);
    }

    if (weekdaysEl) {
        const weekdays = t('history.calendarWeekdays').split(',');
        weekdaysEl.innerHTML = weekdays.map((label, idx) => {
            const colorCls = idx === 0
                ? 'text-rose-500 dark:text-rose-400'
                : (idx === 6 ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400');
            return `<div class="py-1 text-[11px] font-extrabold ${colorCls}">${escapeHtml(label)}</div>`;
        }).join('');
    }

    const firstDayOfWeek = new Date(historyCalendarYear, historyCalendarMonth, 1).getDay();
    const daysInMonth = new Date(historyCalendarYear, historyCalendarMonth + 1, 0).getDate();
    const todayKey = getDateGroupKey(new Date().toISOString());

    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
        cells.push('<div class="h-full min-h-[56px] rounded-xl bg-slate-50/40 dark:bg-slate-950/30 border border-transparent"></div>');
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = formatDateKeyFromParts(historyCalendarYear, historyCalendarMonth, day);
        const dayRecs = dateGroups.get(dateKey) || [];
        const hasRecs = dayRecs.length > 0;
        const isToday = dateKey === todayKey;
        const isSelected = selectedHistoryDateKey === dateKey;
        const dow = (firstDayOfWeek + day - 1) % 7;

        let passedCount = 0;
        let runtimeCount = 0;
        let logicCount = 0;
        let otherCount = 0;
        dayRecs.forEach(r => {
            const b = classifyHistoryRecordBucket(r);
            if (b === 'passed') passedCount++;
            else if (b === 'runtime') runtimeCount++;
            else if (b === 'logic') logicCount++;
            else otherCount++;
        });

        const dots = [];
        if (passedCount > 0) dots.push('<span class="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>');
        if (runtimeCount > 0) dots.push('<span class="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>');
        if (logicCount > 0) dots.push('<span class="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>');
        if (otherCount > 0) dots.push('<span class="w-2 h-2 rounded-full bg-slate-400 inline-block"></span>');

        const dayNumColor = isSelected || isToday
            ? 'text-brand-600 dark:text-brand-400'
            : (dow === 0 ? 'text-rose-500 dark:text-rose-400' : (dow === 6 ? 'text-sky-600 dark:text-sky-400' : 'text-slate-700 dark:text-slate-200'));

        const cellCls = isSelected
            ? 'history-cal-cell-selected border border-brand-500 bg-brand-500/[0.08] dark:bg-brand-500/[0.14]'
            : isToday
                ? 'history-cal-cell-today border border-brand-500/60 bg-brand-500/[0.05] dark:bg-brand-500/[0.10]'
                : hasRecs
                    ? 'border border-slate-900/[0.10] dark:border-white/[0.10] bg-slate-900/[0.025] dark:bg-white/[0.04] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07]'
                    : 'border border-slate-900/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#12161f] hover:bg-slate-50 dark:hover:bg-white/[0.03]';

        const dayNumHtml = isToday
            ? `<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-semibold font-mono tabular-nums">${day}</span>`
            : `<span class="text-xs font-semibold font-mono tabular-nums ${dayNumColor}">${day}</span>`;

        const todayBadge = isToday
            ? `<span class="px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-600 dark:text-brand-400 text-[9px] font-semibold leading-none">${tHtml('history.calendarTodayTag')}</span>`
            : '';

        const countBadgeHtml = hasRecs
            ? `<span class="text-[10px] font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums">${tHtml('history.countItems', { count: dayRecs.length })}</span>`
            : '';

        cells.push(`
            <button type="button" onclick="selectHistoryCalendarDate('${dateKey}')"
                class="history-cal-cell h-full min-h-[56px] p-2.5 rounded-lg text-left flex flex-col justify-between cursor-pointer ${cellCls}">
                <div class="flex items-center justify-between gap-1 w-full">
                    ${dayNumHtml}
                    ${todayBadge}
                </div>
                <div class="flex items-center justify-between gap-1 w-full mt-1">
                    <div class="flex items-center gap-1 flex-wrap">${dots.join('')}</div>
                    ${countBadgeHtml}
                </div>
            </button>
        `);
    }

    const totalCells = firstDayOfWeek + daysInMonth;
    const rowCount = Math.ceil(totalCells / 7);
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let i = 0; i < trailing; i++) {
        cells.push('<div class="h-full min-h-[56px] rounded-xl bg-slate-50/40 dark:bg-slate-950/30 border border-transparent"></div>');
    }

    gridEl.style.gridTemplateRows = `repeat(${rowCount}, minmax(0, 1fr))`;
    gridEl.innerHTML = cells.join('');
    gridEl.classList.remove('anim-calendar-grid');
    void gridEl.offsetWidth;
    gridEl.classList.add('anim-calendar-grid');
}

/**
 * 学習履歴の月間カレンダー画面 ↔ 選択日の実行結果/エラー詳細画面を切り替えて描画する
 */
function renderStudyHistory() {
    const calendarSec = document.getElementById('historyCalendarSection');
    const container = document.getElementById('historyGroupedContainer');
    const countBadge = document.getElementById('historyCountBadge');
    const filteredLabel = document.getElementById('historyFilteredCountLabel');
    if (countBadge) {
        countBadge.innerHTML = tHtml('history.countItems', { count: studyHistoryRecords.length });
    }
    updateHistorySyncSummaryBadge();
    refreshGuestMergeBanner();

    const filtered = studyHistoryRecords.filter(rec => {
        if (selectedHistoryStatusFilter === 'all') return true;
        return classifyHistoryRecordBucket(rec) === selectedHistoryStatusFilter;
    });

    // 日付ごとにグルーピング（カレンダーのドット表示と選択日の詳細画面の両方に使用）
    const dateGroups = new Map();
    filtered.forEach(rec => {
        const dKey = getDateGroupKey(rec.timestamp);
        if (!dateGroups.has(dKey)) dateGroups.set(dKey, []);
        dateGroups.get(dKey).push(rec);
    });

    const latestFilteredDateKey = filtered.length > 0 ? getDateGroupKey(filtered[0].timestamp) : null;
    renderHistoryCalendar(dateGroups, latestFilteredDateKey);

    if (filteredLabel) {
        const activeCount = selectedHistoryDateKey
            ? (dateGroups.get(selectedHistoryDateKey)?.length || 0)
            : filtered.length;
        filteredLabel.innerHTML = tHtml('history.countDisplayed', { count: activeCount });
    }

    if (!container) return;

    // 1. 日付未選択時：絞り込みバー＋カレンダー画面のみ表示（下の案内カード等は表示しない）
    if (!selectedHistoryDateKey) {
        if (calendarSec) calendarSec.classList.remove('hidden');
        container.classList.add('hidden');
        container.innerHTML = '';
        if (window.lucide) lucide.createIcons();
        return;
    }

    // 2. 日付選択時：カレンダーを隠し、その日の実行結果・エラー詳細を別画面として表示
    if (calendarSec) calendarSec.classList.add('hidden');
    container.classList.remove('hidden');

    const todayKey = getDateGroupKey(new Date().toISOString());
    const recs = dateGroups.get(selectedHistoryDateKey) || [];
    const dateHeadingHtml = selectedHistoryDateKey === todayKey
        ? `${escapeHtml(selectedHistoryDateKey)}${tHtml('history.selectedDayTodaySuffix')}`
        : escapeHtml(selectedHistoryDateKey);

    const backBtnHtml = `
        <button type="button" onclick="clearHistoryCalendarSelection()"
            class="focus-ring h-8 px-3 rounded-lg bg-white dark:bg-[#12161f] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-900/[0.09] dark:border-white/[0.09] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            <span>${tHtml('history.selectedDayClearBtn')}</span>
        </button>
    `;

    if (recs.length === 0) {
        container.innerHTML = `
            <div class="anim-panel-reveal bg-white dark:bg-[#12161f] rounded-xl border border-slate-900/[0.08] dark:border-white/[0.08] overflow-hidden">
                <div class="px-5 py-3.5 border-b border-slate-900/[0.07] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
                    <div class="flex items-center gap-3 flex-wrap">
                        ${backBtnHtml}
                        <span class="text-sm font-semibold text-slate-900 dark:text-white font-mono tabular-nums">${dateHeadingHtml}</span>
                    </div>
                </div>
                <div class="p-12 text-center text-xs text-slate-400">
                    ${tHtml('history.selectedDayEmpty', { date: selectedHistoryDateKey })}
                </div>
            </div>
        `;
        if (window.lucide) lucide.createIcons();
        return;
    }

    const syncBadgeMap = {
        synced: { text: tHtml('history.syncSynced'), cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' },
        pending: { text: tHtml('history.syncPending'), cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
        failed: { text: tHtml('history.syncFailed'), cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-400' }
    };

    const rowsHtml = recs.map((rec, rowIdx) => {
        const bucket = classifyHistoryRecordBucket(rec);
        const statusStyle = bucket === 'passed'
            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
            : bucket === 'runtime'
                ? 'bg-rose-500/12 text-rose-700 dark:text-rose-400'
                : bucket === 'logic'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                    : 'bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-600 dark:text-slate-300';

        const sync = syncBadgeMap[rec.syncStatus] || syncBadgeMap.pending;
        const scoreLabel = typeof rec.score === 'number' ? ` ${t('history.scoreUnit', { score: rec.score })}` : '';
        const syncTitle = rec.syncError ? ` title="${escapeHtml(rec.syncError)}"` : '';
        const jumpTarget = resolveHistoryJumpTarget(rec);

        const displayTitleHtml = (jumpTarget?.type === 'task' && typeof getLocalizedTaskTitleHtml === 'function')
            ? getLocalizedTaskTitleHtml(jumpTarget.task)
            : escapeHtml(rec.title);

        let jumpBtnHtml = '';
        if (jumpTarget?.type === 'task') {
            if (!rec.isPassed) {
                jumpBtnHtml = `
                    <button type="button" onclick="jumpToHistoryRecord('${escapeHtml(rec.recordId)}')" class="px-3 py-1 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-md text-[11px] font-semibold transition-colors">
                        <span>${tHtml('history.retryTaskBtn')}</span>
                    </button>
                `;
            } else {
                jumpBtnHtml = `
                    <button type="button" onclick="jumpToHistoryRecord('${escapeHtml(rec.recordId)}')" class="px-2.5 py-1 bg-transparent hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-slate-900/[0.09] dark:border-white/[0.09] rounded-md text-[11px] font-medium transition-colors">
                        <span>${tHtml('history.openTaskBtn')}</span>
                    </button>
                `;
            }
        } else if (jumpTarget?.type === 'free') {
            const freeBtnStyle = !rec.isPassed
                ? 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 font-semibold'
                : 'bg-transparent hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-slate-900/[0.09] dark:border-white/[0.09] font-medium';
            const freeBtnText = !rec.isPassed ? tHtml('history.retryFreeBtn') : tHtml('history.openFreeBtn');
            jumpBtnHtml = `
                <button type="button" onclick="jumpToHistoryRecord('${escapeHtml(rec.recordId)}')" class="px-2.5 py-1 ${freeBtnStyle} rounded-md text-[11px] transition-colors">
                    <span>${freeBtnText}</span>
                </button>
            `;
        }

        const hasCode = Boolean((rec.codeSnippet || '').trim());
        const recDomId = `histCodeBox-${String(rec.recordId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const toggleCodeBtnHtml = hasCode
            ? `<button type="button" onclick="toggleHistoryCodePreview('${escapeHtml(rec.recordId)}', this)"
                    class="px-2.5 py-1 bg-transparent hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-slate-900/[0.09] dark:border-white/[0.09] rounded-md text-[11px] font-medium transition-colors">
                    <span class="hist-code-btn-label">${tHtml('history.showCodeBtn')}</span>
               </button>`
            : '';

        const highlightedCodeHtml = hasCode
            ? (typeof highlightPythonCode === 'function' ? highlightPythonCode(rec.codeSnippet) : escapeHtml(rec.codeSnippet))
            : `<span class="text-slate-500">${tHtml('history.codeEmptyNote')}</span>`;

        return `
            <div class="anim-list-item px-5 py-4 space-y-2.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors" style="--anim-delay:${Math.min(rowIdx * 30, 240)}ms">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-[11px] font-mono text-slate-400 tabular-nums">${escapeHtml(formatTimeOnly(rec.timestamp))}</span>
                            <span class="px-2 py-0.5 rounded text-[10px] font-semibold tabular-nums ${statusStyle}">${escapeHtml(rec.statusText)}${escapeHtml(scoreLabel)}</span>
                            <span class="text-[13px] font-semibold text-slate-900 dark:text-white truncate">${displayTitleHtml}</span>
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pl-0 sm:pl-12">${escapeHtml(rec.memo || t('history.memoDefault'))}</p>
                    </div>
                    <div class="flex items-center gap-2 shrink-0 self-end sm:self-center flex-wrap justify-end">
                        ${toggleCodeBtnHtml}
                        ${jumpBtnHtml}
                        ${rec.errorType ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900/[0.04] dark:bg-white/[0.06] text-slate-500 dark:text-slate-400">${escapeHtml(formatErrorTypeLabel(rec.errorType))}</span>` : ''}
                        <span class="px-1.5 py-0.5 rounded ${sync.cls} text-[10px] font-medium"${syncTitle}>${sync.text}</span>
                    </div>
                </div>
                ${hasCode ? `
                <div id="${recDomId}" class="hidden anim-panel-reveal ml-0 sm:ml-12 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
                    <div class="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[10px]">
                        <span class="font-mono text-slate-400 font-medium">Python Code</span>
                        <button type="button" onclick="copyHistoryRecordCode('${escapeHtml(rec.recordId)}', this)"
                            class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors">
                            ${tHtml('history.copyCodeBtn')}
                        </button>
                    </div>
                    <pre class="code-font text-xs p-3 text-slate-100 overflow-x-auto max-h-60 leading-relaxed whitespace-pre">${highlightedCodeHtml}</pre>
                </div>` : ''}
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="anim-panel-reveal bg-white dark:bg-[#12161f] rounded-xl border border-slate-900/[0.08] dark:border-white/[0.08] overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-900/[0.07] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5">
                <div class="flex items-center gap-3 flex-wrap">
                    ${backBtnHtml}
                    <span class="text-sm font-semibold text-slate-900 dark:text-white font-mono tabular-nums">${dateHeadingHtml}</span>
                </div>
                <span class="text-xs font-medium text-slate-400 tabular-nums">${tHtml('history.countItems', { count: recs.length })}</span>
            </div>
            <div class="divide-y divide-slate-100 dark:divide-slate-800/80">
                ${rowsHtml}
            </div>
        </div>
    `;
    if (window.lucide) lucide.createIcons();
}

/**
 * 履歴行のコードプレビューを展開／折りたたみする
 */
function toggleHistoryCodePreview(recordId, btnEl) {
    const domId = `histCodeBox-${String(recordId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const box = document.getElementById(domId);
    if (!box) return;
    const willOpen = box.classList.contains('hidden');
    box.classList.toggle('hidden', !willOpen);
    const labelEl = btnEl?.querySelector('.hist-code-btn-label');
    if (labelEl) {
        labelEl.innerHTML = willOpen ? tHtml('history.hideCodeBtn') : tHtml('history.showCodeBtn');
    }
}

/**
 * 履歴行に保存されたコードをクリップボードへコピーする
 */
async function copyHistoryRecordCode(recordId, btnEl) {
    const rec = studyHistoryRecords.find(r => r.recordId === recordId);
    if (!rec || !rec.codeSnippet) return;
    try {
        await navigator.clipboard.writeText(rec.codeSnippet);
        if (btnEl) {
            btnEl.innerHTML = tHtml('history.copiedCodeBtn');
            setTimeout(() => {
                btnEl.innerHTML = tHtml('history.copyCodeBtn');
            }, 1400);
        }
    } catch (e) {
        console.warn('コードコピー失敗:', e);
    }
}

/**
 * 学習履歴レコードから遷移先の課題または自由制作プロジェクトを逆引きする
 */
function resolveHistoryJumpTarget(rec) {
    if (!rec) return null;

    if (rec.mode !== 'free' && typeof tasks !== 'undefined' && Array.isArray(tasks)) {
        let task = null;
        if (rec.taskNumId !== null && rec.taskNumId !== undefined) {
            task = tasks.find(t => t.id === Number(rec.taskNumId));
        }
        if (!task && rec.taskId) {
            task = tasks.find(t => t.taskId === rec.taskId);
            if (!task) {
                const m = String(rec.taskId).match(/(\d+)$/);
                if (m) task = tasks.find(t => t.id === Number(m[1]));
            }
        }
        if (!task && rec.title) {
            task = tasks.find(t => t.title === rec.title);
        }
        if (task) return { type: 'task', task };
    }

    if (typeof projectsData !== 'undefined' && projectsData) {
        let projKey = rec.projectName || null;
        if (!projKey && rec.title && rec.title.startsWith('自由制作:')) {
            const raw = rec.title.replace(/^自由制作:\s*/, '').trim();
            projKey = raw.split(/\s|\(/)[0] || null;
        }
        if (projKey && projectsData[projKey]) {
            return {
                type: 'free',
                projectKey: projKey,
                fileName: rec.errorFile || rec.callerFile || null
            };
        }
    }

    return null;
}

/**
 * 学習履歴の行ボタンから該当の課題エディタ（または自由制作ファイル）へ直接ジャンプする
 */
async function jumpToHistoryRecord(recordId) {
    const rec = studyHistoryRecords.find(r => r.recordId === recordId);
    const target = resolveHistoryJumpTarget(rec);
    if (!target) {
        alert('該当する課題またはプロジェクトが見つかりませんでした（削除済みの可能性があります）。');
        return;
    }

    if (target.type === 'task' && typeof selectTask === 'function') {
        selectTask(target.task.id, true);
        return;
    }

    if (target.type === 'free' && typeof openProject === 'function') {
        await openProject(target.projectKey);
        if (
            target.fileName &&
            projectsData[target.projectKey]?.files?.[target.fileName] !== undefined &&
            typeof selectFile === 'function'
        ) {
            await selectFile(target.fileName);
        }
    }
}

function clearStudyHistory() {
    if (!confirm('保存されている学習履歴をすべて削除しますか？')) return;
    studyHistoryRecords = [];
    selectedHistoryDateKey = null;
    saveStudyHistory();
    sqliteClearStudyLogsOnDisk();
    renderStudyHistory();
}

// ===================================================================
// PC 内 SQLite（zemi3_local.db / programming_* テーブル）永続化連携
// ===================================================================

function buildSqliteStudyLogPayload(rec) {
    return {
        recordId: String(rec.recordId || ''),
        userId: String(rec.userId || getCurrentSyncUserId() || 'guest'),
        timestamp: String(rec.timestamp || nowIsoWithTimezone()),
        language: String(rec.language || 'python'),
        mode: String(rec.mode || 'task'),
        taskId: rec.taskId ? String(rec.taskId) : null,
        taskNumId: (rec.taskNumId !== null && rec.taskNumId !== undefined && !Number.isNaN(Number(rec.taskNumId)))
            ? Number(rec.taskNumId)
            : null,
        projectName: rec.projectName ? String(rec.projectName) : null,
        title: String(rec.title || '無題'),
        statusText: String(rec.statusText || '実行完了'),
        badgeClass: String(rec.badgeClass || ''),
        isPassed: Boolean(rec.isPassed),
        score: (typeof rec.score === 'number' && !Number.isNaN(rec.score)) ? Math.round(rec.score) : null,
        evaluationStatus: String(rec.evaluationStatus || 'completed'),
        errorType: rec.errorType ? String(rec.errorType) : null,
        callerFile: rec.callerFile ? String(rec.callerFile) : null,
        callerLine: (typeof rec.callerLine === 'number' && !Number.isNaN(rec.callerLine)) ? Math.round(rec.callerLine) : null,
        errorFile: rec.errorFile ? String(rec.errorFile) : null,
        errorLine: (typeof rec.errorLine === 'number' && !Number.isNaN(rec.errorLine)) ? Math.round(rec.errorLine) : null,
        codeHash: rec.codeHash ? String(rec.codeHash) : null,
        memo: String(rec.memo || ''),
        syncStatus: String(rec.syncStatus || 'pending'),
        syncError: rec.syncError ? String(rec.syncError) : null
    };
}

function sqlitePersistStudyLog(rec) {
    if (!rec || !rec.recordId) return;
    invokeRust('sqlite_upsert_study_log', { record: buildSqliteStudyLogPayload(rec) }).catch(e => {
        console.warn('SQLite 学習履歴保存スキップ:', e);
    });
}

function sqliteUpdateStudyLogSyncStatuses(updates) {
    if (!Array.isArray(updates) || updates.length === 0) return;
    invokeRust('sqlite_update_study_log_sync', { updates }).catch(e => {
        console.warn('SQLite 同期状態更新スキップ:', e);
    });
}

async function sqliteMergeGuestLogsOnDisk(targetUserId) {
    try {
        await invokeRust('sqlite_merge_guest_logs', { targetUserId });
    } catch (e) {
        console.warn('SQLite ゲスト統合スキップ:', e);
    }
}

function sqliteClearStudyLogsOnDisk() {
    invokeRust('sqlite_clear_study_logs', { userId: getCurrentSyncUserId() }).catch(e => {
        console.warn('SQLite 学習履歴削除スキップ:', e);
    });
}

function sqliteSaveTaskProgress(taskId, patch = {}) {
    const numId = Number(taskId);
    if (!Number.isFinite(numId)) return;
    const payload = {
        userId: getCurrentSyncUserId(),
        taskId: Math.trunc(numId),
        draftCode: Object.prototype.hasOwnProperty.call(patch, 'draftCode') ? patch.draftCode : null,
        isPassed: Object.prototype.hasOwnProperty.call(patch, 'isPassed') ? patch.isPassed : null,
        bestScore: Object.prototype.hasOwnProperty.call(patch, 'bestScore') ? patch.bestScore : null,
        passedCode: Object.prototype.hasOwnProperty.call(patch, 'passedCode') ? patch.passedCode : null,
        aiUsageCount: Object.prototype.hasOwnProperty.call(patch, 'aiUsageCount') ? patch.aiUsageCount : null
    };
    invokeRust('sqlite_save_task_progress', { patch: payload }).catch(e => {
        console.warn('SQLite 課題進捗保存スキップ:', e);
    });
}

/**
 * 課題エディタの編集中コードを 500ms デバウンスで localStorage と SQLite の双方へ自動保存する
 */
function scheduleTaskDraftSqliteSave(taskId, code) {
    const numId = Number(taskId);
    if (!Number.isFinite(numId)) return;
    if (taskDraftSqliteSaveTimer) clearTimeout(taskDraftSqliteSaveTimer);
    taskDraftSqliteSaveTimer = setTimeout(() => {
        taskDraftSqliteSaveTimer = null;
        try {
            localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
        } catch (e) {}
        sqliteSaveTaskProgress(numId, { draftCode: String(code ?? '') });
    }, 500);
}

function sqliteSaveDictFavorites(dictIds) {
    const list = Array.isArray(dictIds) ? dictIds.map(String) : [];
    invokeRust('sqlite_save_dict_favorites', {
        userId: getCurrentSyncUserId(),
        dictIds: list
    }).catch(e => {
        console.warn('SQLite 辞書お気に入り保存スキップ:', e);
    });
}

function sqliteSaveSetting(settingKey, value) {
    if (!settingKey) return;
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    invokeRust('sqlite_save_setting', {
        userId: getCurrentSyncUserId(),
        settingKey: String(settingKey),
        settingValue: serialized
    }).catch(e => {
        console.warn(`SQLite 設定保存スキップ (${settingKey}):`, e);
    });
}

const SQLITE_MIRRORED_SETTING_KEYS = [
    'codelab_audience_mode',
    'codelab_ruby_enabled',
    'codelab_kid_mode',
    'codelab_audience_mode',
    'codelab_ruby_enabled',
    'codelab_sound_enabled',
    'codelab_dict_layout',
    'codelab_theme',
    'codelab_editor_pref',
    'codelab_shortcuts',
    'codelab_ai_pref',
    'codelab_layout',
    'codelab_custom_layouts',
    'codelab_panel_sizes',
    'codelab_last_task',
    'codelab_tour_done'
];

/**
 * 起動時に SQLite（zemi3_local.db）から CodeLab の学習記録・進捗・辞書お気に入り・設定を読み込む
 * SQLite が空で localStorage に既存データがある場合は自動で初回マイグレーションを実行する
 */
async function initProgrammingSqliteStorage() {
    const uid = getCurrentSyncUserId();
    try {
        const snap = await invokeRust('sqlite_load_snapshot', { userId: uid });
        if (!snap || !snap.ready) return;

        isProgrammingSqliteReady = true;
        programmingSqliteDbPath = snap.dbPath || '';

        // 1. 学習履歴の復元または初回移行
        const sqlLogs = Array.isArray(snap.studyLogs) ? snap.studyLogs : [];
        if (sqlLogs.length > 0) {
            studyHistoryRecords = sqlLogs.map(r => ({
                recordId: r.recordId,
                userId: r.userId,
                timestamp: r.timestamp,
                language: r.language || 'python',
                mode: r.mode || 'task',
                taskId: r.taskId || null,
                taskNumId: r.taskNumId ?? null,
                projectName: r.projectName || null,
                title: r.title || '無題',
                statusText: r.statusText || '実行完了',
                badgeClass: r.badgeClass || 'bg-slate-100 text-slate-700',
                isPassed: Boolean(r.isPassed),
                score: typeof r.score === 'number' ? r.score : null,
                evaluationStatus: r.evaluationStatus || 'completed',
                errorType: r.errorType || null,
                callerFile: r.callerFile || null,
                callerLine: r.callerLine ?? null,
                errorFile: r.errorFile || null,
                errorLine: r.errorLine ?? null,
                codeHash: r.codeHash || null,
                memo: r.memo || '',
                syncStatus: r.syncStatus || 'pending',
                syncError: r.syncError || null
            }));
            saveStudyHistory();
        } else if (studyHistoryRecords.length > 0) {
            await invokeRust('sqlite_upsert_study_logs_batch', {
                records: studyHistoryRecords.map(buildSqliteStudyLogPayload)
            }).catch(() => {});
        }

        // 2. 課題進捗（編集中コード・合格・最高点・合格コード・AI利用回数）の復元または初回移行
        const sqlProgress = Array.isArray(snap.taskProgress) ? snap.taskProgress : [];
        if (sqlProgress.length > 0) {
            const passedIds = [];
            const passedScores = {};
            const passedCodes = {};
            const aiUsageMap = {};
            sqlProgress.forEach(row => {
                const tid = Number(row.taskId);
                if (!Number.isFinite(tid)) return;
                const key = String(tid);
                if (typeof row.draftCode === 'string' && row.draftCode.length > 0) {
                    userTaskCodes[tid] = row.draftCode;
                }
                if (row.isPassed) {
                    passedIds.push(tid);
                }
                if (typeof row.bestScore === 'number') {
                    passedScores[key] = row.bestScore;
                }
                if (typeof row.passedCode === 'string') {
                    passedCodes[key] = row.passedCode;
                }
                if (typeof row.aiUsageCount === 'number' && row.aiUsageCount > 0) {
                    aiUsageMap[key] = row.aiUsageCount;
                }
            });
            try {
                localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
                localStorage.setItem(PASSED_TASKS_STORAGE_KEY, JSON.stringify(passedIds));
                localStorage.setItem(PASSED_TASK_SCORES_STORAGE_KEY, JSON.stringify(passedScores));
                localStorage.setItem(PASSED_TASK_CODES_STORAGE_KEY, JSON.stringify(passedCodes));
                localStorage.setItem(TASK_AI_USAGE_STORAGE_KEY, JSON.stringify(aiUsageMap));
            } catch (e) {}
        } else {
            // 既存 localStorage の課題進捗を初回移行
            const passedIds = new Set(getPassedTaskIds().map(Number));
            const scores = getPassedTaskScores();
            const passedCodes = getPassedTaskCodes();
            const aiUsageMap = getTaskAiUsageMap();
            const allTaskIds = new Set([
                ...Object.keys(userTaskCodes).map(Number),
                ...passedIds,
                ...Object.keys(scores).map(Number),
                ...Object.keys(passedCodes).map(Number),
                ...Object.keys(aiUsageMap).map(Number)
            ].filter(Number.isFinite));

            for (const tid of allTaskIds) {
                const key = String(tid);
                sqliteSaveTaskProgress(tid, {
                    draftCode: typeof userTaskCodes[tid] === 'string' ? userTaskCodes[tid] : '',
                    isPassed: passedIds.has(tid),
                    bestScore: typeof scores[key] === 'number' ? scores[key] : null,
                    passedCode: Object.prototype.hasOwnProperty.call(passedCodes, key) ? passedCodes[key] : null,
                    aiUsageCount: Number(aiUsageMap[key]) || 0
                });
            }
        }

        // 3. 辞書お気に入りの復元または初回移行
        const sqlFavs = Array.isArray(snap.dictFavorites) ? snap.dictFavorites : [];
        if (typeof dictionaryData !== 'undefined' && Array.isArray(dictionaryData)) {
            if (sqlFavs.length > 0) {
                dictionaryData.forEach(item => {
                    item.isFavorite = sqlFavs.includes(item.id);
                });
                try {
                    localStorage.setItem(DICT_FAVORITES_STORAGE_KEY, JSON.stringify(sqlFavs));
                } catch (e) {}
            } else {
                const localFavs = dictionaryData.filter(d => d.isFavorite).map(d => d.id);
                if (localFavs.length > 0) {
                    sqliteSaveDictFavorites(localFavs);
                }
            }
        }

        // 4. ユーザー設定の復元または初回移行
        const sqlSettings = (snap.settings && typeof snap.settings === 'object') ? snap.settings : {};
        const hasSqlSettings = Object.keys(sqlSettings).length > 0;
        if (hasSqlSettings) {
            let needReloadPref = false;
            SQLITE_MIRRORED_SETTING_KEYS.forEach(key => {
                if (Object.prototype.hasOwnProperty.call(sqlSettings, key)) {
                    const prev = localStorage.getItem(key);
                    if (prev !== sqlSettings[key]) {
                        try {
                            localStorage.setItem(key, sqlSettings[key]);
                        } catch (e) {}
                        needReloadPref = true;
                    }
                }
            });
            if (needReloadPref && typeof loadSavedPreferences === 'function') {
                loadSavedPreferences();
                if (typeof renderDynamicLayout === 'function') renderDynamicLayout();
            }
        } else {
            SQLITE_MIRRORED_SETTING_KEYS.forEach(key => {
                const raw = localStorage.getItem(key);
                if (raw !== null) {
                    sqliteSaveSetting(key, raw);
                }
            });
        }

        // 画面表示を SQLite の最新内容へ反映
        backfillPassedTaskScoresFromHistory();
        renderStudyHistory();
        if (typeof renderTasks === 'function') renderTasks();
        if (typeof renderDictCards === 'function') renderDictCards();
        if (typeof renderSideDictCards === 'function') renderSideDictCards();
        if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
        if (typeof loadChatHistoryFromSqlite === 'function') loadChatHistoryFromSqlite();
    } catch (e) {
        console.warn('SQLite 初期化スキップ（localStorage フォールバックで動作）:', e);
    }
}

/**
 * 後方互換ラッパー（既存呼び出しを維持）
 */
function appendHistoryRow(taskTitle, statusText, badgeClass, memoText, extra = {}) {
    recordStudyLog({
        title: taskTitle,
        statusText,
        badgeClass,
        memo: memoText,
        ...extra
    });
}
