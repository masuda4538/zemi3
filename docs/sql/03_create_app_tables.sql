-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：フレンド・チャット・記録・アチーブの テーブルを作る SQL（MariaDB）
--  先に 01_create_tables.sql（core_ の テーブル）を 流してから 流す。テスト用の データは 04_app_sample_data.sql
--  もとにした設計書：docs/DB_テーブル追加.docx（今の プログラムに 合わせて、手紙は なし・スタンプは あり）
--
--  作るテーブル（21 こ）
--    core_app                    … アプリ（ページ）の 一覧（システム全体で 使う）
--    friends_request             … フレンド申請
--    friends_list                … フレンド（1 組を 2 行：A→B と B→A）
--    friends_stamp               … チャットの スタンプの 一覧
--    friends_chat_room           … トーク（個人トーク・グループトーク）
--    friends_chat_member         … トークの メンバーと、どこまで 読んだか
--    friends_quiz                … チャットで 送った 問題（題名）
--    friends_quiz_question       … 送った 問題の 1 問 1 問
--    friends_quiz_choice         … 1 問の 選択肢（ア・イ・ウ・エ）
--    friends_chat_message        … メッセージ（文・問題・コード・スタンプ・お知らせ）
--    friends_message_pin         … ピン止めした メッセージ（人ごとに ちがう）
--    friends_talk_category       … 自分で 作る トークの 分類（例：クラス・部活）
--    friends_talk_category_item  … どの 分類に どの トークを 入れたか
--    friends_talk_tab_order      … 分類の タブの ならび
--    records_usage_time          … アプリを 開いていた 時間（日付・時・アプリごと）
--    records_study_time          … 学習時間の 内訳（home_setting/<アプリ>.js の time）
--    records_user_stat           … 大事な 数（home_setting/<アプリ>.js の stats）
--    achieve_item                … アチーブの 一覧（achieve_setting/<アプリ>.js と 同じ 中身）
--    achieve_user                … ユーザが 手に入れた アチーブと、今の 数
--    home_stappy_chat            … ホームの スタッピーとの 会話（ローカル AI と 話した 中身）
--    home_schedule               … ホームの 予定（スタッピーが 管理する スケジュール）
--
--  使い方（PowerShell で、zemi3 フォルダーにいるとき。パスワードを聞かれたら MariaDB の root のパスワード）
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\03_create_app_tables.sql"
--  ※ もう ある テーブルは 作りなおさない（IF NOT EXISTS）。消す命令（DROP）は 入れていません
--
--  きまり（01 と 同じ）
--    ・ID は 英数字 8 けた（CHAR(8)。例：K7QD2M4X）。AUTO_INCREMENT は 使わない（行を 入れるときに アプリが ID を 作る）
--      ただし app_id（home など）・stamp_id（good など）は、プログラムの id と 同じ 文字
--    ・ユーザを 指す 列（user_id・from_user_id・created_by など）は VARCHAR(16) で、core_user (user_id) に つなぐ
--      （ユーザ ID は 新規登録で 自分で 決める。半角の 英字・数字・「_」で 3〜16 文字）
--    ・2 つ以上の 列の 組み合わせが PK の テーブルは、その 組み合わせで 1 行（同じ 組は 2 行 入らない）
--    ・画像は DB に 入れない（スタンプの 絵は public/images/stamp。DB には 場所だけ）
--  ※ 記録（records_）の テーブルは アプリが 読み書きしている（src-tauri/src/records.rs。アプリを 開くときに 読む）
--    フレンド・チャット（friends_）・アチーブ（achieve_）の テーブルは、まだ 使っていない（今は PC の 中に 保存している）
--  ※ ホーム（home_）の テーブルは アプリが 読み書きしている（src/system/application/home/rust/stappy_db.rs）
-- ═══════════════════════════════════════════════════════════════

USE zemi3;
SET NAMES utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  1. アプリの 一覧（システム全体で 使う）
-- ───────────────────────────────────────────────────────────────

