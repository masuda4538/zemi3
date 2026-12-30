function getLocalDateStr(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getDaysAgoDateStr(daysAgo) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - daysAgo);
    return getLocalDateStr(d);
}

function getDaysFromNowDateStr(daysFromNow) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + daysFromNow);
    return getLocalDateStr(d);
}

function buildDefaultHistoryLogs() {
    const sampleOffsets = [8, 14, 10, 15, 19, 22, 12];
    const logs = [];
    for (let i = 6; i >= 0; i--) {
        const idx = 6 - i;
        logs.push({
            date: getDaysAgoDateStr(i),
            count: sampleOffsets[idx]
        });
    }
    return logs;
}

const INITIAL_STATE = {
    streak: 4,
    lastStudiedDate: getDaysAgoDateStr(0),
    todayCount: 12,
    totalAnswered: 100,
    totalCorrect: 84,
    decks: [
        { id: "deck-1", name: "英単語 Basic", desc: "日常英会話と基本単語", createdAt: "2026-10-20" },
        { id: "deck-2", name: "基本情報技術者試験", desc: "テクノロジ系・ストラテジ系用語", createdAt: "2026-10-22" },
        { id: "deck-3", name: "計算ドリル", desc: "暗算と公式適用トレーニング", createdAt: "2026-10-23" },
        { id: "deck-4", name: "基礎力チェックテスト", desc: "一気に解いて最後にまとめて採点するテスト", createdAt: "2026-10-24", type: "test", testHistory: [] }
    ],
    questions: [
        { id: "q-101", deckId: "deck-1", format: "CARD", front: "Meticulous", back: "細部まで行き届いた、極めて細心な", explanation: "Synonym: careful, precise", stage: 2, due: "2026-10-24", notes: ["過去ミス: 細いと聞き間違えがち"] },
        { id: "q-102", deckId: "deck-1", format: "CARD", front: "Reluctant", back: "乗り気でない、気が進まない (to do)", explanation: "be reluctant to do ~", stage: 0, due: "2026-10-23", notes: [] },
        { id: "q-201", deckId: "deck-2", format: "QUIZ_SINGLE", prompt: "リレーショナルデータベースにおける「主キー(Primary Key)」の特性として適切なものはどれか？", options: ["非空かつ一意である", "重複を許容する", "ヌル(NULL)値を保持できる", "暗号化が必須である"], correctIndex: 0, explanation: "主キーはNOT NULLおよびUNIQUE制約を持ちます。", stage: 1, due: "2026-10-23", notes: [] },
        { id: "q-301", deckId: "deck-3", format: "QUIZ_TEXT", prompt: "12 × 15 の計算結果を入力してください。", textCorrect: "180", explanation: "12×10 + 12×5 = 120 + 60 = 180", stage: 0, due: "2026-10-23", notes: [] },
        { id: "q-401", deckId: "deck-4", format: "QUIZ_SINGLE", prompt: "日本の首都はどこか？", options: ["大阪", "東京", "京都", "名古屋"], correctIndex: 1, explanation: "日本の首都は東京です。", stage: 0, due: "2026-10-24", notes: [] },
        { id: "q-402", deckId: "deck-4", format: "QUIZ_SINGLE", prompt: "2進数の「1010」を10進数で表すとどれか？", options: ["8", "9", "10", "12"], correctIndex: 2, explanation: "8 + 2 = 10 です。", stage: 0, due: "2026-10-24", notes: [] },
        { id: "q-403", deckId: "deck-4", format: "QUIZ_TEXT", prompt: "7 × 8 の計算結果を入力してください。", textCorrect: "56", explanation: "7×8 = 56 です。", stage: 0, due: "2026-10-24", notes: [] },
        { id: "q-404", deckId: "deck-4", format: "QUIZ_TEXT", prompt: "「Hello」を日本語で言うと？（ひらがな3文字）", textCorrect: "こんにちは", explanation: "「こんにちは」です。", stage: 0, due: "2026-10-24", notes: [] }
    ],
    historyLogs: buildDefaultHistoryLogs(),
    studyDetailLogs: {},
    badges: [
        { id: "b1", title: "初陣の証", desc: "初めて問題セッションを完了する", icon: "shield-check", unlocked: true },
        { id: "b2", title: "継続は力なり", desc: "3日連続学習を達成", icon: "flame", unlocked: true },
        { id: "b3", title: "暗記マスター", desc: "累計50問に正解する", icon: "award", unlocked: false }
    ]
};

function buildDefaultStudyDetailLogs() {
    const sampleDistribution = [
        [
            { questionId: "q-101", deckId: "deck-1", count: 4, correctCount: 3 },
            { questionId: "q-102", deckId: "deck-1", count: 4, correctCount: 3 }
        ],
        [
            { questionId: "q-101", deckId: "deck-1", count: 5, correctCount: 4 },
            { questionId: "q-201", deckId: "deck-2", count: 5, correctCount: 4 },
            { questionId: "q-301", deckId: "deck-3", count: 4, correctCount: 4 }
        ],
        [
            { questionId: "q-102", deckId: "deck-1", count: 5, correctCount: 4 },
            { questionId: "q-201", deckId: "deck-2", count: 5, correctCount: 5 }
        ],
        [
            { questionId: "q-101", deckId: "deck-1", count: 6, correctCount: 5 },
            { questionId: "q-201", deckId: "deck-2", count: 5, correctCount: 4 },
            { questionId: "q-301", deckId: "deck-3", count: 4, correctCount: 3 }
        ],
        [
            { questionId: "q-101", deckId: "deck-1", count: 7, correctCount: 6 },
            { questionId: "q-102", deckId: "deck-1", count: 6, correctCount: 5 },
            { questionId: "q-201", deckId: "deck-2", count: 6, correctCount: 5 }
        ],
        [
            { questionId: "q-101", deckId: "deck-1", count: 6, correctCount: 6 },
            { questionId: "q-102", deckId: "deck-1", count: 5, correctCount: 4 },
            { questionId: "q-201", deckId: "deck-2", count: 6, correctCount: 5 },
            { questionId: "q-301", deckId: "deck-3", count: 5, correctCount: 5 }
        ],
        [
            { questionId: "q-101", deckId: "deck-1", count: 4, correctCount: 4 },
            { questionId: "q-201", deckId: "deck-2", count: 4, correctCount: 3 },
            { questionId: "q-301", deckId: "deck-3", count: 4, correctCount: 4 }
        ]
    ];
    const details = {};
    for (let i = 6; i >= 0; i--) {
        const idx = 6 - i;
        const dateKey = getDaysAgoDateStr(i);
        details[dateKey] = sampleDistribution[idx].map(entry => {
            const q = INITIAL_STATE.questions.find(item => item.id === entry.questionId);
            const d = INITIAL_STATE.decks.find(item => item.id === entry.deckId);
            return {
                questionId: entry.questionId,
                deckId: entry.deckId,
                deckName: d ? d.name : '不明なデッキ',
                title: q ? (q.format === 'CARD' ? q.front : q.prompt) : '不明な問題',
                format: q ? q.format : 'CARD',
                count: entry.count,
                correctCount: entry.correctCount
            };
        });
    }
    return details;
}

function cloneInitialState() {
    const cloned = JSON.parse(JSON.stringify(INITIAL_STATE));
    cloned.historyLogs = buildDefaultHistoryLogs();
    cloned.studyDetailLogs = buildDefaultStudyDetailLogs();
    cloned.lastStudiedDate = getDaysAgoDateStr(0);
    return cloned;
}

const PREFS_STORAGE_KEY = 'app_quiz_prefs_v05';

let state = {};
let currentSessionCards = [];
let sessionIndex = 0;
let cardFlipped = false;
let sessionTimerInterval = null;
let sessionSeconds = 0;
let currentNoteMode = 'text';
let modalQuestionMode = 'CARD';
let editingQuestionId = null;
let modalTargetDeckId = null;
let editingDeckId = null;
let selectedDeckIdForManage = null;
let manageDeckScreen = 'list'; // 'list' or 'detail'
let currentSessionOptions = [];
let currentSessionCorrectOptionIdx = 0;
let audioSoundEnabled = true;
// 復習間隔の設定: ステージ0〜4で正解したときの次回までの日数 / ステージ5以降は直前の間隔×倍率
const SRS_DEFAULT_INTERVALS = [0, 1, 3, 7, 14];
const SRS_DEFAULT_GROWTH = 2;
const SRS_MAX_DAYS = 3650;
let srsMode = 'default'; // 'default' | 'custom'
let srsIntervals = [...SRS_DEFAULT_INTERVALS];
let srsGrowthFactor = SRS_DEFAULT_GROWTH;
let dueOnlyStudyEnabled = true; // 復習待ちのみ学習（ON: 復習期日の問題だけ / OFF: 全問題）
let dopagakiSwitchEnabled = false; // Initial OFF: simple correct feedback; ON: rotating effects.
let pachinkoSwitchEnabled = false; // パチンコ演出は起動時OFF
let dopagakiSpeed = 1.0; // 0.5x - 4.0x
const DOPAGAKI_EFFECT_CATALOG = [
    { id: 'liquid', code: '#01', name: '液体金属暴走型', desc: 'Liquid Metal Rampage / メタボールと衝撃波', duration: 7400 },
    { id: 'glitch', code: '#02', name: 'デジタル感染・グリッチ型', desc: 'Digital Infection Glitch / RGB分離＆画面再構築', duration: 2650 },
    { id: 'blackhole', code: '#03', name: 'ブラックホール崩壊型', desc: 'BlackHoleEffect / 重力吸引と特異点フラッシュ', duration: 2800 },
    { id: 'dopa', code: '#04', name: 'プリズム系ドパガキ演出', desc: 'DopaEffect / プリズム光条＆パーティクルバースト', duration: 2400 },
    { id: 'transcendent', code: '#05', name: '神聖・超越覚醒型', desc: 'TranscendentAwakeningEffect / 長尺の覚醒と光の奔流', duration: 15200 },
    { id: 'chronoBreak', code: '#06', name: 'クロノブレイク', desc: 'ChronoBreak / 時間凍結・巻き戻し・破片バースト', duration: 4700 },
    { id: 'dimensionRift', code: '#07', name: '次元侵食ポータル', desc: 'DimensionRift / 空間の亀裂と3D異次元トンネル', duration: 8800 },
    { id: 'glassShatter', code: '#08', name: 'ガラス破砕アイキャッチ', desc: 'GlassShatterEffect / ガラス破砕＆ロゴ表示（効果音付き）', duration: 5000 }
];
let dopagakiEnabledEffects = DOPAGAKI_EFFECT_CATALOG.reduce((acc, item) => {
    acc[item.id] = true;
    return acc;
}, {});
// 演出ごとの個別倍速 (null = 共通倍速を使用)
let dopagakiEffectSpeeds = DOPAGAKI_EFFECT_CATALOG.reduce((acc, item) => {
    acc[item.id] = null;
    return acc;
}, {});
function getEffectSpeed(effectId) {
    const own = dopagakiEffectSpeeds[effectId];
    const base = (own !== null && own !== undefined && Number.isFinite(Number(own))) ? Number(own) : Number(dopagakiSpeed);
    return Math.min(Math.max(base || 1, 0.5), 4);
}
let rotatingEffectFallbackTimer = null;
let audioCtx = null;
let isAnsweringLocked = false;
let hasAnsweredCurrentQuestion = false;
let hasCorrectlyAnsweredCurrentQuestion = false;
let weeklyOffset = 0; // 0: 最新7日間, 1: 1週間前, 2: 2週間前...
let calendarMonthOffset = 0; // 0: 今月, 1: 先月, 2: 先々月...

