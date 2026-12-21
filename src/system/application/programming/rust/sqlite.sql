-- ═══════════════════════════════════════════════════════════════
--  プログラム学習（CodeLab）：PC の中の SQLite テーブル定義
--  アプリ起動時に本体（src-tauri/src/appdb.rs）が自動実行してテーブルを作成します。
--  すべてのテーブル名・インデックス名は規約に従い programming_ で開始します。
-- ═══════════════════════════════════════════════════════════════

-- 1. 学習履歴・実行ログ（メタデータ＋同期ステータス管理）
CREATE TABLE IF NOT EXISTS programming_study_logs (
  record_id         TEXT    NOT NULL,
  user_id           TEXT    NOT NULL DEFAULT 'guest',
  timestamp         TEXT    NOT NULL,
  language          TEXT    NOT NULL DEFAULT 'python',
  mode              TEXT    NOT NULL DEFAULT 'task',
  task_id           TEXT    NULL,
  task_num_id       INTEGER NULL,
  project_name      TEXT    NULL,
  title             TEXT    NOT NULL DEFAULT '',
  status_text       TEXT    NOT NULL DEFAULT '',
  badge_class       TEXT    NOT NULL DEFAULT '',
  is_passed         INTEGER NOT NULL DEFAULT 0,
  score             INTEGER NULL,
  evaluation_status TEXT    NOT NULL DEFAULT 'completed',
  error_type        TEXT    NULL,
  caller_file       TEXT    NULL,
  caller_line       INTEGER NULL,
  error_file        TEXT    NULL,
  error_line        INTEGER NULL,
  code_hash         TEXT    NULL,
  memo              TEXT    NOT NULL DEFAULT '',
  sync_status       TEXT    NOT NULL DEFAULT 'pending',
  sync_error        TEXT    NULL,
  PRIMARY KEY (record_id)
);
CREATE INDEX IF NOT EXISTS programming_study_logs_user_ts
  ON programming_study_logs (user_id, timestamp);
CREATE INDEX IF NOT EXISTS programming_study_logs_sync
  ON programming_study_logs (user_id, sync_status);

-- 2. 課題ごとの学習進捗（編集中コード・合格状態・最高点・合格時コード・AI利用回数）
CREATE TABLE IF NOT EXISTS programming_task_progress (
  user_id        TEXT    NOT NULL DEFAULT 'guest',
  task_id        INTEGER NOT NULL,
  draft_code     TEXT    NOT NULL DEFAULT '',
  is_passed      INTEGER NOT NULL DEFAULT 0,
  best_score     INTEGER NULL,
  passed_code    TEXT    NULL,
  ai_usage_count INTEGER NOT NULL DEFAULT 0,
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (user_id, task_id)
);

-- 3. 構文辞書のお気に入り
CREATE TABLE IF NOT EXISTS programming_dict_favorites (
  user_id    TEXT NOT NULL DEFAULT 'guest',
  dict_id    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (user_id, dict_id)
);

-- 4. ユーザー設定（画面・エディタ・レイアウト・パネルサイズ・AI動作設定）
CREATE TABLE IF NOT EXISTS programming_user_settings (
  user_id       TEXT NOT NULL DEFAULT 'guest',
  setting_key   TEXT NOT NULL,
  setting_value TEXT NOT NULL DEFAULT '',
  updated_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (user_id, setting_key)
);

-- 5. AI対話チャット履歴（課題・プロジェクト別に保存）
CREATE TABLE IF NOT EXISTS programming_chat_messages (
  message_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT    NOT NULL DEFAULT 'guest',
  target_key TEXT    NOT NULL,
  role       TEXT    NOT NULL,
  content    TEXT    NOT NULL,
  source     TEXT    NOT NULL DEFAULT 'ollama',
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS programming_chat_messages_target
  ON programming_chat_messages (user_id, target_key, message_id);

-- 6. 問題マスタ（問題JSONファイルのパスと一覧検索・表示用メタデータを管理）
CREATE TABLE IF NOT EXISTS programming_problems (
  task_id          TEXT    NOT NULL,
  problem_num_id   INTEGER NOT NULL,
  json_path        TEXT    NOT NULL,
  title            TEXT    NOT NULL,
  description      TEXT    NOT NULL DEFAULT '',
  category         TEXT    NOT NULL DEFAULT 'output',
  difficulty       TEXT    NOT NULL DEFAULT 'easy',
  diff_label       TEXT    NOT NULL DEFAULT '初級',
  estimated_time   TEXT    NOT NULL DEFAULT '5分',
  language         TEXT    NOT NULL DEFAULT 'python',
  related_dict_ids TEXT    NOT NULL DEFAULT '[]',
  is_custom        INTEGER NOT NULL DEFAULT 0,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_by       TEXT    NULL,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  PRIMARY KEY (task_id)
);
CREATE INDEX IF NOT EXISTS programming_problems_sort
  ON programming_problems (sort_order, problem_num_id);
CREATE INDEX IF NOT EXISTS programming_problems_cat_diff
  ON programming_problems (category, difficulty);
