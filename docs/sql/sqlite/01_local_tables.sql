-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：PC の 中に 置く SQLite の テーブル（オフラインでも 動かすため）
--  ★ 手で 流さなくて よい：アプリを 起動すると src-tauri/src/local.rs が この ファイルの 中身を 流して、テーブルを 作る
--    （もう ある テーブルは そのまま。CREATE TABLE IF NOT EXISTS）
--  ファイルの 場所：C:\Users\<名前>\AppData\Roaming\com.nkc-user.tauri-app\zemi3_local.db
--  管理アプリ（zemi3_remote_server）の ER 図でも 見られる（同じ 中身の ファイル：zemi3_remote_server\sql\sqlite\01_local_tables.sql）
--
--  しくみ（src-tauri/src/sync.rs）
--    ① 書くときは いつも まず ここ（SQLite）に 書いて、sync_outbox（送る 予定の 箱）に 1 行 ためる
--    ② MariaDB に つながっていれば、箱の 中を 古い 順に MariaDB へ 送る（送れたら 箱から 消す）
--    ③ 送りおわったら、MariaDB から その人の 最新の データを もらって、ここを 新しくする
--    読むときは いつも ここ（SQLite）から 読む → オフラインでも 同じように 動く
--
--  きまり
--    ・テーブル名・列名は MariaDB（docs/sql/01・03）と 同じ。型は SQLite の 形（文字 TEXT ／ 数 INTEGER）
--      日付は '2026-12-15'、日時は '2026-12-15 19:05:00' の 文字で 入れる（-- の あとに MariaDB の 型を 書いている）
--    ・FOREIGN KEY は 形を 見せるために 書いているが、SQLite では 確かめない（まだ もらっていない データが あっても 書けるように）
--      確かめるのは 送った 先の MariaDB
--    ・ID は MariaDB と 同じ（アプリが 作る 英数字 8 けた）。sync_outbox の 番号だけは この PC の 中の 番号（AUTOINCREMENT）
--    ・パスワードは 開発中なので そのまま 入る（PC を 人と 使うときは 注意）
-- ═══════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────
--  1. システム全体（MariaDB の 01_create_tables.sql の 写し）
-- ───────────────────────────────────────────────────────────────

-- 性別の 一覧（MariaDB から もらう）
CREATE TABLE IF NOT EXISTS core_gender (
  gender_id   INTEGER NOT NULL,   -- INT(3)
  gender_name TEXT    NOT NULL,   -- VARCHAR(20)
  PRIMARY KEY (gender_id)
);

-- ユーザ（この PC で ログインした ことが ある 人だけ。オフラインでも ログインできるように）
CREATE TABLE IF NOT EXISTS core_user (
  user_id         TEXT    NOT NULL,             -- VARCHAR(16)
  user_name       TEXT    NOT NULL,             -- VARCHAR(255)
  last_name       TEXT    NOT NULL,
  first_name      TEXT    NOT NULL,
  last_name_kana  TEXT    NOT NULL,
  first_name_kana TEXT    NOT NULL,
  email           TEXT    NOT NULL,
  password        TEXT    NOT NULL,
  birthday        TEXT    NOT NULL,             -- DATE
  gender          INTEGER NOT NULL,             -- INT(3)
  avatar_url      TEXT    NULL,
  is_deleted      INTEGER NOT NULL DEFAULT 0,   -- TINYINT(1)：0 ふつう ／ 1 退会した
  created_at      TEXT    NOT NULL,             -- DATETIME
  updated_at      TEXT    NOT NULL,             -- DATETIME
  last_login_at   TEXT    NULL,                 -- DATETIME
  user_color      TEXT    NULL,                 -- VARCHAR(7)
  PRIMARY KEY (user_id),
  CONSTRAINT ck_user_deleted CHECK (is_deleted IN (0, 1)),
  CONSTRAINT fk_user_gender FOREIGN KEY (gender) REFERENCES core_gender (gender_id)
);
CREATE INDEX IF NOT EXISTS ix_core_user_email ON core_user (email);

-- 言語・試験の 一覧（MariaDB から もらう）
CREATE TABLE IF NOT EXISTS core_language (
  language_id   TEXT    NOT NULL,   -- CHAR(8)
  language_name TEXT    NOT NULL,   -- VARCHAR(100)
  language_kind INTEGER NOT NULL,   -- TINYINT(1)：0 プログラム言語 ／ 1 試験
  created_by    TEXT    NULL,
  PRIMARY KEY (language_id),
  CONSTRAINT fk_language_user FOREIGN KEY (created_by) REFERENCES core_user (user_id)
);

-- ユーザが えらんだ 言語・試験
CREATE TABLE IF NOT EXISTS core_user_language (
  user_id     TEXT NOT NULL,
  language_id TEXT NOT NULL,
  PRIMARY KEY (user_id, language_id),
  CONSTRAINT fk_user_language_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_user_language_language FOREIGN KEY (language_id) REFERENCES core_language (language_id)
);

-- ログインした日（1 日 1 行）
CREATE TABLE IF NOT EXISTS core_login_history (
  user_id    TEXT NOT NULL,
  login_date TEXT NOT NULL,   -- DATE
  PRIMARY KEY (user_id, login_date),
  CONSTRAINT fk_login_history_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
);

-- アプリ（ページ）の 一覧（MariaDB から もらう）
CREATE TABLE IF NOT EXISTS core_app (
  app_id     TEXT    NOT NULL,   -- VARCHAR(20)
  app_name   TEXT    NOT NULL,
  sort_order INTEGER NOT NULL,
  PRIMARY KEY (app_id)
);

-- ───────────────────────────────────────────────────────────────
--  2. 学習の 記録（MariaDB の 03 の records_ の 写し。この PC で ログインした 人の 分）
-- ───────────────────────────────────────────────────────────────

