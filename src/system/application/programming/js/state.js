// ===================================================================
// 共有状態変数 & ゼミ共通基盤 / Tauri v2 通信・共通ユーティリティ・履歴永続化
// ===================================================================

let isKidMode = true;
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
let selectedCategory = 'all';
let selectedDifficulty = 'all';

// AI 段階的ヒント管理（1: 着眼点/エラー翻訳 -> 2: 原因・考え方 -> 3: 具体的な修正コード）
let currentAiHintLevel = 1;
let aiHintFetchedForCurrentRun = false;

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
const DICT_FAVORITES_STORAGE_KEY = 'codelab_dict_favorites';
let studyHistoryRecords = [];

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
    errorLine: null
};

let editorPreferences = {
    showLineNumbers: true,
    fontSize: 'medium'
};

let layoutConfig = {
    taskPos: 'right',
    aiPos: 'right',
    dictPos: 'right'
};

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
 * 合格済み課題IDをローカルに記録する
 */
function recordPassedTaskId(taskId) {
    try {
        const raw = localStorage.getItem(PASSED_TASKS_STORAGE_KEY);
        const list = Array.isArray(JSON.parse(raw || '[]')) ? JSON.parse(raw || '[]') : [];
        if (!list.includes(taskId)) {
            list.push(taskId);
            localStorage.setItem(PASSED_TASKS_STORAGE_KEY, JSON.stringify(list));
        }
    } catch (e) {}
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
 * 正規スキーマ準拠で学習記録を追加・永続化し、履歴ビューへ反映する
 */
function recordStudyLog(entry) {
    const record = {
        recordId: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: window.app?.user?.userId || 'guest',
        timestamp: entry.timestamp || nowIsoWithTimezone(),
        language: 'python',
        mode: entry.mode || activeMode,
        taskId: entry.taskId || null,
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
        memo: entry.memo || '',
        syncStatus: entry.syncStatus || 'pending'
    };

    studyHistoryRecords.unshift(record);
    saveStudyHistory();
    renderStudyHistory();
    return record;
}

/**
 * 学習履歴テーブルを描画する
 */
function renderStudyHistory() {
    const tbody = document.getElementById('historyTableBody') || document.querySelector('#view-history-container tbody');
    const countBadge = document.getElementById('historyCountBadge');
    if (countBadge) {
        countBadge.innerText = `${studyHistoryRecords.length} 件`;
    }
    if (!tbody) return;

    if (studyHistoryRecords.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="py-8 text-center text-slate-400">まだ学習履歴がありません。課題や自由制作を実行するとここに自動記録されます。</td>
            </tr>
        `;
        return;
    }

    const syncBadgeMap = {
        synced: { text: '同期済み', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
        pending: { text: 'ローカル保存', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
        failed: { text: '同期失敗', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' }
    };

    tbody.innerHTML = studyHistoryRecords.map(rec => {
        const sync = syncBadgeMap[rec.syncStatus] || syncBadgeMap.pending;
        const scoreLabel = typeof rec.score === 'number' ? ` (${rec.score}点)` : '';
        const errTag = rec.errorType
            ? `<span class="ml-1 text-[10px] font-mono text-slate-400">[${escapeHtml(formatErrorTypeLabel(rec.errorType))}]</span>`
            : '';

        return `
            <tr>
                <td class="py-2.5 pr-3 font-mono whitespace-nowrap">${escapeHtml(formatDisplayTimestamp(rec.timestamp))}</td>
                <td class="py-2.5 pr-3 font-bold">${escapeHtml(rec.title)}</td>
                <td class="py-2.5 pr-3 whitespace-nowrap">
                    <span class="px-2 py-0.5 rounded-md ${escapeHtml(rec.badgeClass)} text-[10px] font-bold">${escapeHtml(rec.statusText)}${escapeHtml(scoreLabel)}</span>
                </td>
                <td class="py-2.5 pr-3 whitespace-nowrap">
                    <span class="px-1.5 py-0.5 rounded ${sync.cls} text-[10px] font-bold">${sync.text}</span>
                </td>
                <td class="py-2.5">${escapeHtml(rec.memo)}${errTag}</td>
            </tr>
        `;
    }).join('');
}

function clearStudyHistory() {
    if (!confirm('保存されている学習履歴をすべて削除しますか？')) return;
    studyHistoryRecords = [];
    saveStudyHistory();
    renderStudyHistory();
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