-- アプリ（ページ）。app_id は core/page-list.js の id と 同じ
CREATE TABLE IF NOT EXISTS core_app (
  app_id     VARCHAR(20) NOT NULL,
  app_name   VARCHAR(50) NOT NULL,
  sort_order INT         NOT NULL,          -- ならび順（小さい ほうが 先）
  PRIMARY KEY (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  2. フレンド
-- ───────────────────────────────────────────────────────────────

-- フレンド申請
--   status：0 申請中 ／ 1 承認 ／ 2 拒否 ／ 3 取り消し
--   承認したら friends_list に 2 行（おたがいの 向き）を 入れる
--   ホームの ポストの「フレンド申請」は、status が 0 で to_user_id が 自分の もの
CREATE TABLE IF NOT EXISTS friends_request (
  request_id   CHAR(8)    NOT NULL,
  from_user_id VARCHAR(16) NOT NULL,         -- 申請した人
  to_user_id   VARCHAR(16) NOT NULL,         -- 申請された人
  status       TINYINT(1) NOT NULL DEFAULT 0,
  created_at   DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at DATETIME   NULL,             -- 返事を した 日時（申請中は NULL）
  PRIMARY KEY (request_id),
  KEY ix_friends_request_to (to_user_id, status),
  CONSTRAINT ck_friends_request_id CHECK (request_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_friends_request_self CHECK (from_user_id <> to_user_id),
  CONSTRAINT ck_friends_request_status CHECK (status IN (0, 1, 2, 3)),
  CONSTRAINT fk_friends_request_from FOREIGN KEY (from_user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_friends_request_to FOREIGN KEY (to_user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- フレンド。お気に入りは 人ごとに ちがうので、1 組を 2 行（A→B と B→A）で 持つ
--   is_favorite：0 ふつう ／ 1 お気に入り（★。ホームの 広場の 分け方にも 使う）
--   フレンドを やめるときは 2 行とも 消す
CREATE TABLE IF NOT EXISTS friends_list (
  user_id        VARCHAR(16) NOT NULL,
  friend_user_id VARCHAR(16) NOT NULL,
  is_favorite    TINYINT(1) NOT NULL DEFAULT 0,
  created_at     DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- フレンドに なった 日時
  updated_at     DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, friend_user_id),
  CONSTRAINT ck_friends_list_self CHECK (user_id <> friend_user_id),
  CONSTRAINT fk_friends_list_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_friends_list_friend FOREIGN KEY (friend_user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  3. チャット
-- ───────────────────────────────────────────────────────────────

-- スタンプの 一覧。stamp_id は pages/friends/stamps.js の id と 同じ（例：good）
--   絵は public/images/stamp に 置き、DB には 場所（例：images/stamp/good.svg）だけ 入れる
CREATE TABLE IF NOT EXISTS friends_stamp (
  stamp_id   VARCHAR(20)  NOT NULL,
  stamp_name VARCHAR(50)  NOT NULL,         -- ひとこと（例：いいね！）
  image_path VARCHAR(255) NOT NULL,
  sort_order INT          NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (stamp_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- トーク（1 対 1 の 個人トークと、何人かで 話す グループトーク）
--   room_type：0 個人トーク ／ 1 グループトーク
--   room_name・room_color：グループトークの ときだけ（色は #0ea5e9 のような 形）
--   pair_key：個人トークの とき「小さいほうの ユーザ ID:大きいほうの ユーザ ID」（ID は 小文字に そろえる）。同じ 2 人の トークが 2 つ できないように する
CREATE TABLE IF NOT EXISTS friends_chat_room (
  room_id    CHAR(8)     NOT NULL,
  room_type  TINYINT(1)  NOT NULL,
  room_name  VARCHAR(20) NULL,
  room_color VARCHAR(7)  NULL,
  pair_key   VARCHAR(33) NULL,
  created_by VARCHAR(16)  NOT NULL,          -- 作った人
  created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (room_id),
  UNIQUE KEY uq_friends_chat_room_pair (pair_key),
  CONSTRAINT ck_friends_chat_room_id CHECK (room_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_friends_chat_room_type CHECK (room_type IN (0, 1)),
  CONSTRAINT fk_friends_chat_room_user FOREIGN KEY (created_by) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- トークの メンバーと、どこまで 読んだか
--   未読の 数 ＝ その トークで、自分 以外が last_read_at より 後に 送った メッセージの 数（ホームの ポストの 通知にも 使う）
--   left_at が NULL でない 人は、グループから ぬけた 人
CREATE TABLE IF NOT EXISTS friends_chat_member (
  room_id      CHAR(8)  NOT NULL,
  user_id      VARCHAR(16) NOT NULL,
  joined_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 入った 日時
  left_at      DATETIME NULL,                                 -- ぬけた 日時
  last_read_at DATETIME NULL,                                 -- 最後に 読んだ 日時
  PRIMARY KEY (room_id, user_id),
  KEY ix_friends_chat_member_user (user_id),
  CONSTRAINT fk_friends_chat_member_room FOREIGN KEY (room_id) REFERENCES friends_chat_room (room_id),
  CONSTRAINT fk_friends_chat_member_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- チャットで 送った 問題（題名）。送った あとに 元の 問題を 直しても 変わらないように、送るときの 中身を 入れておく
CREATE TABLE IF NOT EXISTS friends_quiz (
  quiz_id    CHAR(8)      NOT NULL,
  user_id    VARCHAR(16)   NOT NULL,         -- 作った人（送った人）
  title      VARCHAR(100) NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (quiz_id),
  CONSTRAINT ck_friends_quiz_id CHECK (quiz_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_friends_quiz_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 送った 問題の 1 問 1 問（Q1・Q2…）。PK は quiz_id と question_no の 組み合わせ
--   answer_no：正解の 選択肢の 番号（friends_quiz_choice の choice_no。0 から）
CREATE TABLE IF NOT EXISTS friends_quiz_question (
  quiz_id       CHAR(8)      NOT NULL,
  question_no   INT          NOT NULL,      -- 1 から
  question_text VARCHAR(500) NOT NULL,
  answer_no     TINYINT      NOT NULL,
  PRIMARY KEY (quiz_id, question_no),
  CONSTRAINT fk_friends_quiz_question_quiz FOREIGN KEY (quiz_id) REFERENCES friends_quiz (quiz_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1 問の 選択肢。choice_no：0 から（0 が ア、1 が イ …）
CREATE TABLE IF NOT EXISTS friends_quiz_choice (
  quiz_id     CHAR(8)      NOT NULL,
  question_no INT          NOT NULL,
  choice_no   TINYINT      NOT NULL,
  choice_text VARCHAR(200) NOT NULL,
  PRIMARY KEY (quiz_id, question_no, choice_no),
  CONSTRAINT fk_friends_quiz_choice_question FOREIGN KEY (quiz_id, question_no)
    REFERENCES friends_quiz_question (quiz_id, question_no) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- メッセージ（トークの 中の 1 つ 1 つ）
--   message_type：0 文 ／ 1 問題 ／ 2 コード ／ 3 スタンプ ／ 9 お知らせ（「〇〇さんを 追加しました」など）
--   sender_user_id：お知らせの ときは NULL
--   body：文の ときは 本文、問題・コードの ときは ひとこと（なくても よい）
--   stamp_id：スタンプの ときだけ　quiz_id：問題の ときだけ　code_text・code_lang：コードの ときだけ（code_text は 6000 文字まで）
--   トークを 開くとき room_id と sent_at で さがすので、この 2 つに INDEX を 付けている
CREATE TABLE IF NOT EXISTS friends_chat_message (
  message_id     CHAR(8)       NOT NULL,
  room_id        CHAR(8)       NOT NULL,
  sender_user_id VARCHAR(16)    NULL,
  message_type   TINYINT(1)    NOT NULL,
  body           VARCHAR(2000) NULL,
  stamp_id       VARCHAR(20)   NULL,
  quiz_id        CHAR(8)       NULL,
  code_text      TEXT          NULL,
  code_lang      VARCHAR(30)   NULL,
  sent_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at     DATETIME      NULL,        -- 消した 日時（消していなければ NULL）
  PRIMARY KEY (message_id),
  KEY ix_friends_chat_message_room (room_id, sent_at),
  CONSTRAINT ck_friends_chat_message_id CHECK (message_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_friends_chat_message_type CHECK (message_type IN (0, 1, 2, 3, 9)),
  CONSTRAINT fk_friends_chat_message_room FOREIGN KEY (room_id) REFERENCES friends_chat_room (room_id),
  CONSTRAINT fk_friends_chat_message_user FOREIGN KEY (sender_user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_friends_chat_message_stamp FOREIGN KEY (stamp_id) REFERENCES friends_stamp (stamp_id),
  CONSTRAINT fk_friends_chat_message_quiz FOREIGN KEY (quiz_id) REFERENCES friends_quiz (quiz_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ピン止めした メッセージ（人ごとに ちがう。自分が ピン止めしても、相手の 画面には 出ない）
--   一覧は pinned_at の 新しい 順（あとから ピン止めした ものほど 上）
CREATE TABLE IF NOT EXISTS friends_message_pin (
  user_id    VARCHAR(16) NOT NULL,
  message_id CHAR(8)  NOT NULL,
  pinned_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, message_id),
  CONSTRAINT fk_friends_message_pin_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_friends_message_pin_message FOREIGN KEY (message_id) REFERENCES friends_chat_message (message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 自分で 作る トークの 分類（例：クラス・部活）。分類の タブに なる。分類名は 12 文字まで。同じ 名前は 作れない
CREATE TABLE IF NOT EXISTS friends_talk_category (
  category_id   CHAR(8)     NOT NULL,
  user_id       VARCHAR(16)  NOT NULL,
  category_name VARCHAR(12) NOT NULL,
  created_at    DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_friends_talk_category_name (user_id, category_name),
  CONSTRAINT ck_friends_talk_category_id CHECK (category_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_friends_talk_category_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- どの 分類に どの トークを 入れたか。分類を 消したら いっしょに 消える（ON DELETE CASCADE）
CREATE TABLE IF NOT EXISTS friends_talk_category_item (
  category_id CHAR(8) NOT NULL,
  room_id     CHAR(8) NOT NULL,
  PRIMARY KEY (category_id, room_id),
  CONSTRAINT fk_friends_talk_category_item_category FOREIGN KEY (category_id) REFERENCES friends_talk_category (category_id) ON DELETE CASCADE,
  CONSTRAINT fk_friends_talk_category_item_room FOREIGN KEY (room_id) REFERENCES friends_chat_room (room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 分類の タブの ならび（ドラッグ＆ドロップで 並べかえた 順。「すべて」は いつも 左はし なので 入れない）
--   tab_key：solo 個人 ／ fav お気に入り ／ unread 未読 ／ online オンライン ／ rooms グループ ／ cat:<category_id> 自分で 作った 分類
--   分類を 消したら、その cat: の 行も 消す
CREATE TABLE IF NOT EXISTS friends_talk_tab_order (
  user_id    VARCHAR(16)  NOT NULL,
  tab_key    VARCHAR(20) NOT NULL,
  sort_order INT         NOT NULL,
  PRIMARY KEY (user_id, tab_key),
  CONSTRAINT fk_friends_talk_tab_order_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  4. 記録（ホームの グラフ・掲示板の ランキング・記録の ページ）
-- ───────────────────────────────────────────────────────────────

-- アプリを 開いていた 時間（同じ 人・アプリ・日・時 は 1 行に 足していく）
--   use_hour：0〜23（何時に 使ったか。ホームの 棒グラフ）
--   ランキング（今日・今週・先週・これまでの 勉強時間）は seconds の 合計、連続日数は use_date が 続いている 日数
CREATE TABLE IF NOT EXISTS records_usage_time (
  user_id  VARCHAR(16)  NOT NULL,
  app_id   VARCHAR(20) NOT NULL,
  use_date DATE        NOT NULL,
  use_hour TINYINT     NOT NULL,
  seconds  INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, app_id, use_date, use_hour),
  KEY ix_records_usage_time_date (use_date),
  CONSTRAINT ck_records_usage_time_hour CHECK (use_hour BETWEEN 0 AND 23),
  CONSTRAINT fk_records_usage_time_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_usage_time_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 学習時間の 内訳（アプリの 中で 何を していたか）。time_key は home_setting/<アプリ>.js の time の id（例：quiz の make・answer）
CREATE TABLE IF NOT EXISTS records_study_time (
  user_id    VARCHAR(16)  NOT NULL,
  app_id     VARCHAR(20) NOT NULL,
  time_key   VARCHAR(30) NOT NULL,
  study_date DATE        NOT NULL,
  seconds    INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, app_id, time_key, study_date),
  CONSTRAINT fk_records_study_time_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_study_time_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- アプリごとの 大事な 数。stat_key は home_setting/<アプリ>.js の stats の id（例：timer の pomodoro）
CREATE TABLE IF NOT EXISTS records_user_stat (
  user_id    VARCHAR(16)  NOT NULL,
  app_id     VARCHAR(20) NOT NULL,
  stat_key   VARCHAR(30) NOT NULL,
  stat_value INT         NOT NULL DEFAULT 0,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, app_id, stat_key),
  CONSTRAINT fk_records_user_stat_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_records_user_stat_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  5. アチーブ
-- ───────────────────────────────────────────────────────────────

-- アチーブの 一覧（中身は achieve_setting/<アプリ>.js と 同じ）
--   achievement_key：.js の id（例：first-open）。app_id と achievement_key の 組み合わせは 1 つだけ
--   goal：「10 回 開いた」のような 数を ためる アチーブの 目標。1 回で 手に入る ものは NULL
--   rarity：0 ブロンズ ／ 1 シルバー ／ 2 ゴールド
CREATE TABLE IF NOT EXISTS achieve_item (
  achievement_id   CHAR(8)      NOT NULL,
  app_id           VARCHAR(20)  NOT NULL,
  achievement_key  VARCHAR(50)  NOT NULL,
  achievement_name VARCHAR(100) NOT NULL,
  description      VARCHAR(255) NULL,
  goal             INT          NULL,
  rarity           TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order       INT          NOT NULL,
  PRIMARY KEY (achievement_id),
  UNIQUE KEY uq_achieve_item_key (app_id, achievement_key),
  CONSTRAINT ck_achieve_item_id CHECK (achievement_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_achieve_item_rarity CHECK (rarity IN (0, 1, 2)),
  CONSTRAINT fk_achieve_item_app FOREIGN KEY (app_id) REFERENCES core_app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ユーザの アチーブ。unlocked_at が NULL なら まだ 手に入れていない（progress だけ たまっている）
--   フレンドの「アチーブの 取得率」＝ unlocked_at が 入っている 数 ÷ achieve_item の 行の 数
CREATE TABLE IF NOT EXISTS achieve_user (
  user_id        VARCHAR(16) NOT NULL,
  achievement_id CHAR(8)  NOT NULL,
  progress       INT      NOT NULL DEFAULT 0,
  unlocked_at    DATETIME NULL,
  PRIMARY KEY (user_id, achievement_id),
  CONSTRAINT fk_achieve_user_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_achieve_user_item FOREIGN KEY (achievement_id) REFERENCES achieve_item (achievement_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  6. ホーム（スタッピーとの 会話・予定）
--     アプリが 読み書きしている（src/system/application/home/rust/stappy_db.rs）
-- ───────────────────────────────────────────────────────────────

-- スタッピーとの 会話（ことば 1 つが 1 行）。speaker：0 自分 ／ 1 スタッピー
--   sent_at は ミリ秒まで 入れる（自分の ことばと スタッピーの 返事が 同じ 秒でも 順番が わかるように）
CREATE TABLE IF NOT EXISTS home_stappy_chat (
  chat_id  CHAR(8)       NOT NULL,
  user_id  VARCHAR(16)   NOT NULL,
  speaker  TINYINT(1)    NOT NULL,
  body     VARCHAR(4000) NOT NULL,
  sent_at  DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (chat_id),
  KEY ix_home_stappy_chat_user (user_id, sent_at),
  CONSTRAINT ck_home_stappy_chat_id CHECK (chat_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_home_stappy_chat_speaker CHECK (speaker IN (0, 1)),
  CONSTRAINT fk_home_stappy_chat_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 予定（スケジュール）。start_time は 時刻を 決めていなければ NULL。is_done：0 まだ ／ 1 終わった
--   画面の「予定」の タブか、スタッピーの 提案の ボタンで 足す・消す・終わったことにする
CREATE TABLE IF NOT EXISTS home_schedule (
  schedule_id   CHAR(8)      NOT NULL,
  user_id       VARCHAR(16)  NOT NULL,
  title         VARCHAR(100) NOT NULL,
  schedule_date DATE         NOT NULL,
  start_time    TIME         NULL,
  is_done       TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (schedule_id),
  KEY ix_home_schedule_user (user_id, schedule_date),
  CONSTRAINT ck_home_schedule_id CHECK (schedule_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT ck_home_schedule_title CHECK (CHAR_LENGTH(TRIM(title)) > 0),
  CONSTRAINT ck_home_schedule_done CHECK (is_done IN (0, 1)),
  CONSTRAINT fk_home_schedule_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
