-- 問題作成・学習アプリ v0.5 用 SQLite スキーマ
-- localStorage の app_quiz_state_v05 / app_quiz_prefs_v05 の構造に対応
PRAGMA foreign_keys = ON;

-- デッキ
CREATE TABLE decks (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (date('now','localtime'))   -- YYYY-MM-DD
);

-- 問題（CARD / QUIZ_SINGLE / QUIZ_TEXT を1テーブルに統合）
CREATE TABLE questions (
    id            TEXT PRIMARY KEY,
    deck_id       TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    format        TEXT NOT NULL CHECK (format IN ('CARD','QUIZ_SINGLE','QUIZ_TEXT')),
    front         TEXT,      -- CARD: 表面
    back          TEXT,      -- CARD: 裏面
    prompt        TEXT,      -- QUIZ_*: 問題文
    correct_index INTEGER,   -- QUIZ_SINGLE: 正解の選択肢(0始まり)
    text_correct  TEXT,      -- QUIZ_TEXT: 正解文字列
    explanation   TEXT NOT NULL DEFAULT '',
    stage         INTEGER NOT NULL DEFAULT 0 CHECK (stage >= 0),  -- SRS段階
    due           TEXT NOT NULL,                                  -- 次回出題日 YYYY-MM-DD
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    CHECK (
        (format = 'CARD'        AND front  IS NOT NULL AND back IS NOT NULL) OR
        (format = 'QUIZ_SINGLE' AND prompt IS NOT NULL AND correct_index IS NOT NULL) OR
        (format = 'QUIZ_TEXT'   AND prompt IS NOT NULL AND text_correct IS NOT NULL)
    )
);
CREATE INDEX idx_questions_deck ON questions(deck_id);
CREATE INDEX idx_questions_due  ON questions(due);

-- 択一問題の選択肢
CREATE TABLE question_options (
    question_id TEXT    NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,          -- 0始まり
    text        TEXT    NOT NULL,
    PRIMARY KEY (question_id, position)
);

-- 問題ごとのメモ
CREATE TABLE question_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_notes_question ON question_notes(question_id);

-- 日別の学習問題数（historyLogs）
CREATE TABLE history_logs (
    date  TEXT PRIMARY KEY,                -- YYYY-MM-DD
    count INTEGER NOT NULL DEFAULT 0
);

-- 日別・問題別の学習詳細（studyDetailLogs）
CREATE TABLE study_detail_logs (
    date          TEXT    NOT NULL,
    question_id   TEXT    NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    count         INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (date, question_id)
);

-- 累計・連続日数など（state の単一値）
CREATE TABLE user_stats (
    id                 INTEGER PRIMARY KEY CHECK (id = 1),
    streak             INTEGER NOT NULL DEFAULT 0,
    last_studied_date  TEXT,
    today_count        INTEGER NOT NULL DEFAULT 0,
    total_answered     INTEGER NOT NULL DEFAULT 0,
    total_correct      INTEGER NOT NULL DEFAULT 0
);

-- バッジ
CREATE TABLE badges (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    description TEXT NOT NULL,
    icon        TEXT NOT NULL,
    unlocked    INTEGER NOT NULL DEFAULT 0 CHECK (unlocked IN (0,1)),
    unlocked_at TEXT
);

-- 設定（prefs）: key-value（値はJSON文字列）
CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- 便利ビュー: 今日出題すべき問題
CREATE VIEW v_due_questions AS
SELECT q.*, d.name AS deck_name
FROM questions q JOIN decks d ON d.id = q.deck_id
WHERE q.due <= date('now','localtime');

-- 便利ビュー: デッキ別の問題数・正答率
CREATE VIEW v_deck_summary AS
SELECT d.id, d.name,
       COUNT(DISTINCT q.id)                                  AS question_count,
       COALESCE(SUM(s.count), 0)                             AS attempts,
       COALESCE(SUM(s.correct_count), 0)                     AS corrects,
       ROUND(100.0 * COALESCE(SUM(s.correct_count),0) / NULLIF(SUM(s.count),0), 1) AS accuracy_pct
FROM decks d
LEFT JOIN questions q ON q.deck_id = d.id
LEFT JOIN study_detail_logs s ON s.question_id = q.id
GROUP BY d.id;