-- アプリを 開いていた 時間（人・アプリ・日付・時 ごとの 秒。1 時間 3600 秒まで）
CREATE TABLE IF NOT EXISTS records_usage_time (
  user_id  TEXT    NOT NULL,
  app_id   TEXT    NOT NULL,
  use_date TEXT    NOT NULL,             -- DATE
  use_hour INTEGER NOT NULL,             -- TINYINT：0〜23
  seconds  INTEGER NOT NULL DEFAULT 0,   -- INT
  PRIMARY KEY (user_id, app_id, use_date, use_hour),
  CONSTRAINT ck_records_usage_time_hour CHECK (use_hour BETWEEN 0 AND 23),
  CONSTRAINT fk_records_usage_time_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_usage_time_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
);

-- 学習時間の 内訳
CREATE TABLE IF NOT EXISTS records_study_time (
  user_id    TEXT    NOT NULL,
  app_id     TEXT    NOT NULL,
  time_key   TEXT    NOT NULL,
  study_date TEXT    NOT NULL,             -- DATE
  seconds    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, app_id, time_key, study_date),
  CONSTRAINT fk_records_study_time_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_study_time_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
);

-- アプリごとの 大事な 数
CREATE TABLE IF NOT EXISTS records_user_stat (
  user_id    TEXT    NOT NULL,
  app_id     TEXT    NOT NULL,
  stat_key   TEXT    NOT NULL,
  stat_value INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT    NOT NULL,   -- DATETIME
  PRIMARY KEY (user_id, app_id, stat_key),
  CONSTRAINT fk_records_user_stat_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_user_stat_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
);

-- ───────────────────────────────────────────────────────────────
--  3. ホーム（スタッピーとの 会話・予定。MariaDB の 03 の home_ の 写し）
-- ───────────────────────────────────────────────────────────────

-- スタッピーとの 会話（ことば 1 つが 1 行。オフラインでも 話せる・あとで 送る）
CREATE TABLE IF NOT EXISTS home_stappy_chat (
  chat_id  TEXT    NOT NULL,   -- CHAR(8)
  user_id  TEXT    NOT NULL,
  speaker  INTEGER NOT NULL,   -- TINYINT(1)：0 自分 ／ 1 スタッピー
  body     TEXT    NOT NULL,   -- VARCHAR(4000)
  sent_at  TEXT    NOT NULL,   -- DATETIME(3)：'2026-12-15 19:05:00.123'
  PRIMARY KEY (chat_id),
  CONSTRAINT ck_home_stappy_chat_speaker CHECK (speaker IN (0, 1)),
  CONSTRAINT fk_home_stappy_chat_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
);
CREATE INDEX IF NOT EXISTS ix_home_stappy_chat_user ON home_stappy_chat (user_id, sent_at);

-- 予定（スケジュール。スタッピーの 予定の タブ・提案の カードで 足す・終わった・消す）
CREATE TABLE IF NOT EXISTS home_schedule (
  schedule_id   TEXT    NOT NULL,             -- CHAR(8)
  user_id       TEXT    NOT NULL,
  title         TEXT    NOT NULL,             -- VARCHAR(100)
  schedule_date TEXT    NOT NULL,             -- DATE
  start_time    TEXT    NULL,                 -- TIME：'15:00'（時刻なしは NULL）
  is_done       INTEGER NOT NULL DEFAULT 0,   -- TINYINT(1)：0 まだ ／ 1 終わった
  created_at    TEXT    NOT NULL,             -- DATETIME
  updated_at    TEXT    NOT NULL,             -- DATETIME
  PRIMARY KEY (schedule_id),
  CONSTRAINT ck_home_schedule_done CHECK (is_done IN (0, 1)),
  CONSTRAINT fk_home_schedule_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
);
CREATE INDEX IF NOT EXISTS ix_home_schedule_user ON home_schedule (user_id, schedule_date);

-- ───────────────────────────────────────────────────────────────
--  4. 同期（SQLite だけの テーブル。MariaDB には ない）
-- ───────────────────────────────────────────────────────────────

-- 送る 予定の 箱：MariaDB に まだ 送っていない 変更（1 つの 変更が 1 行。古い 順に 送る）
--   op … 何を したか（usage_add 使った 時間を 足す ／ study_add ／ stat_set ／ login_day ／ user_update ／ avatar_set ／
--        chat_add ／ schedule_add ／ schedule_done ／ schedule_delete）
--   payload … 送る 中身（JSON の 文字）
--   failed  … 1 なら MariaDB に ことわられた（データの まちがい。last_error に 理由）。もう 送らない
CREATE TABLE IF NOT EXISTS sync_outbox (
  outbox_id  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT    NOT NULL,
  op         TEXT    NOT NULL,
  payload    TEXT    NOT NULL,
  created_at TEXT    NOT NULL,             -- DATETIME
  tries      INTEGER NOT NULL DEFAULT 0,   -- 送ろうとした 回数
  failed     INTEGER NOT NULL DEFAULT 0,
  last_error TEXT    NULL,
  CONSTRAINT ck_sync_outbox_failed CHECK (failed IN (0, 1)),
  CONSTRAINT fk_sync_outbox_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
);

-- 同期の ようす（キー と 値）。例：pulled_at:nkc … nkc さんの データを 最後に MariaDB から もらった 日時
--                              ranking:nkc   … 最後に もらった ランキング（JSON。オフラインの ときに 出す）
CREATE TABLE IF NOT EXISTS sync_state (
  state_key   TEXT NOT NULL,
  state_value TEXT NOT NULL,
  updated_at  TEXT NOT NULL,   -- DATETIME
  PRIMARY KEY (state_key)
);