// ---- デッキの種類（学習 / テスト） ----
const DECK_TYPE_META = {
    study: { label: '学習デッキ', short: '学習', icon: '📚', badgeClass: 'bg-blue-500/10 text-blue-500 border-blue-500/30', desc: 'カード形式・問題形式に対応。1問ずつ答え合わせしながら復習（SRS）で記憶を定着させます。' },
    test:  { label: 'テストデッキ', short: 'テスト', icon: '📝', badgeClass: 'bg-amber-500/10 text-amber-500 border-amber-500/40', desc: '択一選択・文字入力の問題のみ。最後に一括採点して、正答率（％）を表示します。' }
};
let dashboardMode = 'study';        // ダッシュボードの表示モード: 'study' | 'test'
let manageDeckTypeFilter = 'ALL';   // デッキ管理の絞り込み: 'ALL' | 'study' | 'test'
let deckModalType = 'study';
function getDeckType(deck) { return deck && deck.type === 'test' ? 'test' : 'study'; }
function getDeckOf(question) { return (state.decks || []).find(d => d.id === question.deckId); }
function shuffleArray(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function loadPreferences() {
    try {
        const raw = localStorage.getItem(PREFS_STORAGE_KEY);
        if (!raw) return;
        const prefs = JSON.parse(raw);
        if (typeof prefs.audioSoundEnabled === 'boolean') audioSoundEnabled = prefs.audioSoundEnabled;
        if (typeof prefs.dueOnlyStudyEnabled === 'boolean') dueOnlyStudyEnabled = prefs.dueOnlyStudyEnabled;
        if (prefs.dashboardMode === 'study' || prefs.dashboardMode === 'test') dashboardMode = prefs.dashboardMode;
        if (Array.isArray(prefs.srsIntervals) && prefs.srsIntervals.length === SRS_DEFAULT_INTERVALS.length) {
            srsIntervals = prefs.srsIntervals.map((v, i) => {
                const n = Math.round(Number(v));
                return Number.isFinite(n) ? Math.min(Math.max(n, 0), SRS_MAX_DAYS) : SRS_DEFAULT_INTERVALS[i];
            });
        }
        if (typeof prefs.srsGrowthFactor === 'number' && Number.isFinite(prefs.srsGrowthFactor)) {
            srsGrowthFactor = Math.min(Math.max(prefs.srsGrowthFactor, 1), 10);
        }
        if (prefs.srsMode === 'default' || prefs.srsMode === 'custom') {
            srsMode = prefs.srsMode;
        } else {
            const isDefault = srsIntervals.every((v, i) => v === SRS_DEFAULT_INTERVALS[i]) && srsGrowthFactor === SRS_DEFAULT_GROWTH;
            srsMode = isDefault ? 'default' : 'custom';
        }
        // ドパガキ演出は起動時に必ずOFF（保存されたON状態は復元しない）
        if (typeof prefs.dopagakiSpeed === 'number') dopagakiSpeed = prefs.dopagakiSpeed;
        if (prefs.dopagakiEnabledEffects && typeof prefs.dopagakiEnabledEffects === 'object') {
            DOPAGAKI_EFFECT_CATALOG.forEach(item => {
                if (typeof prefs.dopagakiEnabledEffects[item.id] === 'boolean') {
                    dopagakiEnabledEffects[item.id] = prefs.dopagakiEnabledEffects[item.id];
                }
            });
        }
        if (prefs.pachinkoEnabledEffects && typeof prefs.pachinkoEnabledEffects === 'object') {
            PACHINKO_EFFECT_CATALOG.forEach(item => {
                if (typeof prefs.pachinkoEnabledEffects[item.id] === 'boolean') {
                    pachinkoEnabledEffects[item.id] = prefs.pachinkoEnabledEffects[item.id];
                }
            });
        }
        if (prefs.dopagakiEffectSpeeds && typeof prefs.dopagakiEffectSpeeds === 'object') {
            DOPAGAKI_EFFECT_CATALOG.forEach(item => {
                const v = prefs.dopagakiEffectSpeeds[item.id];
                if (typeof v === 'number' && Number.isFinite(v)) dopagakiEffectSpeeds[item.id] = Math.min(Math.max(v, 0.5), 4);
            });
        }
    } catch (e) {}
}

function savePreferences() {
    try {
        const prefsJson = JSON.stringify({
            audioSoundEnabled,
            dopagakiSwitchEnabled,
            dopagakiSpeed,
            dopagakiEnabledEffects,
            dopagakiEffectSpeeds,
            pachinkoEnabledEffects,
            dueOnlyStudyEnabled,
            dashboardMode,
            srsMode,
            srsIntervals,
            srsGrowthFactor
        });
        if (window.QuizSync) QuizSync.savePrefs(prefsJson);   // localStorage(バックアップ) + SQLite
        else localStorage.setItem(PREFS_STORAGE_KEY, prefsJson);
    } catch (e) {}
}

function isCardDue(card) {
    if (!card || !card.due) return true;
    return card.due <= getLocalDateStr();
}

function calcSrsIntervalDays(currentStage, intervals, growthFactor) {
    const stage = Math.max(0, Math.floor(Number(currentStage) || 0));
    const table = intervals;
    if (stage < table.length) return table[stage];
    const base = table[table.length - 1];
    const days = Math.round(base * Math.pow(growthFactor, stage - table.length + 1));
    return Math.min(days, SRS_MAX_DAYS);
}

function getActiveSrsConfig() {
    if (srsMode === 'custom') {
        return { intervals: srsIntervals, growth: srsGrowthFactor };
    }
    return { intervals: SRS_DEFAULT_INTERVALS, growth: SRS_DEFAULT_GROWTH };
}

function getNextSrsIntervalDays(currentStage) {
    const cfg = getActiveSrsConfig();
    return calcSrsIntervalDays(currentStage, cfg.intervals, cfg.growth);
}

function formatSrsDays(days) {
    return days <= 0 ? '当日中' : `${days}日後`;
}

function renderSrsPreviewChips(container, intervals, growthFactor) {
    if (!container) return;
    const chips = [];
    for (let st = 0; st <= 7; st++) {
        const days = calcSrsIntervalDays(st, intervals, growthFactor);
        const label = days <= 0 ? '当日中' : `${days}日後`;
        chips.push(
            `<span class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyber-surface border border-cyber-border text-[11px] font-mono">` +
            `<span class="text-slate-400">${st + 1}回目</span>` +
            `<span class="text-cyber-cyan font-bold">${label}</span>` +
            `</span>`
        );
    }
    container.innerHTML = chips.join('<span class="text-slate-500 text-xs">→</span>');
}

function renderSrsSettingsUI() {
    const isCustom = srsMode === 'custom';
    const badge = document.getElementById('srs-mode-badge');
    if (badge) {
        badge.textContent = isCustom ? 'カスタム' : '初期値';
        badge.className = isCustom
            ? 'px-2 py-0.5 rounded-full bg-cyber-bg border border-cyber-cyan/40 text-cyber-cyan text-[10px] font-mono font-bold'
            : 'px-2 py-0.5 rounded-full bg-cyber-bg border border-cyber-border text-slate-300 text-[10px] font-mono font-bold';
    }
    const defaultBtn = document.getElementById('srs-mode-default-btn');
    const customBtn = document.getElementById('srs-mode-custom-btn');
    const activeCls = 'px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-all bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/40';
    const inactiveCls = 'px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-all text-slate-400 hover:text-white border border-transparent';
    if (defaultBtn) {
        defaultBtn.className = isCustom ? inactiveCls : activeCls;
        defaultBtn.setAttribute('aria-pressed', String(!isCustom));
    }
    if (customBtn) {
        customBtn.className = isCustom ? activeCls : inactiveCls;
        customBtn.setAttribute('aria-pressed', String(isCustom));
    }
    const editBtn = document.getElementById('srs-custom-edit-btn');
    if (editBtn) {
        editBtn.classList.toggle('hidden', !isCustom);
        editBtn.classList.toggle('inline-flex', isCustom);
    }

}

function setSrsMode(mode) {
    srsMode = (mode === 'custom') ? 'custom' : 'default';
    savePreferences();
    renderSrsSettingsUI();
    if (srsMode === 'custom') {
        openSrsCustomModal();
    }
}

function readSrsModalInputs() {
    const intervals = SRS_DEFAULT_INTERVALS.map((defVal, i) => {
        const input = document.getElementById(`srs-interval-${i}`);
        if (!input || input.value === '') return srsIntervals[i];
        const n = Math.round(Number(input.value));
        return Number.isFinite(n) ? Math.min(Math.max(n, 0), SRS_MAX_DAYS) : srsIntervals[i];
    });
    const growthInput = document.getElementById('srs-growth');
    let growth = srsGrowthFactor;
    if (growthInput && growthInput.value !== '') {
        const g = Number(growthInput.value);
        if (Number.isFinite(g)) growth = Math.min(Math.max(g, 1), 10);
    }
    return { intervals, growth };
}

const SRS_PRESETS = {
    standard: { intervals: [0, 1, 3, 7, 14], growth: 2 },
    cram: { intervals: [0, 1, 2, 4, 7], growth: 1.5 },
    relaxed: { intervals: [1, 3, 7, 14, 30], growth: 2 }
};

function syncSrsModalHighlights(intervals, growth) {
    document.querySelectorAll('.srs-preset-btn').forEach(btn => {
        const key = btn.getAttribute('data-srs-preset');
        const preset = SRS_PRESETS[key];
        const matched = preset
            && preset.intervals.every((v, i) => v === intervals[i])
            && preset.growth === growth;
        btn.classList.toggle('border-cyber-cyan', matched);
        btn.classList.toggle('bg-cyber-cyan/15', matched);
        btn.classList.toggle('border-cyber-border', !matched);
        btn.classList.toggle('bg-cyber-bg', !matched);
    });
    document.querySelectorAll('.srs-growth-chip').forEach(btn => {
        const val = Number(btn.getAttribute('data-growth'));
        const matched = val === growth;
        btn.classList.toggle('border-cyber-cyan', matched);
        btn.classList.toggle('bg-cyber-cyan/20', matched);
        btn.classList.toggle('text-cyber-cyan', matched);
        btn.classList.toggle('font-bold', matched);
        btn.classList.toggle('border-cyber-border', !matched);
        btn.classList.toggle('bg-cyber-bg', !matched);
        btn.classList.toggle('text-slate-300', !matched);
    });
}

function updateSrsModalPreview() {
    const { intervals, growth } = readSrsModalInputs();
    const preview = document.getElementById('srs-modal-preview');
    renderSrsPreviewChips(preview, intervals, growth);
    syncSrsModalHighlights(intervals, growth);
}

function applySrsPreset(presetKey) {
    const preset = SRS_PRESETS[presetKey];
    if (!preset) return;
    preset.intervals.forEach((days, i) => {
        const input = document.getElementById(`srs-interval-${i}`);
        if (input) input.value = String(days);
    });
    const growthInput = document.getElementById('srs-growth');
    if (growthInput) growthInput.value = String(preset.growth);
    updateSrsModalPreview();
}

function stepSrsInterval(index, delta) {
    const input = document.getElementById(`srs-interval-${index}`);
    if (!input) return;
    const current = Math.round(Number(input.value));
    const base = Number.isFinite(current) ? current : srsIntervals[index];
    const next = Math.min(Math.max(base + delta, 0), SRS_MAX_DAYS);
    input.value = String(next);
    updateSrsModalPreview();
}

function setSrsModalGrowth(val) {
    const growthInput = document.getElementById('srs-growth');
    if (!growthInput) return;
    growthInput.value = String(val);
    updateSrsModalPreview();
}

function openSrsCustomModal() {
    srsIntervals.forEach((days, i) => {
        const input = document.getElementById(`srs-interval-${i}`);
        if (input) input.value = String(days);
    });
    const growth = document.getElementById('srs-growth');
    if (growth) growth.value = String(srsGrowthFactor);
    updateSrsModalPreview();
    openModal('modal-srs-custom');
    if (window.lucide) lucide.createIcons();
}

function saveSrsCustomModal() {
    const { intervals, growth } = readSrsModalInputs();
    srsIntervals = intervals;
    srsGrowthFactor = growth;
    srsMode = 'custom';
    savePreferences();
    renderSrsSettingsUI();
    closeModal('modal-srs-custom');
}

function updateCardSrs(card, isCorrect) {
    if (!card) return;
    if (isCorrect) {
        const currentStage = Number(card.stage) || 0;
        const days = getNextSrsIntervalDays(currentStage);
        card.stage = currentStage + 1;
        card.due = getDaysFromNowDateStr(days);
    } else {
        card.stage = 0;
        card.due = getLocalDateStr();
    }
}

function updateStreakOnAnswer() {
    const todayStr = getLocalDateStr();
    const yesterdayStr = getDaysAgoDateStr(1);
    if (state.lastStudiedDate === todayStr) {
        if (!state.streak || state.streak < 1) state.streak = 1;
    } else if (state.lastStudiedDate === yesterdayStr) {
        state.streak = (Number(state.streak) || 0) + 1;
    } else {
        state.streak = 1;
    }
    state.lastStudiedDate = todayStr;
}

function recordDailyAnswers(addCount) {
    if (!addCount || addCount <= 0) return;
    const todayStr = getLocalDateStr();
    if (!Array.isArray(state.historyLogs)) state.historyLogs = [];
    const existing = state.historyLogs.find(item => item.date === todayStr);
    if (existing) {
        existing.count = (existing.count || 0) + addCount;
    } else {
        state.historyLogs.push({ date: todayStr, count: addCount });
    }
}

function recordStudyDetail(card, isCorrect, incrementAttempt = true) {
    if (!card) return;
    const todayStr = getLocalDateStr();
    if (!state.studyDetailLogs || typeof state.studyDetailLogs !== 'object') {
        state.studyDetailLogs = {};
    }
    if (!Array.isArray(state.studyDetailLogs[todayStr])) {
        state.studyDetailLogs[todayStr] = [];
    }
    const dayLogs = state.studyDetailLogs[todayStr];
    const deck = (state.decks || []).find(d => d.id === card.deckId);
    const deckName = deck ? (deck.name || '名称未設定') : '不明なデッキ';
    const title = card.format === 'CARD' ? (card.front || '') : (card.prompt || '');
    const format = card.format || 'CARD';

    let entry = dayLogs.find(item => item.questionId === card.id);
    if (!entry) {
        entry = {
            questionId: card.id,
            deckId: card.deckId,
            deckName,
            title,
            format,
            count: 0,
            correctCount: 0
        };
        dayLogs.push(entry);
    } else {
        entry.deckName = deckName;
        entry.title = title;
        entry.format = format;
    }
    if (incrementAttempt) {
        entry.count = (Number(entry.count) || 0) + 1;
    }
    if (isCorrect) {
        entry.correctCount = (Number(entry.correctCount) || 0) + 1;
    }
}

// Theme Toggle
function initTheme() {
    const savedTheme = localStorage.getItem('app_quiz_theme') || 'dark';
    applyTheme(savedTheme);
}

function toggleTheme() {
    const isDark = document.documentElement.classList.contains('dark');
    const nextTheme = isDark ? 'light' : 'dark';
    localStorage.setItem('app_quiz_theme', nextTheme);
    applyTheme(nextTheme);
    const analyticsSection = document.getElementById('tab-analytics');
    if (analyticsSection && !analyticsSection.classList.contains('hidden')) {
        renderAnalyticsTab();
    }
}

function applyTheme(theme) {
    const htmlEl = document.documentElement;
    const sunIcon = document.getElementById('theme-icon-sun');
    const moonIcon = document.getElementById('theme-icon-moon');
    const themeBtn = document.getElementById('theme-toggle-btn');

    if (theme === 'dark') {
        htmlEl.classList.add('dark');
        if (sunIcon) sunIcon.classList.add('hidden');
        if (moonIcon) moonIcon.classList.remove('hidden');
        if (themeBtn) {
            themeBtn.title = '現在: ダークモード（クリックでライトモードへ）';
            themeBtn.setAttribute('aria-label', '現在: ダークモード（ライトモードへ切替）');
        }
    } else {
        htmlEl.classList.remove('dark');
        if (sunIcon) sunIcon.classList.remove('hidden');
        if (moonIcon) moonIcon.classList.add('hidden');
        if (themeBtn) {
            themeBtn.title = '現在: ライトモード（クリックでダークモードへ）';
            themeBtn.setAttribute('aria-label', '現在: ライトモード（ダークモードへ切替）');
        }
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    // 学習データの保存先は SQLite (server.py)。先にサーバーのデータを読み込む（繋がらなければ localStorage のみ）
    if (window.QuizSync) { try { await QuizSync.boot(); } catch (e) { console.warn('[sqlite-sync] boot failed', e); } }
    loadPreferences();
    syncAudioSoundUI();
    syncDopagakiSwitchUI();
    syncPachinkoSwitchUI();
    syncDueOnlyToggleUI();
    renderSrsSettingsUI();
    syncDopagakiEffectsUI();
    syncPachinkoEffectsUI();
    syncDashboardModeUI();
    setDopagakiSpeed(dopagakiSpeed);
    lucide.createIcons();
    loadState();
    renderDashboard();
    initCanvas();
    initSidebarMobile();

    const quizInput = document.getElementById('quiz-user-input');
    if (quizInput) {
        quizInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitQuizTextInput();
            }
        });
    }
});

// Audio synthesizer
function initAudioContext() {
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function syncAudioSoundUI() {
    const textEl = document.getElementById('sound-btn-text');
    const iconBtn = document.getElementById('sound-toggle-btn');
    if (!textEl || !iconBtn) return;
    if (audioSoundEnabled) {
        textEl.innerText = 'SOUND: ON';
        iconBtn.className = 'flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-cyber-cyan/40 bg-cyber-cyan/10 text-cyber-cyan text-xs font-mono font-bold hover:bg-cyber-cyan/20 transition-all';
    } else {
        textEl.innerText = 'SOUND: OFF';
        iconBtn.className = 'flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-cyber-surface text-slate-500 text-xs font-mono font-bold transition-all';
    }
}

function toggleAudioSound() {
    audioSoundEnabled = !audioSoundEnabled;
    syncAudioSoundUI();
    savePreferences();
    if (audioSoundEnabled) {
        playKyuinSound();
    }
}

function playKakomonCorrectEffect() {
    const effectEl = document.getElementById('kakomon-correct-effect');
    if (effectEl) effectEl.classList.remove('hidden');

    const feedbackBox = document.getElementById('quiz-feedback-box');
    if (feedbackBox) {
        feedbackBox.classList.remove('border-cyber-border');
        feedbackBox.classList.add('border-emerald-500/60', 'bg-emerald-500/5');
    }

    if (audioSoundEnabled) {
        try {
            initAudioContext();
            if (audioCtx) {
                const now = audioCtx.currentTime;
                [523.25, 659.25].forEach((freq, idx) => {
                    const osc = audioCtx.createOscillator();
                    const gain = audioCtx.createGain();
                    const start = now + idx * 0.08;
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, start);
                    gain.gain.setValueAtTime(0.14, start);
                    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
                    osc.connect(gain);
                    gain.connect(audioCtx.destination);
                    osc.start(start);
                    osc.stop(start + 0.16);
                });
            }
        } catch (e) {}
    }
}

// 正解演出は5種類を順番にローテーション
let rotatingCorrectEffectIndex = 0;
function setDopagakiSpeed(val, shouldSave = true) {
    const parsed = Number(val);
    const clamped = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0.5), 4) : 1;
    dopagakiSpeed = Math.round(clamped * 100) / 100;

    const badge = document.getElementById('dopagaki-speed-badge');
    const slider = document.getElementById('dopagaki-speed-slider');
    const presets = document.querySelectorAll('.dopagaki-speed-preset');

    if (badge) badge.textContent = `${dopagakiSpeed.toFixed(dopagakiSpeed % 1 === 0 ? 1 : 2).replace(/\.00$/, '.0')}x`;
    if (slider && Number(slider.value) !== dopagakiSpeed) slider.value = String(dopagakiSpeed);

    presets.forEach(btn => {
        const btnSpeed = Number(btn.dataset.speed);
        const isActive = Math.abs(btnSpeed - dopagakiSpeed) < 0.01;
        btn.className = isActive
            ? 'dopagaki-speed-preset px-2.5 py-1 rounded-md border border-cyber-cyan bg-cyber-cyan/20 text-cyber-cyan font-bold text-[11px] font-mono transition-all'
            : 'dopagaki-speed-preset px-2.5 py-1 rounded-md border border-cyber-border bg-cyber-bg text-slate-300 hover:border-cyber-cyan text-[11px] font-mono transition-all';
    });
    if (shouldSave) savePreferences();
}

function stopAllRotatingCorrectEffects() {
    clearTimeout(rotatingEffectFallbackTimer);
    rotatingEffectFallbackTimer = null;
    try { if (window.LiquidMetalRampage) LiquidMetalRampage.stop(); } catch (e) {}
    try { if (window.DigitalInfectionGlitch) DigitalInfectionGlitch.stop(); } catch (e) {}
    try { if (window.BlackHoleEffect) BlackHoleEffect.cancel(); } catch (e) {}
    try { if (window.DopaEffect) DopaEffect.cancel(); } catch (e) {}
    try { if (window.TranscendentAwakeningEffect) TranscendentAwakeningEffect.stop(); } catch (e) {}
    try { if (window.ChronoBreak) ChronoBreak.stop(); } catch (e) {}
    try { if (window.DimensionRift) DimensionRift.stop(); } catch (e) {}
    try { if (window.GlassShatterEffect) GlassShatterEffect.stop(); } catch (e) {}
}

function playEffectByName(effectId, speed, onComplete = null) {
    const item = DOPAGAKI_EFFECT_CATALOG.find(e => e.id === effectId);
    const duration = item ? item.duration : 3000;
    const studyWrapper = document.getElementById('study-main-wrapper');
    const modalCard = document.querySelector('#modal-dopagaki-effects:not(.hidden) .glass-panel-glow');
    const anchor = (studyWrapper && studyWrapper.getBoundingClientRect().width > 0)
        ? studyWrapper
        : (modalCard || document.querySelector('main') || document.body);
    try {
        if (effectId === 'liquid') {
            LiquidMetalRampage.play({ speed, onEnd: () => onComplete && onComplete() });
        } else if (effectId === 'glitch') {
            DigitalInfectionGlitch.play({ speed, onEnd: () => onComplete && onComplete() });
        } else if (effectId === 'blackhole') {
            BlackHoleEffect.play(anchor, { timeScale: speed });
            rotatingEffectFallbackTimer = setTimeout(() => onComplete && onComplete(), Math.round(duration / speed));
        } else if (effectId === 'dopa') {
            DopaEffect.play(anchor, { timeScale: speed });
            rotatingEffectFallbackTimer = setTimeout(() => onComplete && onComplete(), Math.round(duration / speed));
        } else if (effectId === 'chronoBreak') {
            const cardContainer = document.getElementById('card-study-container');
            const quizContainer = document.getElementById('quiz-study-container');
            const chronoTarget = (cardContainer && !cardContainer.classList.contains('hidden') && cardContainer.getBoundingClientRect().width > 0)
                ? (document.getElementById('flashcard') || cardContainer)
                : (quizContainer && !quizContainer.classList.contains('hidden') && quizContainer.getBoundingClientRect().width > 0)
                    ? quizContainer
                    : anchor;
            ChronoBreak.play(chronoTarget, { speed, onEnd: () => onComplete && onComplete() });
        } else if (effectId === 'dimensionRift') {
            DimensionRift.play({ speed, onEnd: () => onComplete && onComplete() });
        } else if (effectId === 'glassShatter') {
            GlassShatterEffect.play({
                speed,
                sound: audioSoundEnabled,
                title: 'CORRECT!',
                subtitle: '― 正解 ―',
                onEnd: () => onComplete && onComplete()
            });
        } else {
            TranscendentAwakeningEffect.play({ speed, onEnd: () => onComplete && onComplete() });
        }
    } catch (error) {
        console.error('正解演出の起動に失敗しました:', error);
        if (onComplete) onComplete();
    }
}

function previewSingleDopagakiEffect(effectId) {
    stopAllRotatingCorrectEffects();
    playEffectByName(effectId, getEffectSpeed(effectId));
}

function playRotatingCorrectEffect(onComplete = null) {
    if (!dopagakiSwitchEnabled) {
        if (typeof onComplete === 'function') onComplete();
        return;
    }
    stopAllRotatingCorrectEffects();
    const effects = DOPAGAKI_EFFECT_CATALOG
        .filter(item => dopagakiEnabledEffects[item.id] !== false)
        .map(item => ({ name: item.id, duration: item.duration }));
    if (effects.length === 0) {
        if (typeof onComplete === 'function') onComplete();
        return;
    }
    const selected = effects[rotatingCorrectEffectIndex % effects.length];
    rotatingCorrectEffectIndex = (rotatingCorrectEffectIndex + 1) % effects.length;
    playEffectByName(selected.name, getEffectSpeed(selected.name), onComplete);
}

function resetKakomonCorrectEffect() {
    const effectEl = document.getElementById('kakomon-correct-effect');
    if (effectEl) effectEl.classList.add('hidden');
    const feedbackBox = document.getElementById('quiz-feedback-box');
    if (feedbackBox) {
        feedbackBox.classList.remove('border-emerald-500/60', 'bg-emerald-500/5');
        feedbackBox.classList.add('border-cyber-border');
    }
}

function syncDopagakiSwitchUI() {
    const buttons = document.querySelectorAll('.dopagaki-toggle-sync');
    const stateLabels = document.querySelectorAll('.dopagaki-toggle-state-label');
    const cardBtnLabel = document.getElementById('card-correct-btn-label');
    buttons.forEach(button => {
        button.dataset.enabled = String(dopagakiSwitchEnabled);
        button.setAttribute('aria-checked', String(dopagakiSwitchEnabled));
    });
    stateLabels.forEach(label => {
        label.textContent = dopagakiSwitchEnabled ? 'ON' : 'OFF';
    });
    if (cardBtnLabel) cardBtnLabel.textContent = dopagakiSwitchEnabled ? '正解 (🔥 ドパ演出発動)' : '正解';

    const speedSettingsEl = document.getElementById('dopagaki-speed-settings');
    if (speedSettingsEl) speedSettingsEl.classList.toggle('hidden', !dopagakiSwitchEnabled);
    const subSettingsEl = document.getElementById('dopagaki-sub-settings');
    if (subSettingsEl) subSettingsEl.classList.toggle('hidden', !dopagakiSwitchEnabled);
    const individualEl = document.getElementById('dopagaki-individual-settings');
    if (individualEl) individualEl.classList.toggle('hidden', !dopagakiSwitchEnabled);
    if (!dopagakiSwitchEnabled) closeModal('modal-dopagaki-effects');

    if (!dopagakiSwitchEnabled) {
        stopAllRotatingCorrectEffects();
        const overlay = document.getElementById('dopagaki-overlay');
        const marqueeContainer = document.getElementById('dopagaki-marquee-container');
        const gimmickBox = document.getElementById('dopagaki-gimmick-box');
        const mainWrapper = document.getElementById('study-main-wrapper');
        if (overlay) overlay.classList.add('hidden');
        if (marqueeContainer) marqueeContainer.classList.add('hidden');
        if (gimmickBox) gimmickBox.classList.add('hidden');
        if (mainWrapper) {
            mainWrapper.classList.remove('animate-dopagaki-shake');
            mainWrapper.classList.remove('animate-dopagaki-earthquake');
        }
    }
}


// パチンコ演出ライブラリ。ファイル名の先頭を2d_/3d_にして形式を明示。
// result: 'correct' | 'incorrect'（どちらの結果で再生するか）
const PACHINKO_EFFECT_CATALOG = [
    { id: 'c2dThunder',   result: 'correct',   type: '2d', code: 'C-01', name: '雷×花火', desc: '2D / 雷と花火の正解演出', file: '2d_パチンコ風 正解演出(雷×花火).html', duration: 8400 },
    { id: 'c2dFireworks', result: 'correct',   type: '2d', code: 'C-02', name: '打ち上げ花火', desc: '2D / 打ち上げ花火の正解演出', file: '2d_打ち上げ花火_正解演出.html', duration: 9200 },
    { id: 'c3dBasic',     result: 'correct',   type: '3d', code: 'C-03', name: 'パチンコ風 正解演出', desc: '3D / 王道の正解演出', file: '3d_パチンコ風 正解演出.html', duration: 12100 },
    { id: 'c3dWin',       result: 'correct',   type: '3d', code: 'C-04', name: '正解勝利演出', desc: '3D / 正解vs不正解の激突で正解が勝利', file: '3d_パチンコ風 正解vs不正解 正解勝利演出.html', duration: 12700 },
    { id: 'c3dReverse',   result: 'correct',   type: '3d', code: 'C-05', name: '不正解→正解演出', desc: '3D / 不正解から正解へ逆転', file: '3d_パチンコ風 不正解→正解演出.html', duration: 12100 },
    { id: 'i2dBasic',     result: 'incorrect', type: '2d', code: 'I-01', name: 'パチンコ風 不正解演出', desc: '2D / 王道の不正解演出', file: '2d_パチンコ風 不正解演出.html', duration: 7200 },
    { id: 'i2dGlitch',    result: 'incorrect', type: '2d', code: 'I-02', name: '警告×グリッチ崩壊', desc: '2D / 警告表示とグリッチ崩壊', file: '2d_パチンコ風 不正解演出(警告×グリッチ崩壊).html', duration: 7400 },
    { id: 'i2dFireworks', result: 'incorrect', type: '2d', code: 'I-03', name: '打ち上げ花火（不正解）', desc: '2D / 不発の打ち上げ花火', file: '2d_打ち上げ花火_不正解演出.html', duration: 9200 },
    { id: 'i3dReverse',   result: 'incorrect', type: '3d', code: 'I-04', name: '正解→不正解演出', desc: '3D / 正解から不正解へ転落', file: '3d_パチンコ風 正解→不正解演出.html', duration: 13600 },
    { id: 'i3dClash',     result: 'incorrect', type: '3d', code: 'I-05', name: '正解vs不正解 激突演出', desc: '3D / 激突して不正解が勝つ', file: '3d_パチンコ風 正解vs不正解 激突演出.html', duration: 12700 }
];
let pachinkoEnabledEffects = PACHINKO_EFFECT_CATALOG.reduce((acc, item) => {
    acc[item.id] = true;
    return acc;
}, {});
let pachinkoOverlayTimer = null;
function togglePachinkoSwitch() {
    pachinkoSwitchEnabled = !pachinkoSwitchEnabled;
    if (pachinkoSwitchEnabled) {
        dopagakiSwitchEnabled = false;
        syncDopagakiSwitchUI();
    }
    syncPachinkoSwitchUI();
    savePreferences();
}
function syncPachinkoSwitchUI() {
    document.querySelectorAll('.pachinko-toggle-sync').forEach(button => {
        button.dataset.enabled = String(pachinkoSwitchEnabled);
        button.setAttribute('aria-checked', String(pachinkoSwitchEnabled));
    });
    document.querySelectorAll('.pachinko-toggle-state-label').forEach(label => {
        label.textContent = pachinkoSwitchEnabled ? 'ON' : 'OFF';
    });
    const subSettingsEl = document.getElementById('pachinko-sub-settings');
    if (subSettingsEl) subSettingsEl.classList.toggle('hidden', !pachinkoSwitchEnabled);
    if (!pachinkoSwitchEnabled) closeModal('modal-pachinko-effects');
}
function playPachinkoEffect(isCorrect, onComplete) {
    if (!pachinkoSwitchEnabled) { if (onComplete) onComplete(); return; }
    // 設定でONになっている演出だけから選ぶ。
    const pool = PACHINKO_EFFECT_CATALOG.filter(item =>
        item.result === (isCorrect ? 'correct' : 'incorrect') && pachinkoEnabledEffects[item.id] !== false);
    if (pool.length === 0) { if (onComplete) onComplete(); return; }
    // 8割2D・2割3D。選んだ形式にONの演出がなければ、もう一方の形式から選ぶ。
    const preferredType = Math.random() < 0.8 ? '2d' : '3d';
    let candidates = pool.filter(item => item.type === preferredType);
    if (candidates.length === 0) candidates = pool;
    const selected = candidates[Math.floor(Math.random() * candidates.length)];
    runPachinkoOverlay(selected, onComplete);
}
function runPachinkoOverlay(selected, onComplete) {
    const old = document.getElementById('pachinko-effect-overlay');
    if (old) old.remove();
    clearTimeout(pachinkoOverlayTimer);
    const overlay = document.createElement('div');
    overlay.id = 'pachinko-effect-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;';
    const frame = document.createElement('iframe');
    frame.src = 'js/effects/pachinko/' + encodeURIComponent(selected.file);
    frame.title = 'パチンコ演出';
    frame.allow = 'autoplay';
    frame.style.cssText = 'width:100%;height:100%;border:0;display:block;background:#000;pointer-events:none;';
    overlay.appendChild(frame);
    let finished = false;
    const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(pachinkoOverlayTimer);
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        if (typeof onComplete === 'function') onComplete();
    };
    const onKey = (e) => { if (e.key === 'Escape') finish(); };
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.textContent = 'SKIP ▶▶';
    skipBtn.setAttribute('aria-label', '演出をスキップ');
    skipBtn.style.cssText = 'position:absolute;top:max(14px,env(safe-area-inset-top,0px));right:max(14px,env(safe-area-inset-right,0px));z-index:2;padding:8px 18px;border-radius:999px;border:1px solid rgba(255,255,255,.55);background:rgba(0,0,0,.55);color:#fff;font:700 13px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;cursor:pointer;backdrop-filter:blur(4px);';
    skipBtn.addEventListener('click', finish);
    overlay.appendChild(skipBtn);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    // 演出ごとの再生時間（各HTMLのEND値＋余白）で閉じる。
    const duration = selected.duration || (selected.type === '3d' ? 12500 : 8500);
    pachinkoOverlayTimer = window.setTimeout(finish, duration);
}

function toggleDopagakiSwitch() {
    dopagakiSwitchEnabled = !dopagakiSwitchEnabled;
    if (dopagakiSwitchEnabled) { pachinkoSwitchEnabled = false; syncPachinkoSwitchUI(); }
    syncDopagakiSwitchUI();
    savePreferences();
}

function syncDopagakiEffectsUI() {
    const total = DOPAGAKI_EFFECT_CATALOG.length;
    const enabledCount = DOPAGAKI_EFFECT_CATALOG.filter(item => dopagakiEnabledEffects[item.id] !== false).length;
    const badge = document.getElementById('dopagaki-effects-count-badge');
    if (badge) {
        badge.textContent = `${enabledCount} / ${total} 有効`;
    }
    const modalCount = document.getElementById('dopagaki-effects-modal-count');
    if (modalCount) {
        modalCount.textContent = enabledCount === 0
            ? `0 / ${total} 種類が有効（演出は再生されません）`
            : `${enabledCount} / ${total} 種類が有効`;
    }
}

function renderDopagakiEffectsModalList() {
    const listEl = document.getElementById('dopagaki-effects-modal-list');
    if (!listEl) return;
    listEl.innerHTML = DOPAGAKI_EFFECT_CATALOG.map(item => {
        const isEnabled = dopagakiEnabledEffects[item.id] !== false;
        const secLabel = (item.duration / 1000).toFixed(1) + 's';
        return `
            <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-cyber-surface border border-cyber-border">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="px-1.5 py-0.5 rounded bg-cyber-cyan/10 border border-cyber-cyan/30 text-[10px] font-mono font-bold text-cyber-cyan">${escapeHTML(item.code)}</span>
                        <span class="text-xs font-bold text-white">${escapeHTML(item.name)}</span>
                        <span class="px-1.5 py-0.5 rounded bg-cyber-bg border border-cyber-border text-[10px] font-mono text-slate-400">${secLabel}</span>
                    </div>
                    <p class="text-[11px] text-slate-400 mt-0.5 truncate">${escapeHTML(item.desc)}</p>
                    <div class="flex items-center gap-1.5 mt-1.5">
                        <span class="text-[10px] font-mono text-slate-500">速度</span>
                        <select onchange="setSingleEffectSpeed('${item.id}', this.value)" aria-label="${escapeHTML(item.name)}の再生速度" class="bg-cyber-bg border border-cyber-border rounded-md px-1.5 py-0.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyber-cyan">
                            <option value="common" ${dopagakiEffectSpeeds[item.id] === null ? 'selected' : ''}>共通 (${dopagakiSpeed}x)</option>
                            ${[0.5,0.75,1,1.5,2,3,4].map(v => `<option value="${v}" ${dopagakiEffectSpeeds[item.id] === v ? 'selected' : ''}>${v}x</option>`).join('')}
                        </select>
                    </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onclick="previewSingleDopagakiEffect('${item.id}')"
                        title="${escapeHTML(item.name)}をテスト再生"
                        class="px-2.5 py-1.5 rounded-lg border border-cyber-border bg-cyber-bg hover:border-cyber-cyan text-slate-300 hover:text-cyber-cyan text-[11px] font-mono font-semibold flex items-center gap-1 transition-all"
                    >
                        <i data-lucide="play" class="w-3 h-3"></i>
                        <span>テスト</span>
                    </button>
                    <button
                        type="button"
                        role="switch"
                        aria-checked="${isEnabled}"
                        aria-label="${escapeHTML(item.name)}のオン／オフ"
                        data-enabled="${isEnabled}"
                        onclick="toggleSingleDopagakiEffect('${item.id}')"
                        class="dopagaki-toggle shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-all"
                    >
                        <span class="min-w-6 text-center">${isEnabled ? 'ON' : 'OFF'}</span>
                        <span class="dopagaki-switch-track" aria-hidden="true">
                            <span class="dopagaki-switch-thumb"></span>
                        </span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
    if (window.lucide) lucide.createIcons();
    syncDopagakiEffectsUI();
}

function openDopagakiEffectsModal() {
    renderDopagakiEffectsModalList();
    openModal('modal-dopagaki-effects');
    if (window.lucide) lucide.createIcons();
}

function toggleSingleDopagakiEffect(effectId) {
    const current = dopagakiEnabledEffects[effectId] !== false;
    dopagakiEnabledEffects[effectId] = !current;
    savePreferences();
    renderDopagakiEffectsModalList();
}

function setSingleEffectSpeed(effectId, val) {
    dopagakiEffectSpeeds[effectId] = (val === 'common') ? null : Math.min(Math.max(Number(val) || 1, 0.5), 4);
    savePreferences();
}

function setAllDopagakiEffects(enabled) {
    DOPAGAKI_EFFECT_CATALOG.forEach(item => {
        dopagakiEnabledEffects[item.id] = Boolean(enabled);
    });
    savePreferences();
    renderDopagakiEffectsModalList();
}

// ---- パチンコ演出の個別設定 ----
function syncPachinkoEffectsUI() {
    const total = PACHINKO_EFFECT_CATALOG.length;
    const enabledCount = PACHINKO_EFFECT_CATALOG.filter(item => pachinkoEnabledEffects[item.id] !== false).length;
    const badge = document.getElementById('pachinko-effects-count-badge');
    if (badge) badge.textContent = `${enabledCount} / ${total} 有効`;
    const modalCount = document.getElementById('pachinko-effects-modal-count');
    if (modalCount) {
        modalCount.textContent = enabledCount === 0
            ? `0 / ${total} 種類が有効（演出は再生されません）`
            : `${enabledCount} / ${total} 種類が有効`;
    }
}

function renderPachinkoEffectsModalList() {
    const listEl = document.getElementById('pachinko-effects-modal-list');
    if (!listEl) return;
    const sections = [
        { result: 'correct', title: '正解のときの演出', cls: 'text-emerald-400' },
        { result: 'incorrect', title: '不正解のときの演出', cls: 'text-rose-400' }
    ];
    listEl.innerHTML = sections.map(sec => {
        const items = PACHINKO_EFFECT_CATALOG.filter(item => item.result === sec.result);
        const onCount = items.filter(item => pachinkoEnabledEffects[item.id] !== false).length;
        const rows = items.map(item => {
            const isEnabled = pachinkoEnabledEffects[item.id] !== false;
            const secLabel = (item.duration / 1000).toFixed(1) + 's';
            return `
            <div class="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-cyber-surface border border-cyber-border">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="px-1.5 py-0.5 rounded bg-cyber-cyan/10 border border-cyber-cyan/30 text-[10px] font-mono font-bold text-cyber-cyan">${escapeHTML(item.code)}</span>
                        <span class="text-xs font-bold text-white">${escapeHTML(item.name)}</span>
                        <span class="px-1.5 py-0.5 rounded bg-cyber-bg border border-cyber-border text-[10px] font-mono text-slate-400">${item.type.toUpperCase()}</span>
                        <span class="px-1.5 py-0.5 rounded bg-cyber-bg border border-cyber-border text-[10px] font-mono text-slate-400">${secLabel}</span>
                    </div>
                    <p class="text-[11px] text-slate-400 mt-0.5 truncate">${escapeHTML(item.desc)}</p>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button type="button" onclick="previewSinglePachinkoEffect('${item.id}')" title="${escapeHTML(item.name)}をテスト再生" class="px-2.5 py-1.5 rounded-lg border border-cyber-border bg-cyber-bg hover:border-cyber-cyan text-slate-300 hover:text-cyber-cyan text-[11px] font-mono font-semibold flex items-center gap-1 transition-all">
                        <i data-lucide="play" class="w-3 h-3"></i>
                        <span>テスト</span>
                    </button>
                    <button type="button" role="switch" aria-checked="${isEnabled}" aria-label="${escapeHTML(item.name)}のオン／オフ" data-enabled="${isEnabled}" onclick="toggleSinglePachinkoEffect('${item.id}')" class="dopagaki-toggle shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-all">
                        <span class="min-w-6 text-center">${isEnabled ? 'ON' : 'OFF'}</span>
                        <span class="dopagaki-switch-track" aria-hidden="true"><span class="dopagaki-switch-thumb"></span></span>
                    </button>
                </div>
            </div>`;
        }).join('');
        return `
        <div class="space-y-2.5">
            <div class="flex items-center justify-between gap-2 pt-1">
                <span class="text-xs font-bold ${sec.cls}">${sec.title}</span>
                <div class="flex items-center gap-1.5">
                    <span class="text-[10px] font-mono text-slate-500">${onCount} / ${items.length}</span>
                    <button type="button" onclick="setPachinkoEffectsByResult('${sec.result}', true)" class="px-2 py-0.5 rounded-md border border-cyber-cyan/40 bg-cyber-cyan/10 hover:bg-cyber-cyan/20 text-cyber-cyan text-[10px] font-mono font-bold transition-all">ON</button>
                    <button type="button" onclick="setPachinkoEffectsByResult('${sec.result}', false)" class="px-2 py-0.5 rounded-md border border-cyber-border bg-cyber-surface hover:bg-cyber-card text-slate-300 text-[10px] font-mono font-bold transition-all">OFF</button>
                </div>
            </div>
            ${rows}
        </div>`;
    }).join('');
    if (window.lucide) lucide.createIcons();
    syncPachinkoEffectsUI();
}

function openPachinkoEffectsModal() {
    renderPachinkoEffectsModalList();
    openModal('modal-pachinko-effects');
    if (window.lucide) lucide.createIcons();
}

function toggleSinglePachinkoEffect(effectId) {
    pachinkoEnabledEffects[effectId] = !(pachinkoEnabledEffects[effectId] !== false);
    savePreferences();
    renderPachinkoEffectsModalList();
}

function setPachinkoEffectsByResult(result, enabled) {
    PACHINKO_EFFECT_CATALOG.forEach(item => {
        if (result === 'all' || item.result === result) pachinkoEnabledEffects[item.id] = Boolean(enabled);
    });
    savePreferences();
    renderPachinkoEffectsModalList();
}

function previewSinglePachinkoEffect(effectId) {
    // テスト再生はON/OFF設定やスイッチ状態に関係なく再生する。
    const item = PACHINKO_EFFECT_CATALOG.find(e => e.id === effectId);
    if (item) runPachinkoOverlay(item);
}

function playKyuinSound() {
    if (!audioSoundEnabled) return;
    try {
        initAudioContext();
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(3800, now + 0.4);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.45);
    } catch(e) {}
}

function playRisingSynth(duration = 0.8) {
    if (!audioSoundEnabled) return;
    try {
        initAudioContext();
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
        notes.forEach((freq, idx) => {
            const time = now + idx * (duration / notes.length);
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(freq, time);
            gain.gain.setValueAtTime(0.18, time);
            gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(time);
            osc.stop(time + 0.12);
        });
    } catch(e) {}
}

function playExplosionImpact() {
    if (!audioSoundEnabled) return;
    try {
        initAudioContext();
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(10, now + 0.8);
        gain.gain.setValueAtTime(0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.8);
    } catch(e) {}
}

function playGodFreezeChord() {
    if (!audioSoundEnabled) return;
    try {
        initAudioContext();
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.05);
            gain.gain.setValueAtTime(0.22, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(now);
            osc.stop(now + 1.8);
        });
    } catch(e) {}
}

// Study Session Engine

function loadState() {
    const stored = localStorage.getItem('app_quiz_state_v05');
    if (stored) {
        try {
            state = JSON.parse(stored);
            if (!Array.isArray(state.decks)) state.decks = cloneInitialState().decks;
            if (!Array.isArray(state.questions)) state.questions = cloneInitialState().questions;
            state.decks.forEach(d => { if (d.type !== 'test') d.type = 'study'; if (d.type === 'test' && !Array.isArray(d.testHistory)) d.testHistory = []; });
            if (!Array.isArray(state.historyLogs)) {
                state.historyLogs = buildDefaultHistoryLogs();
            }
            if (typeof state.totalAnswered !== 'number') state.totalAnswered = 0;
            if (typeof state.totalCorrect !== 'number') state.totalCorrect = 0;
            if (!state.studyDetailLogs || typeof state.studyDetailLogs !== 'object') state.studyDetailLogs = {};
        } catch(e) {
            state = cloneInitialState();
        }
    } else {
        state = cloneInitialState();
        saveState();
    }
}

function saveState() {
    const json = JSON.stringify(state);
    if (window.QuizSync) QuizSync.saveState(json);   // localStorage(バックアップ) + SQLite
    else localStorage.setItem('app_quiz_state_v05', json);
}


function stopSessionTimer() {
    if (sessionTimerInterval) {
        clearInterval(sessionTimerInterval);
        sessionTimerInterval = null;
    }
}

// Tab Navigation
function switchTab(tabId) {
    const studyTab = document.getElementById('tab-study');
    const wasInStudy = studyTab && !studyTab.classList.contains('hidden');
    if (wasInStudy && tabId !== 'study') {
        stopSessionTimer();
        stopAllRotatingCorrectEffects();
        hideFinalCorrectResultImmediate();
        isAnsweringLocked = false;
        saveTextNoteToCard();
        testSession = null;
    }

    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.nav-tab').forEach(el => el.classList.remove('active'));

    const targetTab = document.getElementById(`tab-${tabId}`);
    if (targetTab) targetTab.classList.remove('hidden');

    const navBtn = document.getElementById(`nav-${tabId}`);
    if (navBtn) navBtn.classList.add('active');

    if (tabId === 'dashboard') renderDashboard();
    if (tabId === 'decks') renderCrudTab();
    if (tabId === 'json' && typeof renderJsonTab === 'function') renderJsonTab();
    if (tabId === 'analytics') { weeklyOffset = 0; calendarMonthOffset = 0; renderAnalyticsTab(); }

    if (window.innerWidth < 1024) closeSidebarMobile();
}

let isDesktopSidebarCollapsed = false;

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (!sidebar) return;

    if (window.innerWidth >= 1024) {
        isDesktopSidebarCollapsed = !isDesktopSidebarCollapsed;
        sidebar.classList.toggle('is-collapsed-desktop', isDesktopSidebarCollapsed);
        // Desktop never uses the mobile overlay/translation state.
        sidebar.classList.remove('-translate-x-full');
        if (overlay) overlay.classList.add('hidden');
    } else {
        const isClosed = sidebar.classList.contains('-translate-x-full');
        sidebar.classList.toggle('-translate-x-full', !isClosed);
        if (overlay) overlay.classList.toggle('hidden', !isClosed);
    }
}

function closeSidebarMobile() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (sidebar) sidebar.classList.add('-translate-x-full');
    if (overlay) overlay.classList.add('hidden');
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const m = document.getElementById('modal-review-complete');
        if (m && !m.classList.contains('hidden')) closeModal('modal-review-complete');
    }
    const target = e.target;
    const isEditable = target && (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
    );
    if (isEditable) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
    }
});

function initSidebarMobile() {
    const overlay = document.getElementById('sidebar-overlay');
    if (overlay) overlay.addEventListener('click', closeSidebarMobile);

    // Keep sidebar state consistent when crossing the desktop breakpoint.
    window.addEventListener('resize', () => {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebar-overlay');
        if (!sidebar) return;
        if (window.innerWidth >= 1024) {
            sidebar.classList.remove('-translate-x-full');
            if (overlay) overlay.classList.add('hidden');
            sidebar.classList.toggle('is-collapsed-desktop', isDesktopSidebarCollapsed);
        } else {
            sidebar.classList.remove('is-collapsed-desktop');
            isDesktopSidebarCollapsed = false;
            sidebar.classList.add('-translate-x-full');
            if (overlay) overlay.classList.add('hidden');
        }
    });
}

function renderDashboard() {
    document.getElementById('header-streak').innerText = state.streak || 0;
    document.getElementById('header-today-count').innerText = state.todayCount || 0;
    document.getElementById('stat-today-cards').innerText = state.todayCount || 0;
    document.getElementById('stat-streak').innerText = `${state.streak || 0}日`;

    const accuracyEl = document.getElementById('stat-accuracy');
    if (accuracyEl) {
        const answered = Number(state.totalAnswered) || 0;
        const correct = Number(state.totalCorrect) || 0;
        const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
        accuracyEl.innerText = `${pct}%`;
    }

    const dueCount = (state.questions || []).filter(q => getDeckType(getDeckOf(q)) === 'study' && isCardDue(q)).length;
    document.getElementById('stat-due-cards').innerText = dueCount;
    document.getElementById('sidebar-due-badge').innerText = `${dueCount} 復習期日`;

    syncDashboardModeUI();
    renderDecks();
}

function setDashboardMode(mode) {
    if (mode !== 'study' && mode !== 'test') return;
    dashboardMode = mode;
    savePreferences();
    syncDashboardModeUI();
    renderDecks();
}

function syncDashboardModeUI() {
    const isTest = dashboardMode === 'test';
    const base = 'px-4 py-2 rounded-lg text-xs font-bold font-mono transition-all flex items-center gap-1.5 ';
    const studyBtn = document.getElementById('dashboard-mode-study');
    const testBtn = document.getElementById('dashboard-mode-test');
    if (studyBtn) {
        studyBtn.className = base + (!isTest ? 'bg-cyber-cyan text-black shadow' : 'text-slate-400 hover:text-white');
        studyBtn.setAttribute('aria-selected', String(!isTest));
    }
    if (testBtn) {
        testBtn.className = base + (isTest ? 'bg-amber-400 text-black shadow' : 'text-slate-400 hover:text-white');
        testBtn.setAttribute('aria-selected', String(isTest));
    }
    const desc = document.getElementById('dashboard-mode-desc');
    if (desc) desc.textContent = isTest
        ? 'テストデッキを表示中。全問に答えてから一括採点し、最後に正答率（％）を表示します。'
        : '学習デッキを表示中。1問ずつ答え合わせしながら、復習スケジュールに沿って学習します。';
    const heading = document.getElementById('dashboard-deck-heading');
    if (heading) heading.textContent = isTest ? 'テストデッキ一覧' : '学習デッキ一覧';
    const sub = document.getElementById('dashboard-deck-subheading');
    if (sub) sub.textContent = isTest
        ? '受けたいテストを選んで開始できます（択一選択・文字入力）'
        : 'カード形式・問題形式を含むデッキを選択して学習を開始できます';
    const quick = document.getElementById('dashboard-quick-start-btn');
    if (quick) quick.classList.toggle('hidden', isTest);
}

function renderDecks() {
    const grid = document.getElementById('deck-list-grid');
    const query = (document.getElementById('deck-search-input').value || '').toLowerCase();
    grid.innerHTML = '';

    const isTestMode = dashboardMode === 'test';
    const modeDecks = (state.decks || []).filter(d => getDeckType(d) === dashboardMode);
    const filtered = modeDecks.filter(d =>
        (d.name || '').toLowerCase().includes(query) || (d.desc || '').toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'col-span-full text-xs text-slate-400 text-center p-8 rounded-xl border border-dashed border-cyber-border leading-relaxed';
        empty.textContent = modeDecks.length === 0
            ? (isTestMode
                ? 'テストデッキがありません。「デッキ管理」で種類を「テストデッキ」にして作成してください。'
                : '学習デッキがありません。「デッキ管理」から作成してください。')
            : '一致するデッキがありません。検索語を変更してください。';
        grid.appendChild(empty);
        return;
    }

    filtered.forEach(deck => {
        const deckQuestions = (state.questions || []).filter(q => q.deckId === deck.id);
        const dueCount = deckQuestions.filter(isCardDue).length;
        const meta = DECK_TYPE_META[getDeckType(deck)];
        const actionLabel = isTestMode ? 'テスト開始' : '学習開始';

        const card = document.createElement('div');
        card.className = 'group glass-panel p-5 rounded-xl border border-cyber-border hover:border-cyber-cyan/60 hover:shadow-lg hover:shadow-cyan-500/10 active:scale-[0.99] transition-all flex flex-col justify-between gap-4 cursor-pointer';
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', `${deck.name || '名称未設定'} の${actionLabel}`);
        card.addEventListener('click', () => startSession(deck.id));
        card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                startSession(deck.id);
            }
        });

        const topWrap = document.createElement('div');
        topWrap.className = 'space-y-2';

        const metaRow = document.createElement('div');
        metaRow.className = 'flex items-center justify-between';
        const badge = document.createElement('span');
        badge.className = `text-[10px] font-mono px-2 py-0.5 rounded border ${meta.badgeClass}`;
        badge.textContent = `${meta.icon} ${meta.label}`;
        const countSpan = document.createElement('span');
        countSpan.className = 'text-xs text-slate-400 font-mono';
        countSpan.textContent = `${deckQuestions.length} 問登録`;
        metaRow.append(badge, countSpan);

        const titleEl = document.createElement('h4');
        titleEl.className = 'text-base font-bold text-white group-hover:text-cyber-cyan transition-colors';
        titleEl.textContent = deck.name || '名称未設定';

        const descEl = document.createElement('p');
        descEl.className = 'text-xs text-slate-400 leading-snug line-clamp-2';
        descEl.textContent = deck.desc || '説明なし';

        topWrap.append(metaRow, titleEl, descEl);

        const footer = document.createElement('div');
        footer.className = 'pt-3 border-t border-cyber-border/50 flex items-center justify-between gap-2';

        const infoEl = document.createElement('div');
        if (isTestMode) {
            const hist = Array.isArray(deck.testHistory) ? deck.testHistory : [];
            infoEl.className = 'text-[11px] font-mono text-amber-500 flex items-center gap-1 min-w-0';
            infoEl.innerHTML = '<i data-lucide="target" class="w-3.5 h-3.5 shrink-0"></i> ';
            const last = hist[hist.length - 1];
            const best = hist.reduce((m, r) => Math.max(m, Number(r.percent) || 0), 0);
            infoEl.appendChild(document.createTextNode(last ? `前回 ${last.percent}% / 最高 ${best}%` : '未受験'));
        } else {
            infoEl.className = 'text-[11px] font-mono text-cyber-warning flex items-center gap-1';
            infoEl.innerHTML = '<i data-lucide="clock" class="w-3.5 h-3.5"></i> ';
            infoEl.appendChild(document.createTextNode(`復習待ち: ${dueCount}`));
        }

        const startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.className = 'deck-start-btn shrink-0 px-3 py-1.5 bg-cyber-surface group-hover:bg-cyber-cyan group-hover:text-black hover:bg-cyber-cyan hover:text-black border border-cyber-cyan/40 text-cyber-cyan rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all';
        startBtn.innerHTML = `${actionLabel} <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>`;
        startBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            startSession(deck.id);
        });

        footer.append(infoEl, startBtn);
        card.append(topWrap, footer);
        grid.appendChild(card);
    });
    lucide.createIcons();
}

function renderCrudTab() {
    const decks = Array.isArray(state.decks) ? state.decks : [];

    if (decks.length === 0) {
        selectedDeckIdForManage = null;
        manageDeckScreen = 'list';
    } else if (!selectedDeckIdForManage || !decks.some(deck => deck.id === selectedDeckIdForManage)) {
        selectedDeckIdForManage = decks[0].id;
    }

    renderManageDeckSelector();
    renderManageDeckScreen();
    renderCrudQuestionList();
}

function renderManageDeckSelector() {
    const grid = document.getElementById('manage-deck-selector-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const decks = Array.isArray(state.decks) ? state.decks : [];
    const searchInput = document.getElementById('manage-deck-search-input');
    const searchQuery = searchInput ? searchInput.value.trim().toLocaleLowerCase() : '';
    const searchCount = document.getElementById('manage-deck-search-count');
    syncManageDeckTypeFilterUI();

    if (decks.length === 0) {
        if (searchCount) searchCount.textContent = '0 / 0 デッキ';
        const empty = document.createElement('div');
        empty.className = 'col-span-full text-xs text-slate-400 p-6 text-center rounded-xl border border-dashed border-cyber-border';
        empty.textContent = 'デッキがありません。「新規デッキ作成」から作成してください。';
        grid.appendChild(empty);
        return;
    }

    const visibleDecks = decks.filter(deck => {
        if (manageDeckTypeFilter !== 'ALL' && getDeckType(deck) !== manageDeckTypeFilter) return false;
        if (!searchQuery) return true;
        const searchableText = `${deck.name || ''} ${deck.desc || ''}`.toLocaleLowerCase();
        return searchableText.includes(searchQuery);
    });
    if (searchCount) searchCount.textContent = `${visibleDecks.length} / ${decks.length} デッキ`;

    if (visibleDecks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'col-span-full text-xs text-slate-400 text-center p-6 rounded-xl border border-dashed border-cyber-border';
        empty.textContent = '一致するデッキがありません。検索語や種類の絞り込みを変更してください。';
        grid.appendChild(empty);
        return;
    }

    visibleDecks.forEach(deck => {
        const qCount = (state.questions || []).filter(q => q.deckId === deck.id).length;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'manage-deck-select-button glass-panel w-full min-w-0 text-left p-4 rounded-xl transition-all flex flex-col justify-between gap-3';
        card.setAttribute('aria-label', `${deck.name || '名称未設定'}の管理画面を開く`);
        card.addEventListener('click', () => openManageDeck(deck.id));

        const top = document.createElement('div');
        top.className = 'flex items-center justify-between w-full gap-2';
        const status = document.createElement('span');
        const deckMeta = DECK_TYPE_META[getDeckType(deck)];
        status.className = `text-[10px] font-mono px-2 py-0.5 rounded border ${deckMeta.badgeClass}`;
        status.textContent = `${deckMeta.icon} ${deckMeta.label}`;
        const count = document.createElement('span');
        count.className = 'text-[11px] font-mono text-slate-400';
        count.textContent = `${qCount} 問`;
        top.append(status, count);

        const details = document.createElement('div');
        details.className = 'w-full min-w-0';
        const name = document.createElement('div');
        name.className = 'text-sm font-bold text-white truncate';
        name.textContent = deck.name || '名称未設定';
        const desc = document.createElement('div');
        desc.className = 'text-[11px] text-slate-400 truncate mt-0.5';
        desc.textContent = deck.desc || '説明なし';
        details.append(name, desc);

        const footer = document.createElement('div');
        footer.className = 'flex items-center justify-between text-[11px] text-cyber-cyan font-semibold';
        const openLabel = document.createElement('span');
        openLabel.textContent = 'デッキを開く';
        const arrow = document.createElement('i');
        arrow.setAttribute('data-lucide', 'arrow-up-right');
        arrow.className = 'w-4 h-4';
        footer.append(openLabel, arrow);

        card.append(top, details, footer);
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

function setManageDeckTypeFilter(filter) {
    if (filter !== 'ALL' && filter !== 'study' && filter !== 'test') return;
    manageDeckTypeFilter = filter;
    renderManageDeckSelector();
}

function syncManageDeckTypeFilterUI() {
    const decks = Array.isArray(state.decks) ? state.decks : [];
    const counts = {
        ALL: decks.length,
        study: decks.filter(d => getDeckType(d) === 'study').length,
        test: decks.filter(d => getDeckType(d) === 'test').length
    };
    document.querySelectorAll('#manage-deck-type-filter .manage-type-chip').forEach(btn => {
        const f = btn.dataset.filter;
        const active = f === manageDeckTypeFilter;
        const activeCls = f === 'test'
            ? 'border-amber-400 bg-amber-400/20 text-amber-500'
            : 'border-cyber-cyan bg-cyber-cyan/20 text-cyber-cyan';
        btn.className = 'manage-type-chip px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-all '
            + (active ? activeCls : 'border-cyber-border bg-cyber-bg text-slate-300 hover:border-cyber-cyan');
        btn.setAttribute('aria-pressed', String(active));
        const c = btn.querySelector('.manage-type-count');
        if (c) c.textContent = String(counts[f] ?? 0);
    });
}

function renderManageDeckScreen() {
    const listView = document.getElementById('manage-deck-list-view');
    const detailView = document.getElementById('manage-deck-detail-view');
    const decks = Array.isArray(state.decks) ? state.decks : [];
    const selectedDeck = decks.find(deck => deck.id === selectedDeckIdForManage);

    if (!selectedDeck) manageDeckScreen = 'list';
    const showDetail = manageDeckScreen === 'detail' && !!selectedDeck;
    if (listView) listView.classList.toggle('hidden', showDetail);
    if (detailView) detailView.classList.toggle('hidden', !showDetail);

    if (showDetail) {
        const questions = (state.questions || []).filter(q => q.deckId === selectedDeck.id);
        const title = document.getElementById('manage-selected-deck-title');
        const description = document.getElementById('manage-selected-deck-description');
        const count = document.getElementById('manage-selected-deck-count');
        if (title) title.textContent = selectedDeck.name || '名称未設定';
        if (description) description.textContent = selectedDeck.desc || '説明なし';
        if (count) count.textContent = `${questions.length} 問登録済み`;
        const typeBadge = document.getElementById('manage-selected-deck-type-badge');
        if (typeBadge) {
            const m = DECK_TYPE_META[getDeckType(selectedDeck)];
            typeBadge.className = `text-[10px] font-mono px-2 py-0.5 rounded border ${m.badgeClass}`;
            typeBadge.textContent = `${m.icon} ${m.label}`;
        }
    }
    if (window.lucide) lucide.createIcons();
}

function openManageDeck(deckId) {
    if (!(state.decks || []).some(deck => deck.id === deckId)) return;
    selectedDeckIdForManage = deckId;
    manageDeckScreen = 'detail';
    const typeSelect = document.getElementById('crud-type-filter');
    if (typeSelect) typeSelect.value = 'ALL';
    renderManageDeckScreen();
    renderCrudQuestionList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function backToManageDeckList() {
    manageDeckScreen = 'list';
    renderManageDeckScreen();
    renderManageDeckSelector();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 既存の呼び出しとの互換性を保つための別名。
function selectManageDeck(deckId) {
    openManageDeck(deckId);
}

function addQuestionToDeck(deckId) {
    if (!(state.decks || []).some(deck => deck.id === deckId)) {
        alert('追加先のデッキが見つかりません。');
        return;
    }
    openManageDeck(deckId);
    openQuestionModal(null, deckId);
}

function onManageDeckSelectChange(deckId) {
    openManageDeck(deckId);
}

function renderCrudQuestionList() {
    const tbody = document.getElementById('crud-questions-table-body');
    const summaryEl = document.getElementById('manage-selected-deck-summary');
    if (!tbody) return;
    tbody.innerHTML = '';

    const decks = Array.isArray(state.decks) ? state.decks : [];
    const questions = Array.isArray(state.questions) ? state.questions : [];
    const selectedDeck = selectedDeckIdForManage || '';
    const typeSelect = document.getElementById('crud-type-filter');
    const selectedType = typeSelect ? typeSelect.value : 'ALL';
    const deckObj = decks.find(deck => deck.id === selectedDeck);
    const deckQuestions = questions.filter(q => q.deckId === selectedDeck);
    const filtered = deckQuestions.filter(q => selectedType === 'ALL' || q.format === selectedType);

    if (summaryEl) {
        summaryEl.textContent = deckObj
            ? `「${deckObj.name}」: 表示 ${filtered.length} / 全 ${deckQuestions.length} 問`
            : 'デッキ未選択';
    }

    if (!deckObj || filtered.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'p-6 text-center text-slate-400 text-xs';
        td.textContent = deckObj
            ? 'このデッキには表示対象の問題がありません。「問題を追加」から作成してください。'
            : 'デッキがありません。「新規デッキ作成」から作成してください。';
        tr.appendChild(td);
        tbody.appendChild(tr);
        if (window.lucide) lucide.createIcons();
        return;
    }

    filtered.forEach(q => {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-cyber-surface/50';

        const formatCell = document.createElement('td');
        formatCell.className = 'p-3';
        const badge = document.createElement('span');
        badge.className = 'px-2 py-0.5 rounded border text-[10px]';
        if (q.format === 'QUIZ_SINGLE') {
            badge.classList.add('bg-purple-500/10', 'text-purple-500', 'border-purple-500/30');
            badge.textContent = '📝 4択演習';
        } else if (q.format === 'QUIZ_TEXT') {
            badge.classList.add('bg-emerald-500/10', 'text-emerald-500', 'border-emerald-500/30');
            badge.textContent = '📝 文字入力';
        } else {
            badge.classList.add('bg-blue-500/10', 'text-blue-500', 'border-blue-500/30');
            badge.textContent = '🎴 カード';
        }
        formatCell.appendChild(badge);

        const frontCell = document.createElement('td');
        frontCell.className = 'p-3 text-white max-w-xs truncate';
        frontCell.textContent = q.front || q.prompt || '';

        const backCell = document.createElement('td');
        backCell.className = 'p-3 text-cyber-cyan max-w-xs truncate';
        const answer = q.back || (Array.isArray(q.options) ? q.options[q.correctIndex ?? 0] : q.textCorrect) || '';
        backCell.textContent = answer;

        const stageCell = document.createElement('td');
        stageCell.className = 'p-3 font-mono text-[11px]';
        stageCell.textContent = `Stage ${q.stage ?? 0}`;

        const actionCell = document.createElement('td');
        actionCell.className = 'p-3 text-right whitespace-nowrap';
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.title = '問題を編集';
        editButton.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyber-surface hover:bg-cyber-cyan/20 border border-cyber-cyan/40 text-cyber-cyan text-[11px] font-mono mr-1.5 transition-all';
        editButton.innerHTML = '<i data-lucide="pencil" class="w-3.5 h-3.5"></i> 編集';
        editButton.addEventListener('click', () => openQuestionModal(q.id));

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.title = '問題を削除';
        deleteButton.className = 'inline-flex items-center p-1.5 text-slate-500 hover:text-red-500 transition-colors';
        deleteButton.innerHTML = '<i data-lucide="trash-2" class="w-4 h-4"></i>';
        deleteButton.addEventListener('click', () => deleteQuestion(q.id));
        actionCell.append(editButton, deleteButton);

        tr.append(formatCell, frontCell, backCell, stageCell, actionCell);
        tbody.appendChild(tr);
    });
    if (window.lucide) lucide.createIcons();
}

function startSession(deckId) {
    if (deckId !== 'ALL') {
        const targetDeck = (state.decks || []).find(d => d.id === deckId);
        if (getDeckType(targetDeck) === 'test') { startTestSession(deckId); return; }
    }
    let pool = [];
    if (deckId === 'ALL') {
        // 全デッキ混合は学習デッキの問題だけを対象にする（テストデッキは含めない）
        pool = (state.questions || []).filter(q => getDeckType(getDeckOf(q)) === 'study');
        document.getElementById('session-deck-title').innerText = "全デッキ混合セッション";
    } else {
        pool = (state.questions || []).filter(q => q.deckId === deckId);
        const deck = (state.decks || []).find(d => d.id === deckId);
        document.getElementById('session-deck-title').innerText = deck ? deck.name : "学習セッション";
    }

    if (pool.length === 0) {
        alert(deckId === 'ALL' ? "学習デッキに問題が登録されていません。問題を追加してください。" : "このデッキにはまだ問題が登録されていません。問題を追加してください。");
        return;
    }

    if (dueOnlyStudyEnabled) {
        // 復習待ちのみ学習ON: 復習期日の問題だけ出題。0件なら全問出さずに完了メッセージを表示
        const duePool = pool.filter(isCardDue);
        if (duePool.length === 0) {
            showReviewCompleteModal(deckId === 'ALL' ? "すべてのデッキの復習が完了しました。" : "このデッキは復習が完了しました。");
            return;
        }
        currentSessionCards = duePool;
    } else {
        // OFF: 復習期日に関係なく全問出題
        currentSessionCards = pool;
    }

    sessionIndex = 0;
    sessionSeconds = 0;
    testSession = null;
    document.getElementById('session-timer').innerText = '00:00';
    setStudyScreenMode('study');
    switchTab('study');
    startSessionTimer();
    loadCurrentStudyCard();
}

// =====================================================================
// テストモード: 全問に答えてから一括採点し、最後に正答率(％)を表示する
// =====================================================================
let testSession = null;
let testResultFilter = 'all'; // 'all' | 'wrong'

function setStudyScreenMode(mode) {
    const isTest = mode === 'test';
    const show = (id, visible) => { const el = document.getElementById(id); if (el) el.classList.toggle('hidden', !visible); };
    show('test-study-container', isTest);
    show('test-result-container', false);
    show('study-notes-panel', !isTest);
    show('study-dopagaki-toggle-btn', !isTest);
    show('study-pachinko-toggle-btn', !isTest);
    if (isTest) {
        show('card-study-container', false);
        show('quiz-study-container', false);
        hideFinalCorrectResultImmediate();
    }
}

function startTestSession(deckId) {
    const deck = (state.decks || []).find(d => d.id === deckId);
    if (!deck) return;
    const allQuestions = (state.questions || []).filter(q => q.deckId === deckId);
    if (allQuestions.length === 0) {
        alert("このデッキにはまだ問題が登録されていません。問題を追加してください。");
        return;
    }
    const gradable = allQuestions.filter(q => q.format === 'QUIZ_SINGLE' || q.format === 'QUIZ_TEXT');
    if (gradable.length === 0) {
        alert("このテストデッキには、自動採点できる問題（択一選択・文字入力）がありません。問題形式の問題を追加してください。");
        return;
    }

    const items = shuffleArray(gradable).map(card => {
        let options = null;
        if (card.format === 'QUIZ_SINGLE') {
            const correctIdx = Number.isInteger(card.correctIndex) ? card.correctIndex : 0;
            options = shuffleArray((card.options || []).map((text, idx) => ({ text, isCorrect: idx === correctIdx })));
        }
        return { card, options, selectedIdx: null, textAnswer: '' };
    });

    testSession = {
        deckId,
        deckName: deck.name || '名称未設定',
        items,
        index: 0,
        finished: false,
        skipped: allQuestions.length - gradable.length,
        summary: null
    };
    testResultFilter = 'all';
    currentSessionCards = [];
    sessionIndex = 0;
    sessionSeconds = 0;
    stopAllRotatingCorrectEffects();
    document.getElementById('session-deck-title').innerText = `【テスト】${testSession.deckName}`;
    document.getElementById('session-timer').innerText = '00:00';
    setStudyScreenMode('test');
    switchTab('study');
    startSessionTimer();
    renderTestQuestion();
    if (window.lucide) lucide.createIcons();
}

function isTestItemAnswered(item) {
    if (item.card.format === 'QUIZ_SINGLE') return item.selectedIdx !== null;
    return (item.textAnswer || '').trim() !== '';
}

function updateTestProgress() {
    const ts = testSession;
    if (!ts) return;
    const total = ts.items.length;
    const answered = ts.items.filter(isTestItemAnswered).length;
    const progressEl = document.getElementById('session-progress-text');
    if (progressEl) progressEl.innerText = `問題 ${ts.index + 1} / ${total}（回答済み ${answered}）`;
    const summaryEl = document.getElementById('test-answered-summary');
    if (summaryEl) summaryEl.textContent = `回答済み ${answered} / ${total}`;
    renderTestNavigator();
}

function renderTestNavigator() {
    const ts = testSession;
    const nav = document.getElementById('test-navigator');
    if (!ts || !nav) return;
    nav.innerHTML = '';
    ts.items.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const answered = isTestItemAnswered(item);
        btn.className = 'w-8 h-8 rounded-lg text-[11px] font-mono font-bold border transition-all '
            + (answered ? 'bg-amber-500/20 border-amber-500/60 text-amber-500' : 'bg-cyber-bg border-cyber-border text-slate-400 hover:border-amber-400')
            + (idx === ts.index ? ' ring-2 ring-cyber-cyan' : '');
        btn.textContent = String(idx + 1);
        btn.setAttribute('aria-label', `問題${idx + 1}${answered ? '（回答済み）' : '（未回答）'}`);
        btn.addEventListener('click', () => jumpToTestQuestion(idx));
        nav.appendChild(btn);
    });
}

function renderTestQuestion() {
    const ts = testSession;
    if (!ts) return;
    const item = ts.items[ts.index];
    const card = item.card;
    const total = ts.items.length;

    document.getElementById('test-question-number').textContent = `Q${ts.index + 1} / ${total}`;
    document.getElementById('test-question-text').textContent = card.prompt || '';
    document.getElementById('test-type-badge').textContent = card.format === 'QUIZ_SINGLE' ? '択一選択' : '文字入力';

    const optsContainer = document.getElementById('test-options-container');
    const textWrap = document.getElementById('test-text-input-container');
    const inputEl = document.getElementById('test-user-input');
    if (card.format === 'QUIZ_SINGLE') {
        textWrap.classList.add('hidden');
        optsContainer.classList.remove('hidden');
        optsContainer.innerHTML = '';
        item.options.forEach((opt, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const selected = item.selectedIdx === idx;
            btn.className = selected
                ? 'w-full text-left p-3 rounded-xl bg-amber-500/15 border border-amber-400 ring-2 ring-amber-400/60 text-xs text-white font-mono font-bold transition-all'
                : 'w-full text-left p-3 rounded-xl bg-cyber-bg border border-cyber-border hover:border-amber-400 text-xs text-slate-200 transition-all font-mono';
            btn.setAttribute('aria-pressed', String(selected));
            btn.textContent = `${String.fromCharCode(65 + idx)}. ${opt.text}`;
            btn.addEventListener('click', () => selectTestOption(idx));
            optsContainer.appendChild(btn);
        });
    } else {
        optsContainer.classList.add('hidden');
        optsContainer.innerHTML = '';
        textWrap.classList.remove('hidden');
        if (inputEl) inputEl.value = item.textAnswer || '';
    }

    const prevBtn = document.getElementById('test-prev-btn');
    const nextBtn = document.getElementById('test-next-btn');
    if (prevBtn) prevBtn.disabled = ts.index === 0;
    if (nextBtn) nextBtn.textContent = ts.index === total - 1 ? '採点する ✔' : '次の問題 →';
    updateTestProgress();
}

function selectTestOption(idx) {
    const ts = testSession;
    if (!ts || ts.finished) return;
    ts.items[ts.index].selectedIdx = idx;
    renderTestQuestion();
}

function onTestTextInput(value) {
    const ts = testSession;
    if (!ts || ts.finished) return;
    ts.items[ts.index].textAnswer = value;
    updateTestProgress();
}

function onTestTextKeydown(e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const ts = testSession;
    if (ts && ts.index < ts.items.length - 1) goTestQuestion(1);
}

function goTestQuestion(delta) {
    const ts = testSession;
    if (!ts || ts.finished) return;
    jumpToTestQuestion(ts.index + delta);
}

function jumpToTestQuestion(idx) {
    const ts = testSession;
    if (!ts || ts.finished) return;
    if (idx < 0 || idx >= ts.items.length) return;
    ts.index = idx;
    renderTestQuestion();
}

function onTestNextClick() {
    const ts = testSession;
    if (!ts || ts.finished) return;
    if (ts.index === ts.items.length - 1) requestTestGrading();
    else goTestQuestion(1);
}

function requestTestGrading() {
    const ts = testSession;
    if (!ts || ts.finished) return;
    const unanswered = ts.items.filter(item => !isTestItemAnswered(item)).length;
    const message = unanswered > 0
        ? `未回答の問題が ${unanswered} 問あります。未回答は不正解として採点します。\n採点しますか？（採点後は答えを変更できません）`
        : '採点しますか？（採点後は答えを変更できません）';
    if (!confirm(message)) return;
    gradeTestSession();
}

function isTestItemCorrect(item) {
    if (!isTestItemAnswered(item)) return false;
    if (item.card.format === 'QUIZ_SINGLE') {
        const chosen = item.options[item.selectedIdx];
        return !!(chosen && chosen.isCorrect);
    }
    return (item.textAnswer || '').trim().toLowerCase() === (item.card.textCorrect || '').trim().toLowerCase();
}

function gradeTestSession() {
    const ts = testSession;
    if (!ts || ts.finished) return;
    ts.finished = true;
    stopSessionTimer();

    let correct = 0;
    ts.items.forEach(item => {
        item.isCorrect = isTestItemCorrect(item);
        if (item.isCorrect) correct++;
        // 学習記録（連続日数・日別学習数・正答率）には反映する。復習スケジュール(SRS)は変更しない。
        recordAnswerMetrics(item.isCorrect, item.card);
    });
    const total = ts.items.length;
    const percent = total > 0 ? Math.round((correct / total) * 100) : 0;

    const deck = (state.decks || []).find(d => d.id === ts.deckId);
    let prev = null;
    if (deck) {
        if (!Array.isArray(deck.testHistory)) deck.testHistory = [];
        prev = deck.testHistory.length ? deck.testHistory[deck.testHistory.length - 1] : null;
        deck.testHistory.push({ date: getLocalDateStr(), percent, correct, total, seconds: sessionSeconds });
        if (deck.testHistory.length > 30) deck.testHistory.shift();
    }
    const best = deck ? deck.testHistory.reduce((m, r) => Math.max(m, Number(r.percent) || 0), 0) : percent;
    ts.summary = { correct, total, percent, seconds: sessionSeconds, prev, best };
    saveState();
    renderTestResult();
}

function formatTestDuration(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const sec = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function setTestResultFilter(filter) {
    testResultFilter = filter === 'wrong' ? 'wrong' : 'all';
    renderTestResult();
}

function renderTestResult() {
    const ts = testSession;
    const container = document.getElementById('test-result-container');
    if (!ts || !ts.summary || !container) return;
    const { correct, total, percent, seconds, prev, best } = ts.summary;

    document.getElementById('test-study-container').classList.add('hidden');
    container.classList.remove('hidden');
    const progressEl = document.getElementById('session-progress-text');
    if (progressEl) progressEl.innerText = '採点結果';

    const tone = percent >= 80
        ? { text: 'text-emerald-500', bar: 'bg-emerald-500', border: 'border-emerald-500/40' }
        : percent >= 60
            ? { text: 'text-amber-500', bar: 'bg-amber-500', border: 'border-amber-500/40' }
            : { text: 'text-red-500', bar: 'bg-red-500', border: 'border-red-500/40' };
    const message = percent === 100 ? 'パーフェクト！'
        : percent >= 80 ? 'よくできました！'
        : percent >= 60 ? 'あと一歩です！'
        : '間違えた問題を見直して、もう一度挑戦しましょう。';
    let diffHtml = '';
    if (prev && Number.isFinite(Number(prev.percent))) {
        const diff = percent - Number(prev.percent);
        const sign = diff > 0 ? '+' : '';
        diffHtml = `<span>前回 ${escapeHTML(String(prev.percent))}%（${sign}${diff}pt）</span>`;
    }

    const wrongCount = total - correct;
    const rows = ts.items.map((item, idx) => ({ item, idx }))
        .filter(({ item }) => testResultFilter === 'all' || !item.isCorrect)
        .map(({ item, idx }) => {
            const card = item.card;
            let yourAnswer, correctAnswer;
            if (card.format === 'QUIZ_SINGLE') {
                yourAnswer = item.selectedIdx === null ? '未回答' : (item.options[item.selectedIdx] || {}).text;
                const c = item.options.find(o => o.isCorrect);
                correctAnswer = c ? c.text : '';
            } else {
                yourAnswer = (item.textAnswer || '').trim() || '未回答';
                correctAnswer = card.textCorrect || '';
            }
            const explanation = (card.explanation || '').trim();
            const mark = item.isCorrect
                ? '<span class="shrink-0 w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-500 text-xs font-bold flex items-center justify-center">○</span>'
                : '<span class="shrink-0 w-6 h-6 rounded-full bg-red-500/20 text-red-500 text-xs font-bold flex items-center justify-center">×</span>';
            return `
            <div class="p-3.5 rounded-xl bg-cyber-surface border ${item.isCorrect ? 'border-cyber-border' : 'border-red-500/40'} space-y-2">
                <div class="flex items-start gap-2.5">
                    ${mark}
                    <div class="min-w-0 flex-1">
                        <div class="text-[10px] font-mono text-slate-500">Q${idx + 1}</div>
                        <div class="text-xs font-bold text-white leading-relaxed whitespace-pre-wrap">${escapeHTML(card.prompt || '')}</div>
                    </div>
                </div>
                <div class="pl-8 space-y-1 text-[11px] font-mono">
                    <div class="${item.isCorrect ? 'text-emerald-400' : 'text-red-400'}">あなたの答え: ${escapeHTML(String(yourAnswer || ''))}</div>
                    ${item.isCorrect ? '' : `<div class="text-cyber-cyan">正解: ${escapeHTML(String(correctAnswer))}</div>`}
                    ${explanation ? `<div class="text-slate-400 whitespace-pre-wrap font-sans leading-relaxed pt-1">解説: ${escapeHTML(explanation)}</div>` : ''}
                </div>
            </div>`;
        }).join('');
    const emptyRows = rows
        ? ''
        : '<div class="text-xs text-slate-400 text-center p-6 rounded-xl border border-dashed border-cyber-border">間違えた問題はありません 🎉</div>';

    const filterBtn = (key, label) => `<button type="button" onclick="setTestResultFilter('${key}')" class="px-2.5 py-1 rounded-md border text-[11px] font-mono font-bold transition-all ${testResultFilter === key ? 'border-amber-400 bg-amber-400/20 text-amber-500' : 'border-cyber-border bg-cyber-bg text-slate-300 hover:border-amber-400'}">${label}</button>`;

    container.innerHTML = `
        <div class="glass-panel-glow rounded-2xl p-6 sm:p-8 space-y-5 border-2 ${tone.border} text-center">
            <div class="text-[11px] font-mono text-slate-400">${escapeHTML(ts.deckName)} ／ テスト結果</div>
            <div class="text-6xl sm:text-7xl font-black font-mono ${tone.text}">${percent}<span class="text-3xl sm:text-4xl">%</span></div>
            <div class="h-2.5 w-full rounded-full bg-cyber-bg border border-cyber-border overflow-hidden" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
                <div class="h-full ${tone.bar}" style="width:${percent}%"></div>
            </div>
            <div class="text-sm font-bold text-white">${message}</div>
            <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400">
                <span>${correct} / ${total} 問正解</span>
                <span>所要時間 ${formatTestDuration(seconds)}</span>
                <span>最高 ${best}%</span>
                ${diffHtml}
            </div>
            ${ts.skipped > 0 ? `<div class="text-[11px] text-slate-500">※ カード形式の問題 ${ts.skipped} 問は自動採点できないため、テストから除外しました。</div>` : ''}
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
                <button type="button" onclick="startTestSession('${escapeHTML(ts.deckId)}')" class="px-5 py-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs font-bold rounded-xl transition-all"><span class="text-white">もう一度テストする</span></button>
                <button type="button" onclick="switchTab('dashboard')" class="px-5 py-2.5 bg-cyber-surface hover:bg-cyber-card border border-cyber-border text-slate-200 text-xs font-bold rounded-xl transition-all">ダッシュボードへ戻る</button>
            </div>
        </div>
        <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
                <h4 class="text-sm font-bold text-white">問題ごとの結果</h4>
                <div class="flex items-center gap-1.5">
                    ${filterBtn('all', `すべて ${total}`)}
                    ${filterBtn('wrong', `不正解のみ ${wrongCount}`)}
                </div>
            </div>
            ${rows}${emptyRows}
        </div>`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.lucide) lucide.createIcons();
}

function showReviewCompleteModal(message) {
    const msgEl = document.getElementById('review-complete-message');
    if (msgEl) msgEl.textContent = message;
    openModal('modal-review-complete');
    if (window.lucide) lucide.createIcons();
    const okBtn = document.getElementById('review-complete-ok-btn');
    if (okBtn) okBtn.focus();
}

function syncDueOnlyToggleUI() {
    const btn = document.getElementById('due-only-toggle-btn');
    const label = document.getElementById('due-only-toggle-state');
    if (btn) {
        btn.dataset.enabled = String(dueOnlyStudyEnabled);
        btn.setAttribute('aria-checked', String(dueOnlyStudyEnabled));
    }
    if (label) label.textContent = dueOnlyStudyEnabled ? 'ON' : 'OFF';
}

function toggleDueOnlyStudy() {
    dueOnlyStudyEnabled = !dueOnlyStudyEnabled;
    savePreferences();
    syncDueOnlyToggleUI();
}

function startQuickReview() { startSession('ALL'); }

function startSessionTimer() {
    stopSessionTimer();
    sessionTimerInterval = setInterval(() => {
        sessionSeconds++;
        const mins = String(Math.floor(sessionSeconds / 60)).padStart(2, '0');
        const secs = String(sessionSeconds % 60).padStart(2, '0');
        document.getElementById('session-timer').innerText = `${mins}:${secs}`;
    }, 1000);
}

function loadCurrentStudyCard() {
    hideFinalCorrectResultImmediate();
    if (sessionIndex >= currentSessionCards.length) {
        stopSessionTimer();
        saveState();
        switchTab('dashboard');
        return;
    }

    const card = currentSessionCards[sessionIndex];
    document.getElementById('session-progress-text').innerText = `カード ${sessionIndex + 1} / ${currentSessionCards.length}`;

    cardFlipped = false;
    hasAnsweredCurrentQuestion = false;
    hasCorrectlyAnsweredCurrentQuestion = false;
    resetKakomonCorrectEffect();
    document.getElementById('flashcard-inner').classList.remove('rotate-y-180');
    document.getElementById('card-action-buttons').classList.add('hidden');

    if (card.format === 'CARD') {
        document.getElementById('card-study-container').classList.remove('hidden');
        document.getElementById('quiz-study-container').classList.add('hidden');
        document.getElementById('card-front-text').innerText = card.front;
        document.getElementById('card-back-text').innerText = card.back;
        document.getElementById('card-explanation-text').innerText = card.explanation || '';
        document.getElementById('card-next-interval-label').innerText = `段階昇格 (${formatSrsDays(getNextSrsIntervalDays(card.stage || 0))})`;
    } else {
        document.getElementById('card-study-container').classList.add('hidden');
        document.getElementById('quiz-study-container').classList.remove('hidden');
        document.getElementById('quiz-question-text').innerText = card.prompt || '';
        document.getElementById('quiz-feedback-box').classList.add('hidden');

        if (card.format === 'QUIZ_SINGLE') {
            document.getElementById('quiz-type-badge').innerText = '4択演習';
            document.getElementById('quiz-options-container').classList.remove('hidden');
            document.getElementById('quiz-text-input-container').classList.add('hidden');
            const optsContainer = document.getElementById('quiz-options-container');
            optsContainer.innerHTML = '';

            const correctIdx = Number.isInteger(card.correctIndex) ? card.correctIndex : 0;
            const shuffled = (card.options || []).map((opt, idx) => ({
                text: opt,
                isCorrect: idx === correctIdx
            }));
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            currentSessionOptions = shuffled;
            currentSessionCorrectOptionIdx = Math.max(shuffled.findIndex(o => o.isCorrect), 0);

            shuffled.forEach((optObj, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'w-full text-left p-3 rounded-xl bg-cyber-bg border border-cyber-border hover:border-cyber-cyan text-xs text-slate-200 transition-all font-mono';
                btn.textContent = `${String.fromCharCode(65 + idx)}. ${optObj.text}`;
                btn.addEventListener('click', () => submitQuizOption(idx));
                optsContainer.appendChild(btn);
            });
        } else if (card.format === 'QUIZ_TEXT') {
            document.getElementById('quiz-type-badge').innerText = '文字入力';
            document.getElementById('quiz-options-container').classList.add('hidden');
            document.getElementById('quiz-text-input-container').classList.remove('hidden');
            const inputEl = document.getElementById('quiz-user-input');
            if (inputEl) {
                inputEl.value = '';
                inputEl.disabled = false;
                inputEl.classList.remove('opacity-70', 'cursor-not-allowed');
            }
            const submitBtn = document.getElementById('quiz-text-submit-btn');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
            }
        }
    }
    renderNoteHistory(card);
    clearCanvas();
}

function flipCard() {
    if (cardFlipped) return;
    cardFlipped = true;
    document.getElementById('flashcard-inner').classList.add('rotate-y-180');
    document.getElementById('card-action-buttons').classList.remove('hidden');
}

function recordAnswerMetrics(isCorrect, card = null) {
    state.todayCount = (state.todayCount || 0) + 1;
    state.totalAnswered = (Number(state.totalAnswered) || 0) + 1;
    if (isCorrect) {
        state.totalCorrect = (Number(state.totalCorrect) || 0) + 1;
    }
    recordDailyAnswers(1);
    if (card) recordStudyDetail(card, isCorrect, true);
    updateStreakOnAnswer();
}

function handleCardAnswer(isCorrect) {
    if (isAnsweringLocked) return;
    isAnsweringLocked = true;

    const card = currentSessionCards[sessionIndex];
    recordAnswerMetrics(isCorrect, card);
    updateCardSrs(card, isCorrect);
    saveState();

    if (isCorrect) {
        const finishCorrectCard = (displayMs) => {
            showFinalCorrectResult(displayMs);
            window.setTimeout(() => {
                saveTextNoteToCard();
                sessionIndex++;
                loadCurrentStudyCard();
                isAnsweringLocked = false;
            }, (pachinkoSwitchEnabled ? 0 : displayMs) + 50);
        };
        if (pachinkoSwitchEnabled) {
            playPachinkoEffect(true, () => finishCorrectCard(1700));
        } else if (dopagakiSwitchEnabled) {
            playRotatingCorrectEffect(() => finishCorrectCard(1700));
        } else {
            playKakomonCorrectEffect();
            finishCorrectCard(1300);
        }
    } else {
        const advanceIncorrectCard = () => {
            showFinalIncorrectResult(1250);
            window.setTimeout(() => {
                saveTextNoteToCard();
                sessionIndex++;
                loadCurrentStudyCard();
                isAnsweringLocked = false;
            }, pachinkoSwitchEnabled ? 50 : 1300);
        };
        if (pachinkoSwitchEnabled) {
            playPachinkoEffect(false, advanceIncorrectCard);
        } else {
            if (dopagakiSwitchEnabled) playExplosionImpact();
            saveTextNoteToCard();
            sessionIndex++;
            loadCurrentStudyCard();
            isAnsweringLocked = false;
        }
    }
}

function submitQuizOption(selectedIdx) {
    if (isAnsweringLocked || hasAnsweredCurrentQuestion) return;
    hasAnsweredCurrentQuestion = true;
    isAnsweringLocked = true;

    const optsContainer = document.getElementById('quiz-options-container');
    if (optsContainer) {
        optsContainer.querySelectorAll('button').forEach((btn, idx) => {
            btn.disabled = true;
            btn.classList.add('opacity-60', 'cursor-not-allowed');
            if (idx === selectedIdx) {
                btn.classList.add('ring-2', 'ring-cyber-cyan');
            }
        });
    }

    const card = currentSessionCards[sessionIndex];
    const isCorrect = selectedIdx === currentSessionCorrectOptionIdx;
    const correctText = currentSessionOptions[currentSessionCorrectOptionIdx]
        ? currentSessionOptions[currentSessionCorrectOptionIdx].text
        : '';
    recordAnswerMetrics(isCorrect, card);
    updateCardSrs(card, isCorrect);
    saveState();
    showQuizFeedback(isCorrect, correctText);
}

function submitQuizTextInput() {
    if (isAnsweringLocked || hasAnsweredCurrentQuestion) return;

    const inputEl = document.getElementById('quiz-user-input');
    const val = (inputEl ? inputEl.value : '').trim();
    if (!val) {
        if (inputEl) inputEl.focus();
        return;
    }

    hasAnsweredCurrentQuestion = true;
    isAnsweringLocked = true;

    const submitBtn = document.getElementById('quiz-text-submit-btn');
    if (inputEl) {
        inputEl.disabled = true;
        inputEl.classList.add('opacity-70', 'cursor-not-allowed');
    }
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-50', 'cursor-not-allowed', 'pointer-events-none');
    }

    const card = currentSessionCards[sessionIndex];
    const isCorrect = val.toLowerCase() === (card.textCorrect || '').trim().toLowerCase();
    recordAnswerMetrics(isCorrect, card);
    updateCardSrs(card, isCorrect);
    saveState();
    showQuizFeedback(isCorrect, card.textCorrect);
}

let finalCorrectFadeTimer = null;
let finalCorrectHideTimer = null;

function hideFinalCorrectResultImmediate() {
    clearTimeout(finalCorrectFadeTimer);
    clearTimeout(finalCorrectHideTimer);
    finalCorrectFadeTimer = null;
    finalCorrectHideTimer = null;
    const current = document.getElementById('quiz-final-correct-overlay');
    if (current) {
        current.classList.remove('is-visible', 'is-leaving');
        current.classList.add('hidden');
        current.style.display = 'none';
    }
}

// 演出終了後、画面中央（演出が表示されていた位置）に洗練された「正解」を表示する
function showFinalCorrectResult(duration = 1700) {
    hideFinalCorrectResultImmediate();
    if (pachinkoSwitchEnabled) {
        // パチンコ演出ON時は演出自体が結果表示なので、従来の「正解！」バッジは出さない
        const rb = document.getElementById('quiz-result-badge');
        if (rb) { rb.className = 'font-bold text-base text-emerald-400 flex items-center gap-2'; rb.innerHTML = '<i data-lucide="check-circle-2" class="w-5 h-5"></i> 正解！'; if (window.lucide) lucide.createIcons(); }
        return;
    }

    let overlay = document.getElementById('quiz-final-correct-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'quiz-final-correct-overlay';
        overlay.setAttribute('aria-live', 'polite');
        document.body.appendChild(overlay);
    }
    // 正解表示は常に「バッジ」型（04 — バッジ）
    overlay.classList.add('is-badge');
    overlay.innerHTML = '<div class="final-correct-stage"><div class="final-correct-badge">✓ 正解！</div></div>';

    overlay.classList.remove('hidden', 'is-leaving');
    overlay.style.display = 'flex';
    requestAnimationFrame(() => {
        overlay.classList.add('is-visible');
    });

    const resultBadge = document.getElementById('quiz-result-badge');
    if (resultBadge) {
        resultBadge.className = 'font-bold text-base text-emerald-400 flex items-center gap-2';
        resultBadge.innerHTML = '<i data-lucide="check-circle-2" class="w-5 h-5"></i> 正解！';
        if (window.lucide) lucide.createIcons();
    }

    const fadeDuration = 340;
    const fadeStart = Math.max(300, duration - fadeDuration);
    finalCorrectFadeTimer = window.setTimeout(() => {
        const current = document.getElementById('quiz-final-correct-overlay');
        if (current) current.classList.add('is-leaving');
    }, fadeStart);

    finalCorrectHideTimer = window.setTimeout(() => {
        hideFinalCorrectResultImmediate();
    }, duration);
}

function showQuizFeedback(isCorrect, correctAnswerText) {
    const feedbackBox = document.getElementById('quiz-feedback-box');
    const resultBadge = document.getElementById('quiz-result-badge');
    document.getElementById('quiz-correct-answer-text').innerText = correctAnswerText;
    // 解説（問題データの explanation）を解説欄に表示。未入力なら欄ごと非表示
    const explanationWrap = document.getElementById('quiz-explanation-wrap');
    const explanationTextEl = document.getElementById('quiz-explanation-text');
    const currentCard = currentSessionCards[sessionIndex];
    const explanationText = currentCard && typeof currentCard.explanation === 'string' ? currentCard.explanation.trim() : '';
    if (explanationTextEl) explanationTextEl.innerText = explanationText;
    if (explanationWrap) explanationWrap.classList.toggle('hidden', !explanationText);
    feedbackBox.classList.remove('hidden');

    if (isCorrect) {
        hasCorrectlyAnsweredCurrentQuestion = true;
        resultBadge.className = 'font-bold text-sm text-emerald-500 flex items-center gap-2';
        resultBadge.innerHTML = `<i data-lucide="check-circle-2" class="w-5 h-5"></i> 正解です！`;
        if (pachinkoSwitchEnabled) {
            playPachinkoEffect(true, () => { showFinalCorrectResult(1700); isAnsweringLocked = false; });
        } else if (dopagakiSwitchEnabled) {
            playRotatingCorrectEffect(() => { isAnsweringLocked = false; showFinalCorrectResult(1700); });
        } else {
            playKakomonCorrectEffect();
            isAnsweringLocked = false;
            showFinalCorrectResult(1300);
        }
    } else {
        resetKakomonCorrectEffect();
        resultBadge.className = 'font-bold text-sm text-red-500 flex items-center gap-2';
        resultBadge.innerHTML = `<i data-lucide="x-circle" class="w-5 h-5"></i> 不正解`;
        if (pachinkoSwitchEnabled) {
            playPachinkoEffect(false, () => { showFinalIncorrectResult(1250); isAnsweringLocked = false; });
        } else {
            if (dopagakiSwitchEnabled) playExplosionImpact();
            showFinalIncorrectResult(1250);
            isAnsweringLocked = false;
        }
    }
    lucide.createIcons();
}

// 不正解時のバッジ演出（incorrect_effect_04 をアプリ用に統合）
let finalIncorrectHideTimer = null;

function hideFinalIncorrectResultImmediate() {
    clearTimeout(finalIncorrectHideTimer);
    finalIncorrectHideTimer = null;
    const overlay = document.getElementById('quiz-final-incorrect-overlay');
    if (overlay) {
        overlay.classList.remove('is-visible', 'is-leaving');
        overlay.classList.add('hidden');
        overlay.style.display = 'none';
    }
}

function showFinalIncorrectResult(duration = 1250) {
    hideFinalIncorrectResultImmediate();
    // 正解表示が残っている場合は重ならないようにする
    if (typeof hideFinalCorrectResultImmediate === 'function') hideFinalCorrectResultImmediate();
    if (pachinkoSwitchEnabled) return; // パチンコ演出ON時は従来の「不正解！」バッジを出さない

    let overlay = document.getElementById('quiz-final-incorrect-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'quiz-final-incorrect-overlay';
        overlay.setAttribute('aria-live', 'assertive');
        document.body.appendChild(overlay);
    }
    overlay.classList.add('is-badge');
    overlay.innerHTML = '<div class="final-incorrect-stage"><div class="final-incorrect-badge">× 不正解！</div></div>';
    overlay.classList.remove('hidden', 'is-leaving');
    overlay.style.display = 'flex';
    requestAnimationFrame(() => overlay.classList.add('is-visible'));

    finalIncorrectHideTimer = window.setTimeout(() => {
        const current = document.getElementById('quiz-final-incorrect-overlay');
        if (!current) return;
        current.classList.add('is-leaving');
        window.setTimeout(() => {
            const latest = document.getElementById('quiz-final-incorrect-overlay');
            if (latest) {
                latest.classList.remove('is-visible', 'is-leaving');
                latest.classList.add('hidden');
                latest.style.display = 'none';
            }
        }, 340);
    }, duration);
}

function overrideQuizCorrect() {
    if (isAnsweringLocked || hasCorrectlyAnsweredCurrentQuestion) return;
    const wasAlreadyAnswered = hasAnsweredCurrentQuestion;
    hasAnsweredCurrentQuestion = true;
    hasCorrectlyAnsweredCurrentQuestion = true;
    isAnsweringLocked = true;

    const card = currentSessionCards[sessionIndex];
    if (wasAlreadyAnswered) {
        state.totalCorrect = (Number(state.totalCorrect) || 0) + 1;
        recordStudyDetail(card, true, false);
    } else {
        recordAnswerMetrics(true, card);
    }
    updateCardSrs(card, true);
    saveState();

    const resultBadge = document.getElementById('quiz-result-badge');
    if (resultBadge) {
        resultBadge.className = 'font-bold text-sm text-emerald-500 flex items-center gap-2';
        resultBadge.innerHTML = `<i data-lucide="check-circle-2" class="w-5 h-5"></i> 自己採点で正解扱い`;
        if (window.lucide) lucide.createIcons();
    }

    if (pachinkoSwitchEnabled) {
        playPachinkoEffect(true, () => { showFinalCorrectResult(1700); isAnsweringLocked = false; });
    } else if (dopagakiSwitchEnabled) {
        playRotatingCorrectEffect(() => {
            showFinalCorrectResult(1700);
            isAnsweringLocked = false;
        });
    } else {
        playKakomonCorrectEffect();
        showFinalCorrectResult(1300);
        isAnsweringLocked = false;
    }
}

function nextStudyCard() {
    const finalBanner = document.getElementById('quiz-final-correct-banner');
    if (finalBanner) finalBanner.classList.add('hidden');
    saveTextNoteToCard();
    sessionIndex++;
    isAnsweringLocked = false;
    loadCurrentStudyCard();
}

// Notes and Canvas
function toggleNoteMode(mode) {
    currentNoteMode = mode;
    if (mode === 'text') {
        document.getElementById('note-text-wrapper').classList.remove('hidden');
        document.getElementById('note-draw-wrapper').classList.add('hidden');
        document.getElementById('btn-clear-canvas').classList.add('hidden');
        document.getElementById('btn-note-text').className = 'px-2.5 py-1 rounded bg-cyber-card border border-cyber-cyan text-cyber-cyan font-mono text-[10px]';
        document.getElementById('btn-note-draw').className = 'px-2.5 py-1 rounded bg-cyber-bg border border-cyber-border text-slate-400 font-mono text-[10px]';
    } else {
        document.getElementById('note-text-wrapper').classList.add('hidden');
        document.getElementById('note-draw-wrapper').classList.remove('hidden');
        document.getElementById('btn-clear-canvas').classList.remove('hidden');
        document.getElementById('btn-note-draw').className = 'px-2.5 py-1 rounded bg-cyber-card border border-cyber-cyan text-cyber-cyan font-mono text-[10px]';
        document.getElementById('btn-note-text').className = 'px-2.5 py-1 rounded bg-cyber-bg border border-cyber-border text-slate-400 font-mono text-[10px]';
    }
}

function renderNoteHistory(card) {
    const list = document.getElementById('note-history-list');
    list.innerHTML = '';
    const notes = card.notes || [];
    if (notes.length === 0) {
        list.innerHTML = `<div class="text-[11px] text-slate-600 italic">履歴はありません</div>`;
        return;
    }
    notes.slice(-3).forEach(note => {
        const item = document.createElement('div');
        item.className = 'p-1.5 bg-cyber-bg/80 border border-cyber-border/40 rounded text-slate-300';
        item.textContent = note;
        list.appendChild(item);
    });
}

function saveTextNoteToCard() {
    const text = (document.getElementById('study-text-note').value || '').trim();
    if (!text || sessionIndex >= currentSessionCards.length) return;
    const card = currentSessionCards[sessionIndex];
    if (!card.notes) card.notes = [];
    card.notes.push(text);
    if (card.notes.length > 3) card.notes.shift();
    document.getElementById('study-text-note').value = '';
    saveState();
}

let canvas, ctx, drawing = false;
function initCanvas() {
    canvas = document.getElementById('scratch-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');

    function getExactCanvasPos(e) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        let clientX = e.clientX;
        let clientY = e.clientY;
        if (e.touches && e.touches.length > 0) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        }
        return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
    }

    function startDraw(e) {
        drawing = true;
        const pos = getExactCanvasPos(e);
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
    }

    function draw(e) {
        if (!drawing) return;
        const pos = getExactCanvasPos(e);
        const isDark = document.documentElement.classList.contains('dark');
        ctx.strokeStyle = isDark ? '#00f0ff' : '#1e293b';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
    }

    function stopDraw() { drawing = false; }

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDraw);
    canvas.addEventListener('mouseleave', stopDraw);
    canvas.addEventListener('touchstart', (e) => { startDraw(e); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { draw(e); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchend', stopDraw);
}

function clearCanvas() {
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// 週次グラフの表示期間を移動（1 = 過去へ、-1 = 最新側へ）
function shiftWeeklyChart(deltaWeeks) {
    const nextOffset = weeklyOffset + deltaWeeks;
    if (nextOffset < 0) return;
    weeklyOffset = nextOffset;
    renderAnalyticsTab();
}

function resetWeeklyChart() {
    weeklyOffset = 0;
    renderAnalyticsTab();
}

function shiftCalendarMonth(deltaMonths) {
    const nextOffset = calendarMonthOffset + deltaMonths;
    if (nextOffset < 0) return;
    calendarMonthOffset = nextOffset;
    renderAnalyticsTab();
}

function resetCalendarMonth() {
    calendarMonthOffset = 0;
    renderAnalyticsTab();
}

// ================= ANALYTICS & ACHIEVEMENTS RENDER (UPDATED) =================
function renderAnalyticsTab() {
    const now = new Date();
    const weekdayNames = ['日', '月', '火', '水', '木', '金', '土'];
    const todayStr = getLocalDateStr(now);

    const logMap = new Map();
    (state.historyLogs || []).forEach(item => {
        if (item && item.date) {
            logMap.set(item.date, (logMap.get(item.date) || 0) + (Number(item.count) || 0));
        }
    });
    if (!logMap.has(todayStr) && (state.todayCount || 0) > 0) {
        logMap.set(todayStr, state.todayCount);
    }

    // 1. weeklyOffset に応じた7日間を算出（0=直近、1=その前の週...）
    const daySpanStart = weeklyOffset * 7 + 6;
    const daySpanEnd = weeklyOffset * 7;
    const last7Days = [];
    for (let offset = daySpanStart; offset >= daySpanEnd; offset--) {
        const d = new Date(now);
        d.setHours(0, 0, 0, 0);
        d.setDate(now.getDate() - offset);
        const dateKey = getLocalDateStr(d);
        const monthDay = `${d.getMonth() + 1}/${d.getDate()}`;
        const dayLabel = weekdayNames[d.getDay()];
        const count = logMap.get(dateKey) || 0;
        last7Days.push({
            dateKey,
            monthDay,
            dayLabel,
            count,
            isToday: offset === 0
        });
    }

    const nextBtn = document.getElementById('btn-weekly-next');
    const resetBtn = document.getElementById('btn-weekly-reset');
    if (nextBtn) nextBtn.disabled = weeklyOffset <= 0;
    if (resetBtn) resetBtn.classList.toggle('hidden', weeklyOffset === 0);

    const rangeLabelEl = document.getElementById('weekly-range-label');
    if (rangeLabelEl && last7Days.length === 7) {
        const first = last7Days[0];
        const last = last7Days[6];
        const weekTag = weeklyOffset === 0 ? '直近7日間' : `${weeklyOffset}週間前`;
        rangeLabelEl.innerText = `${first.monthDay}(${first.dayLabel}) 〜 ${last.monthDay}(${last.dayLabel}) [${weekTag}]`;
    }

    const weeklyBars = document.getElementById('weekly-answer-bars');
    const yAxisEl = document.getElementById('weekly-y-axis');
    const totalLabel = document.getElementById('weekly-total-count');
    weeklyBars.innerHTML = '';
    yAxisEl.innerHTML = '';

    const counts = last7Days.map(d => d.count);
    const totalSum = counts.reduce((a, b) => a + b, 0);
    if (totalLabel) totalLabel.innerText = totalSum;

    const rawMax = Math.max(...counts, 12);
    const maxVal = Math.max(Math.ceil(rawMax / 6) * 6, 12);
    const tickHigh = maxVal;
    const tickMidHigh = Math.round((maxVal * 2) / 3);
    const tickMidLow = Math.round(maxVal / 3);

    yAxisEl.innerHTML = `
        <span class="leading-none">${tickHigh}問</span>
        <span class="leading-none">${tickMidHigh}問</span>
        <span class="leading-none">${tickMidLow}問</span>
        <span class="leading-none">0問</span>
    `;

    last7Days.forEach((item) => {
        const heightPercent = item.count > 0 ? Math.max(Math.min(Math.round((item.count / maxVal) * 100), 100), 6) : 0;
        const barGradient = item.isToday
            ? 'weekly-bar-today'
            : 'weekly-bar-default';
        const dayColor = item.dayLabel === '日'
            ? 'text-rose-400'
            : (item.dayLabel === '土' ? 'text-sky-400' : 'text-slate-200');

        weeklyBars.innerHTML += `
            <div title="${item.monthDay}(${item.dayLabel}): ${item.count}問" class="flex-1 flex flex-col items-center h-full justify-end group">
                <div class="text-[11px] text-cyber-cyan font-mono font-bold mb-1 transition-transform group-hover:scale-110">${item.count}問</div>
                <div class="w-full max-w-[44px] flex-1 flex items-end justify-center">
                    <div class="w-full ${barGradient} rounded-t-md transition-all duration-300 group-hover:brightness-125" style="height: ${heightPercent}%;"></div>
                </div>
                <div class="mt-1.5 flex flex-col items-center leading-tight">
                    <span class="text-xs font-mono font-bold ${dayColor}">${item.dayLabel}</span>
                    <span class="text-[10px] font-mono text-slate-400">${item.monthDay}</span>
                </div>
            </div>
        `;
    });

    // 2. カレンダー形式ヒートマップ（月移動対応・クリックで日別学習内容を表示）
    const targetMonthDate = new Date(now.getFullYear(), now.getMonth() - calendarMonthOffset, 1);
    const year = targetMonthDate.getFullYear();
    const monthIndex = targetMonthDate.getMonth(); // 0-11
    const firstDayOfMonth = new Date(year, monthIndex, 1).getDay(); // 0(日)〜6(土)
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const calNextBtn = document.getElementById('btn-calendar-next');
    const calResetBtn = document.getElementById('btn-calendar-reset');
    if (calNextBtn) calNextBtn.disabled = calendarMonthOffset <= 0;
    if (calResetBtn) calResetBtn.classList.toggle('hidden', calendarMonthOffset === 0);

    const monthTitleEl = document.getElementById('calendar-month-title');
    if (monthTitleEl) {
        monthTitleEl.innerHTML = `<i data-lucide="calendar" class="w-4 h-4 text-emerald-400"></i> カレンダー形式ヒートマップ（${year}年${monthIndex + 1}月）`;
    }

    const calendarGrid = document.getElementById('calendar-heatmap-grid');
    calendarGrid.innerHTML = '';

    const headerDays = [
        { label: '日', cls: 'cal-header-sun' },
        { label: '月', cls: 'cal-header-weekday' },
        { label: '火', cls: 'cal-header-weekday' },
        { label: '水', cls: 'cal-header-weekday' },
        { label: '木', cls: 'cal-header-weekday' },
        { label: '金', cls: 'cal-header-weekday' },
        { label: '土', cls: 'cal-header-sat' }
    ];
    headerDays.forEach(d => {
        calendarGrid.innerHTML += `<div class="text-xs font-mono font-bold py-1.5 rounded-md border ${d.cls}">${d.label}</div>`;
    });

    for (let empty = 0; empty < firstDayOfMonth; empty++) {
        calendarGrid.innerHTML += `<div class="h-16 sm:h-20 rounded-xl cal-cell-empty"></div>`;
    }

    // 連続ストリーク対象の日付セットを算出（月またぎにも対応）
    const streakDateKeys = new Set();
    const streakDaysCount = Math.max(Number(state.streak) || 0, 0);
    if (streakDaysCount > 0) {
        const todayStudied = (logMap.get(todayStr) || 0) > 0;
        const startOffset = todayStudied ? 0 : 1;
        for (let i = 0; i < streakDaysCount; i++) {
            const sd = new Date(now);
            sd.setHours(0, 0, 0, 0);
            sd.setDate(sd.getDate() - (startOffset + i));
            const sKey = getLocalDateStr(sd);
            if ((logMap.get(sKey) || 0) > 0) {
                streakDateKeys.add(sKey);
            }
        }
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const cellDate = new Date(year, monthIndex, day);
        const cellKey = getLocalDateStr(cellDate);
        const count = logMap.get(cellKey) || 0;

        const isToday = cellKey === todayStr;
        const isStreakActive = streakDateKeys.has(cellKey) && count > 0;
        const isStudied = count > 0;

        let cellStyle = 'cal-cell-none';
        if (isToday) {
            cellStyle = 'cal-cell-today';
        } else if (isStreakActive) {
            cellStyle = 'cal-cell-streak';
        } else if (isStudied) {
            cellStyle = 'cal-cell-studied';
        }

        let centerContent = '';
        if (isStreakActive) {
            centerContent = `
                <div class="my-auto flex flex-col items-center justify-center">
                    <i data-lucide="flame" class="w-7 h-7 sm:w-8 sm:h-8 text-amber-400 fill-orange-500 animate-flame-burn"></i>
                </div>
                <span class="text-[10px] font-mono cal-pill-streak font-extrabold leading-none">${count}問</span>
            `;
        } else if (isStudied) {
            centerContent = `
                <div class="my-auto flex items-center justify-center">
                    <span class="px-1.5 py-0.5 rounded cal-pill-studied text-[10px] sm:text-xs font-mono font-bold">${count}問</span>
                </div>
            `;
        } else {
            centerContent = `<div class="my-auto text-[10px] opacity-60 font-mono">-</div>`;
        }

        calendarGrid.innerHTML += `
            <button type="button" onclick="openCalendarDayModal('${cellKey}')" title="${year}年${monthIndex + 1}月${day}日: ${count}問解答（クリックで詳細）" class="h-16 sm:h-20 p-1.5 rounded-xl ${cellStyle} flex flex-col justify-between items-center relative transition-all hover:scale-105 hover:z-10 cursor-pointer">
                <div class="w-full flex items-center justify-between px-0.5">
                    <span class="text-[11px] sm:text-xs font-mono font-bold">${day}</span>
                    ${isToday ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-sky-500 text-white font-extrabold leading-none">今日</span>' : ''}
                </div>
                ${centerContent}
            </button>
        `;
    }

    lucide.createIcons();
}

function openCalendarDayModal(dateKey) {
    const titleEl = document.getElementById('calendar-day-modal-title');
    const summaryEl = document.getElementById('calendar-day-modal-summary');
    const bodyEl = document.getElementById('calendar-day-modal-body');
    const modalEl = document.getElementById('modal-calendar-day');
    if (!titleEl || !summaryEl || !bodyEl || !modalEl) return;

    const parts = String(dateKey || '').split('-').map(Number);
    const weekdayNames = ['日', '月', '火', '水', '木', '金', '土'];
    let formattedDate = dateKey;
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
        const d = new Date(parts[0], parts[1] - 1, parts[2]);
        formattedDate = `${parts[0]}年${parts[1]}月${parts[2]}日 (${weekdayNames[d.getDay()]})`;
    }
    titleEl.textContent = `${formattedDate} の学習記録`;

    const historyEntry = (state.historyLogs || []).find(item => item && item.date === dateKey);
    const historyCount = historyEntry ? (Number(historyEntry.count) || 0) : 0;
    const rawDetails = (state.studyDetailLogs && Array.isArray(state.studyDetailLogs[dateKey]))
        ? state.studyDetailLogs[dateKey]
        : [];

    const detailCountSum = rawDetails.reduce((acc, item) => acc + (Number(item.count) || 0), 0);
    const totalCount = Math.max(historyCount, detailCountSum);

    // デッキごとにグルーピング
    const deckGroups = new Map();
    rawDetails.forEach(item => {
        if (!item) return;
        const liveDeck = (state.decks || []).find(d => d.id === item.deckId);
        const liveQuestion = (state.questions || []).find(q => q.id === item.questionId);
        const deckId = item.deckId || 'unknown';
        const deckName = liveDeck ? (liveDeck.name || '名称未設定') : (item.deckName || '不明なデッキ');
        const qTitle = liveQuestion
            ? (liveQuestion.format === 'CARD' ? (liveQuestion.front || '') : (liveQuestion.prompt || ''))
            : (item.title || '不明な問題');
        const qFormat = liveQuestion ? (liveQuestion.format || 'CARD') : (item.format || 'CARD');

        if (!deckGroups.has(deckId)) {
            deckGroups.set(deckId, { deckName, items: [], totalAttempts: 0, totalCorrect: 0 });
        }
        const group = deckGroups.get(deckId);
        const attempts = Number(item.count) || 0;
        const correct = Number(item.correctCount) || 0;
        group.totalAttempts += attempts;
        group.totalCorrect += correct;
        group.items.push({ title: qTitle, format: qFormat, attempts, correct });
    });

    summaryEl.innerHTML = '';
    const countBadge = document.createElement('span');
    countBadge.className = 'px-2.5 py-1 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/30 text-cyber-cyan font-bold';
    countBadge.textContent = `合計解答数: ${totalCount}問`;
    summaryEl.appendChild(countBadge);

    if (deckGroups.size > 0) {
        const deckBadge = document.createElement('span');
        deckBadge.className = 'px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-400 font-bold';
        deckBadge.textContent = `学習デッキ: ${deckGroups.size}件`;
        summaryEl.appendChild(deckBadge);
    }

    bodyEl.innerHTML = '';
    if (totalCount === 0 && rawDetails.length === 0) {
        const emptyBox = document.createElement('div');
        emptyBox.className = 'p-6 rounded-xl border border-dashed border-cyber-border text-center text-xs text-slate-400 font-mono';
        emptyBox.textContent = 'この日の学習記録はありません。';
        bodyEl.appendChild(emptyBox);
    } else if (deckGroups.size === 0) {
        const legacyBox = document.createElement('div');
        legacyBox.className = 'p-5 rounded-xl bg-cyber-surface border border-cyber-border text-xs text-slate-300 space-y-1';
        legacyBox.innerHTML = `<div class="font-bold text-white">合計 ${totalCount}問 の解答記録があります</div><div class="text-slate-400">※ この記録は詳細履歴の導入前に保存されたため、問題別の内訳はありません。</div>`;
        bodyEl.appendChild(legacyBox);
    } else {
        deckGroups.forEach(group => {
            const cardEl = document.createElement('div');
            cardEl.className = 'rounded-xl border border-cyber-border bg-cyber-surface p-4 space-y-2.5';

            const hdr = document.createElement('div');
            hdr.className = 'flex items-center justify-between gap-2 pb-2 border-b border-cyber-border/50';
            const deckTitle = document.createElement('div');
            deckTitle.className = 'text-sm font-bold text-white flex items-center gap-2 min-w-0';
            deckTitle.innerHTML = '<i data-lucide="layers" class="w-4 h-4 text-cyber-cyan shrink-0"></i>';
            const nameSpan = document.createElement('span');
            nameSpan.className = 'truncate';
            nameSpan.textContent = group.deckName;
            deckTitle.appendChild(nameSpan);

            const deckCount = document.createElement('span');
            deckCount.className = 'text-[11px] font-mono text-cyber-cyan shrink-0';
            deckCount.textContent = `${group.items.length}問 / 計${group.totalAttempts}回`;
            hdr.append(deckTitle, deckCount);
            cardEl.appendChild(hdr);

            const listEl = document.createElement('div');
            listEl.className = 'space-y-1.5';
            group.items.forEach(qItem => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between gap-3 p-2 rounded-lg bg-cyber-bg border border-cyber-border/50 text-xs';

                const left = document.createElement('div');
                left.className = 'flex items-center gap-2 min-w-0';
                const fmtBadge = document.createElement('span');
                fmtBadge.className = 'px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 border ' + (
                    qItem.format === 'CARD'
                        ? 'bg-blue-500/10 text-blue-500 border-blue-500/30'
                        : (qItem.format === 'QUIZ_TEXT'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                            : 'bg-purple-500/10 text-purple-500 border-purple-500/30')
                );
                fmtBadge.textContent = qItem.format === 'CARD' ? 'カード' : (qItem.format === 'QUIZ_TEXT' ? '入力' : '択一');

                const qText = document.createElement('span');
                qText.className = 'text-slate-200 truncate';
                qText.title = qItem.title;
                qText.textContent = qItem.title || '（問題文なし）';
                left.append(fmtBadge, qText);

                const right = document.createElement('span');
                right.className = 'text-[11px] font-mono text-slate-400 shrink-0';
                right.textContent = `${qItem.attempts}回 (正解 ${qItem.correct})`;

                row.append(left, right);
                listEl.appendChild(row);
            });
            cardEl.appendChild(listEl);
            bodyEl.appendChild(cardEl);
        });
    }

    modalEl.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

// CRUD & Modals
function setDeckModalType(type) {
    deckModalType = type === 'test' ? 'test' : 'study';
    const isTest = deckModalType === 'test';
    const base = 'py-2.5 rounded-lg border font-bold font-mono transition-all ';
    const studyBtn = document.getElementById('deck-type-btn-study');
    const testBtn = document.getElementById('deck-type-btn-test');
    if (studyBtn) {
        studyBtn.className = base + (!isTest ? 'border-cyber-cyan bg-cyber-cyan/20 text-cyber-cyan' : 'border-cyber-border bg-cyber-bg text-slate-400');
        studyBtn.setAttribute('aria-checked', String(!isTest));
    }
    if (testBtn) {
        testBtn.className = base + (isTest ? 'border-amber-400 bg-amber-400/20 text-amber-500' : 'border-cyber-border bg-cyber-bg text-slate-400');
        testBtn.setAttribute('aria-checked', String(isTest));
    }
    const descEl = document.getElementById('deck-type-desc');
    if (descEl) descEl.textContent = DECK_TYPE_META[deckModalType].desc;
}

function openDeckModal(deckId = null) {
    editingDeckId = deckId;
    const titleEl = document.getElementById('modal-deck-title-text');
    const nameInput = document.getElementById('deck-name-input');
    const descInput = document.getElementById('deck-desc-input');

    if (deckId) {
        const target = (state.decks || []).find(d => d.id === deckId);
        if (!target) {
            editingDeckId = null;
            alert('編集対象のデッキが見つかりません。');
            return;
        }
        if (titleEl) titleEl.textContent = 'デッキの編集';
        nameInput.value = target.name || '';
        descInput.value = target.desc || '';
        setDeckModalType(getDeckType(target));
    } else {
        if (titleEl) titleEl.textContent = '新規デッキ作成';
        nameInput.value = '';
        descInput.value = '';
        // 絞り込み中ならその種類を初期値にする
        setDeckModalType(manageDeckTypeFilter === 'test' ? 'test' : 'study');
    }
    document.getElementById('modal-deck').classList.remove('hidden');
}

function saveDeck() {
    const name = document.getElementById('deck-name-input').value.trim();
    const desc = document.getElementById('deck-desc-input').value.trim();
    const type = deckModalType === 'test' ? 'test' : 'study';
    if (!name) { alert("デッキ名を入力してください。"); return; }

    if (editingDeckId) {
        const idx = (state.decks || []).findIndex(d => d.id === editingDeckId);
        if (idx >= 0) {
            if (type === 'test') {
                const cardCount = (state.questions || []).filter(q => q.deckId === editingDeckId && q.format === 'CARD').length;
                if (cardCount > 0) {
                    alert(`このデッキにはカード形式の問題が ${cardCount} 問あります。\nテストデッキは自動採点できる問題形式（択一選択・文字入力）のみ対応のため、種類を変更できません。`);
                    return;
                }
            }
            const updated = { ...state.decks[idx], name, desc, type };
            if (type === 'test' && !Array.isArray(updated.testHistory)) updated.testHistory = [];
            state.decks[idx] = updated;
        }
        editingDeckId = null;
    } else {
        const newDeck = { id: 'deck-' + Date.now(), name: name, desc: desc, type, createdAt: getLocalDateStr() };
        if (type === 'test') newDeck.testHistory = [];
        state.decks.push(newDeck);
    }

    saveState();
    closeModal('modal-deck');
    renderDashboard();
    renderCrudTab();
}

function deleteSelectedDeck() {
    if (!selectedDeckIdForManage) return;
    const target = (state.decks || []).find(d => d.id === selectedDeckIdForManage);
    if (!target) return;
    const qCount = (state.questions || []).filter(q => q.deckId === target.id).length;
    if (!confirm(`デッキ「${target.name}」（登録問題 ${qCount} 問）を削除してもよろしいですか？この操作は取り消せません。`)) return;

    state.decks = (state.decks || []).filter(d => d.id !== target.id);
    state.questions = (state.questions || []).filter(q => q.deckId !== target.id);
    selectedDeckIdForManage = null;
    manageDeckScreen = 'list';
    saveState();
    renderCrudTab();
    renderDashboard();
}

function openQuestionModal(questionId = null, presetDeckId = null) {
    editingQuestionId = questionId;
    const availableDecks = Array.isArray(state.decks) ? state.decks : [];
    if (availableDecks.length === 0) {
        editingQuestionId = null;
        alert('先にデッキを作成してください。');
        return;
    }

    const target = questionId ? state.questions.find(q => q.id === questionId) : null;
    if (questionId && !target) {
        editingQuestionId = null;
        alert("編集対象の問題が見つかりません。");
        return;
    }

    const modalTitleText = document.getElementById('modal-question-title-text');

    modalTargetDeckId = (target && target.deckId) || presetDeckId || selectedDeckIdForManage || availableDecks[0].id;
    if (!availableDecks.some(deck => deck.id === modalTargetDeckId)) {
        modalTargetDeckId = availableDecks[0].id;
    }

    const isTestTarget = getDeckType(availableDecks.find(d => d.id === modalTargetDeckId)) === 'test';

    // Reset all fields first to prevent values from a previous modal session leaking in.
    document.getElementById('q-front-input').value = '';
    document.getElementById('q-back-input').value = '';
    document.getElementById('q-prompt-input').value = '';
    renderQuestionOptionInputs(['', ''], 0);




    document.getElementById('opt-text-correct').value = '';
    document.getElementById('q-explanation-input').value = '';

    if (target) {
        if (modalTitleText) modalTitleText.textContent = '問題の編集';
        document.getElementById('q-explanation-input').value = target.explanation || '';
        if (target.format === 'CARD') {
            switchQuestionFormMode('CARD');
            document.getElementById('q-front-input').value = target.front || '';
            document.getElementById('q-back-input').value = target.back || '';
        } else {
            switchQuestionFormMode('QUIZ');
            document.getElementById('q-quiz-type-select').value = target.format;
            toggleQuizOptionInputs();
            document.getElementById('q-prompt-input').value = target.prompt || '';
            if (target.format === 'QUIZ_SINGLE') {
                const opts = Array.isArray(target.options) ? target.options : ['', ''];
                const correctIdx = Number.isInteger(target.correctIndex) ? target.correctIndex : 0;
                renderQuestionOptionInputs(opts, correctIdx);
            } else {
                document.getElementById('opt-text-correct').value = target.textCorrect || '';
            }
        }
    } else {
        if (modalTitleText) modalTitleText.textContent = '問題の新規登録';
        switchQuestionFormMode(isTestTarget ? 'QUIZ' : 'CARD');
    }
    // テストデッキはカード形式を選べない（自動採点できないため）
    const cardModeBtn = document.getElementById('btn-mode-card');
    if (cardModeBtn) {
        const lockCard = isTestTarget && !(target && target.format === 'CARD');
        cardModeBtn.disabled = lockCard;
        cardModeBtn.classList.toggle('opacity-40', lockCard);
        cardModeBtn.classList.toggle('cursor-not-allowed', lockCard);
    }
    const testNote = document.getElementById('q-test-deck-note');
    if (testNote) testNote.classList.toggle('hidden', !isTestTarget);
    document.getElementById('modal-question').classList.remove('hidden');
    lucide.createIcons();
}

function switchQuestionFormMode(mode) {
    modalQuestionMode = mode;
    if (mode === 'CARD') {
        document.getElementById('form-fields-card').classList.remove('hidden');
        document.getElementById('form-fields-quiz').classList.add('hidden');
        document.getElementById('btn-mode-card').className = 'py-2 rounded-lg border border-cyber-cyan bg-cyber-cyan/20 text-cyber-cyan font-bold font-mono';
        document.getElementById('btn-mode-quiz').className = 'py-2 rounded-lg border border-cyber-border bg-cyber-bg text-slate-400 font-mono';
    } else {
        document.getElementById('form-fields-card').classList.add('hidden');
        document.getElementById('form-fields-quiz').classList.remove('hidden');
        document.getElementById('btn-mode-quiz').className = 'py-2 rounded-lg border border-purple-500 bg-purple-500/20 text-purple-400 font-bold font-mono';
        document.getElementById('btn-mode-card').className = 'py-2 rounded-lg border border-cyber-border bg-cyber-bg text-slate-400 font-mono';
    }
}

function renderQuestionOptionInputs(options = ['', ''], correctIndex = 0) {
    const list = document.getElementById('question-option-list');
    if (!list) return;
    const values = Array.isArray(options) && options.length ? options.slice(0, 10) : ['', ''];
    while (values.length < 2) values.push('');
    const selected = Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex < values.length ? correctIndex : 0;
    list.innerHTML = '';

    values.forEach((value, index) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-2';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'question-correct-option';
        radio.value = String(index);
        radio.checked = index === selected;
        radio.title = 'この選択肢を正解にする';
        radio.className = 'w-4 h-4 accent-emerald-500 shrink-0';
        const label = document.createElement('span');
        label.className = 'w-6 text-xs font-mono text-slate-400 shrink-0';
        label.textContent = String.fromCharCode(65 + index);
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'question-option-value min-w-0 flex-1 bg-cyber-bg border border-cyber-border rounded-lg p-2 text-white text-xs';
        input.placeholder = `選択肢 ${String.fromCharCode(65 + index)}`;
        input.value = value == null ? '' : String(value);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'px-2 py-2 rounded-lg border border-red-500/40 text-red-400 text-xs hover:bg-red-500/10 disabled:opacity-30';
        remove.textContent = '削除';
        remove.disabled = values.length <= 2;
        remove.addEventListener('click', () => removeQuestionOption(index));
        row.append(radio, label, input, remove);
        list.appendChild(row);
    });

    const addButton = document.querySelector('#quiz-options-inputs button[onclick="addQuestionOption()"]');
    if (addButton) addButton.disabled = values.length >= 10;
    if (addButton) addButton.classList.toggle('opacity-40', values.length >= 10);
}

function getQuestionOptionEditorValues() {
    const list = document.getElementById('question-option-list');
    if (!list) return { options: [], correctIndex: 0 };
    const rows = Array.from(list.children);
    const options = rows.map(row => row.querySelector('.question-option-value').value.trim());
    const checked = list.querySelector('input[name="question-correct-option"]:checked');
    return { options, correctIndex: checked ? Number(checked.value) : 0 };
}

function addQuestionOption() {
    const { options, correctIndex } = getQuestionOptionEditorValues();
    if (options.length >= 10) return;
    options.push('');
    renderQuestionOptionInputs(options, correctIndex);
}

function removeQuestionOption(index) {
    const { options, correctIndex } = getQuestionOptionEditorValues();
    if (options.length <= 2 || index < 0 || index >= options.length) return;
    options.splice(index, 1);
    const nextCorrect = correctIndex === index
        ? 0
        : (correctIndex > index ? correctIndex - 1 : correctIndex);
    renderQuestionOptionInputs(options, nextCorrect);
}

function toggleQuizOptionInputs() {
    const type = document.getElementById('q-quiz-type-select').value;
    if (type === 'QUIZ_SINGLE') {
        document.getElementById('quiz-options-inputs').classList.remove('hidden');
        document.getElementById('quiz-text-answer-input').classList.add('hidden');
    } else {
        document.getElementById('quiz-options-inputs').classList.add('hidden');
        document.getElementById('quiz-text-answer-input').classList.remove('hidden');
    }
}

function saveQuestion() {
    const deckId = modalTargetDeckId || selectedDeckIdForManage || (state.decks[0] && state.decks[0].id);
    const explanation = document.getElementById('q-explanation-input').value.trim();
    if (!deckId) { alert("所属デッキが見つかりません。"); return; }

    const existingIndex = editingQuestionId
        ? state.questions.findIndex(q => q.id === editingQuestionId)
        : -1;
    const existingItem = existingIndex >= 0 ? state.questions[existingIndex] : null;
    if (editingQuestionId && !existingItem) {
        alert("編集対象の問題が見つかりません。");
        editingQuestionId = null;
        return;
    }

    let updatedQ = {
        id: existingItem ? existingItem.id : ('q-' + Date.now()),
        deckId,
        explanation,
        stage: existingItem ? (existingItem.stage ?? 0) : 0,
        due: existingItem ? (existingItem.due || getLocalDateStr()) : getLocalDateStr(),
        notes: existingItem ? (existingItem.notes || []) : []
    };

    const targetDeckForSave = (state.decks || []).find(d => d.id === deckId);
    if (modalQuestionMode === 'CARD' && getDeckType(targetDeckForSave) === 'test') {
        alert("テストデッキにはカード形式の問題は登録できません。問題形式（択一選択・文字入力）を選んでください。");
        return;
    }
    if (modalQuestionMode === 'CARD') {
        const front = document.getElementById('q-front-input').value.trim();
        const back = document.getElementById('q-back-input').value.trim();
        if (!front || !back) { alert("表面と裏面を入力してください。"); return; }
        updatedQ.format = 'CARD';
        updatedQ.front = front;
        updatedQ.back = back;
    } else {
        const type = document.getElementById('q-quiz-type-select').value;
        const prompt = document.getElementById('q-prompt-input').value.trim();
        if (!prompt) { alert("問題文を入力してください。"); return; }
        updatedQ.format = type;
        updatedQ.prompt = prompt;
        if (type === 'QUIZ_SINGLE') {
            const optionData = getQuestionOptionEditorValues();
            if (optionData.options.length < 2 || optionData.options.length > 10) {
                alert("選択肢は2～10個で設定してください。");
                return;
            }
            if (optionData.options.some(option => !option)) {
                alert("選択肢をすべて入力してください。不要な欄は削除してください。");
                return;
            }
            updatedQ.options = optionData.options;
            updatedQ.correctIndex = optionData.correctIndex;
        } else {
            const textCorrect = document.getElementById('opt-text-correct').value.trim();
            if (!textCorrect) { alert("正解キーワードを入力してください。"); return; }
            updatedQ.textCorrect = textCorrect;
        }
    }

    if (existingIndex >= 0) {
        state.questions[existingIndex] = updatedQ;
    } else {
        state.questions.push(updatedQ);
    }

    selectedDeckIdForManage = deckId;
    editingQuestionId = null;
    saveState();
    closeModal('modal-question');
    renderCrudTab();
    renderDashboard();
}

function deleteQuestion(qId) {
    if (!confirm("この問題を削除してもよろしいですか？")) return;
    state.questions = state.questions.filter(q => q.id !== qId);
    saveState();
    renderCrudTab();
    renderDashboard();
}

function escapeHTML(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.remove('hidden');
}

function closeModal(modalId) { document.getElementById(modalId).classList.add('hidden'); }

function exportDataJSON() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr);
    dlAnchorElem.setAttribute("download", `quiz_app_backup_${getLocalDateStr()}.json`);
    document.body.appendChild(dlAnchorElem);
    dlAnchorElem.click();
    dlAnchorElem.remove();
}

function importDataJSON(event) {
    const input = event.target;
    const file = input && input.files ? input.files[0] : null;
    if (!file) return;
    const fileReader = new FileReader();
    fileReader.onload = function(e) {
        try {
            const parsed = JSON.parse(e.target.result);
            if (parsed && Array.isArray(parsed.decks) && Array.isArray(parsed.questions)) {
                state = parsed;
                if (!Array.isArray(state.historyLogs)) state.historyLogs = buildDefaultHistoryLogs();
                if (typeof state.totalAnswered !== 'number') state.totalAnswered = 0;
                if (typeof state.totalCorrect !== 'number') state.totalCorrect = 0;
                saveState();
                alert("データが正常に復元されました！");
                renderDashboard();
                renderCrudTab();
                if (typeof renderJsonTab === 'function') renderJsonTab();
            } else { alert("無効なバックアップファイルフォーマットです。"); }
        } catch(err) { alert("JSONファイルの読み込みエラーが発生しました。"); }
        input.value = '';
    };
    fileReader.readAsText(file);
}

function resetAllData() {
    if (!confirm("全データを削除して初期化しますか？この操作は戻せません。")) return;
    state = cloneInitialState();
    saveState();
    alert("データが初期化されました。");
    renderDashboard();
    renderCrudTab();
}
