-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：テーブルを作る SQL（MariaDB）
--  もとにした設計書：docs/DB_テーブル追加.docx（user）・docs/gender_性別テーブル.docx・
--                    docs/テーブル設計書_フレンド・チャット・記録.docx（ほかの 23 個）
--
--  使い方（コマンドプロンプトなどで。パスワードを聞かれたら MariaDB の root のパスワード）
--    mariadb -u root -p < 01_create_tables.sql     … DB「zemi3」と 24 個のテーブルを作る
--    mariadb -u root -p < 02_sample_data.sql       … テスト用の データを入れる（からの テーブルに 1 回だけ）
--  ※ HeidiSQL などで開いて、ぜんぶ実行しても 同じです
--  ※ もう あるもの（DB・テーブル）は作りなおさない（IF NOT EXISTS）。消す命令（DROP）は 入れていません
--
--  共通のきまり
--    ・文字コードは utf8mb4（日本語と記号がそのまま入る）
--    ・番号の ID（user_id・language_id・achievement_id・request_id・mail_id・room_id・message_id・
--      category_id・quiz_id・question_id）は、英数字 8 けた（CHAR(8)。例：K7QD2M4X）
--      自動の番号（AUTO_INCREMENT）は 使わないので、行を入れるときに アプリが ID を作って入れる
--      その ID の テーブルでは CHECK で「英数字 8 けた」以外を 入れられないようにしている
--    ・app_id（home など。プログラムの page-list.js の id と同じ）と gender_id（1・2・3・9）は そのまま
--    ・PK が 2 つ以上の列に付いているテーブルは、その列の組み合わせが PK（複合主キー）
--    ・作成日時などは、書かなければ 今の日時が入る（DEFAULT CURRENT_TIMESTAMP）
--    ・画像は DB に入れない。images フォルダーに保存して、DB には 場所（例：images/avatar/xxx.png）だけ入れる
-- ═══════════════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS zemi3 CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE zemi3;

-- ───────────────────────────────────────────────────────────────
--  1. マスタ（はじめに入れておく一覧）・ユーザ
-- ───────────────────────────────────────────────────────────────

-- 性別（user.gender が指す 一覧）  1 男性 ／ 2 女性 ／ 3 その他 ／ 9 回答しない
CREATE TABLE IF NOT EXISTS gender (
  gender_id   INT(3)       NOT NULL,
  gender_name VARCHAR(20)  NOT NULL,
  PRIMARY KEY (gender_id),
  UNIQUE KEY uq_gender_name (gender_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ユーザ
--   last_active_at … アプリを使っているあいだ ときどき更新（例えば 5 分以内なら「オンライン」）
--   user_color     … 広場のキャラクターとアイコンの丸の色（例：#3b82f6）。NULL なら アプリで決めた色
--   password       … ★ テスト用のデータは そのままの文字。本当は ハッシュ（元にもどせない形）にして入れる
CREATE TABLE IF NOT EXISTS user (
  user_id        CHAR(8)      NOT NULL,
  user_name      VARCHAR(255) NOT NULL,
  email          VARCHAR(255) NOT NULL,
  password       VARCHAR(255) NOT NULL,
  birthday       DATE         NOT NULL,
  gender         INT(3)       NOT NULL,
  avatar_url     VARCHAR(255) NULL,
  is_deleted     TINYINT(1)   NOT NULL DEFAULT 0,          -- 0 ふつう ／ 1 退会した
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at     DATETIME     NULL,
  last_login_at  DATETIME     NULL,
  last_active_at DATETIME     NULL,
  user_color     VARCHAR(7)   NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_user_email (email),
  CONSTRAINT ck_user_id CHECK (user_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_user_gender FOREIGN KEY (gender) REFERENCES gender (gender_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 言語・試験（アカウントでえらぶ一覧。ユーザが追加することもできる）
--   language_kind：0 プログラム言語 ／ 1 試験　　created_by：はじめから入れたものは NULL
CREATE TABLE IF NOT EXISTS language (
  language_id   CHAR(8)      NOT NULL,
  language_name VARCHAR(100) NOT NULL,
  language_kind TINYINT(1)   NOT NULL,
  created_by    CHAR(8)      NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (language_id),
  UNIQUE KEY uq_language_name (language_name),
  CONSTRAINT ck_language_id CHECK (language_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_language_user FOREIGN KEY (created_by) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- アプリ（ページ）の一覧。app_id は プログラムの page-list.js の id と同じ
CREATE TABLE IF NOT EXISTS app (
  app_id     VARCHAR(20) NOT NULL,
  app_name   VARCHAR(50) NOT NULL,
  sort_order INT         NOT NULL,
  PRIMARY KEY (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- アチーブ（実績）の一覧。今は achieve_setting/<アプリ>.js に書いてあるもの
--   goal：数をためるアチーブの目標（1 回で手に入るものは NULL）
CREATE TABLE IF NOT EXISTS achievement (
  achievement_id   CHAR(8)      NOT NULL,
  app_id           VARCHAR(20)  NOT NULL,
  achievement_key  VARCHAR(50)  NOT NULL,
  achievement_name VARCHAR(100) NOT NULL,
  description      VARCHAR(255) NULL,
  goal             INT          NULL,
  PRIMARY KEY (achievement_id),
  UNIQUE KEY uq_achievement_key (app_id, achievement_key),
  CONSTRAINT ck_achievement_id CHECK (achievement_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_achievement_app FOREIGN KEY (app_id) REFERENCES app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  2. ユーザまわり
-- ───────────────────────────────────────────────────────────────

-- ユーザがえらんだ 言語・試験（1 人が いくつもえらべる）
CREATE TABLE IF NOT EXISTS user_language (
  user_id     CHAR(8)  NOT NULL,
  language_id CHAR(8)  NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, language_id),
  CONSTRAINT fk_user_language_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_user_language_language FOREIGN KEY (language_id) REFERENCES language (language_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ログイン履歴（ログインした日。1 日に何回開いても 1 行）
CREATE TABLE IF NOT EXISTS login_history (
  user_id    CHAR(8) NOT NULL,
  login_date DATE    NOT NULL,
  PRIMARY KEY (user_id, login_date),
  CONSTRAINT fk_login_history_user FOREIGN KEY (user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  3. フレンド
-- ───────────────────────────────────────────────────────────────

-- フレンド申請　status：0 申請中 ／ 1 承認 ／ 2 拒否 ／ 3 取り消し
CREATE TABLE IF NOT EXISTS friend_request (
  request_id   CHAR(8)    NOT NULL,
  from_user_id CHAR(8)    NOT NULL,
  to_user_id   CHAR(8)    NOT NULL,
  status       TINYINT(1) NOT NULL DEFAULT 0,
  created_at   DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at DATETIME   NULL,
  PRIMARY KEY (request_id),
  CONSTRAINT ck_friend_request_id CHECK (request_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_friend_request_from FOREIGN KEY (from_user_id) REFERENCES user (user_id),
  CONSTRAINT fk_friend_request_to FOREIGN KEY (to_user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- フレンド（お気に入りは 人ごとに ちがうので、1 組を 2 行（A→B と B→A）で持つ）
--   is_favorite：0 ふつう ／ 1 お気に入り（ホームの広場の分け方にも使う）
CREATE TABLE IF NOT EXISTS friend (
  user_id        CHAR(8)    NOT NULL,
  friend_user_id CHAR(8)    NOT NULL,
  is_favorite    TINYINT(1) NOT NULL DEFAULT 0,
  created_at     DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, friend_user_id),
  CONSTRAINT fk_friend_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_friend_friend FOREIGN KEY (friend_user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  4. 問題（チャット・手紙で送る問題。送るときの中身を入れておく）
--     mail・chat_message から さされるので、先に作る
-- ───────────────────────────────────────────────────────────────

-- 送った問題 1 つ分（題名）
CREATE TABLE IF NOT EXISTS quiz (
  quiz_id    CHAR(8)      NOT NULL,
  user_id    CHAR(8)      NOT NULL,
  title      VARCHAR(100) NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (quiz_id),
  CONSTRAINT ck_quiz_id CHECK (quiz_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_quiz_user FOREIGN KEY (user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 問題の中の 1 問 1 問（Q1・Q2…）。answer_no は quiz_choice の choice_no（0 から）
CREATE TABLE IF NOT EXISTS quiz_question (
  question_id   CHAR(8)      NOT NULL,
  quiz_id       CHAR(8)      NOT NULL,
  question_no   INT          NOT NULL,
  question_text VARCHAR(500) NOT NULL,
  answer_no     TINYINT      NOT NULL,
  PRIMARY KEY (question_id),
  UNIQUE KEY uq_quiz_question_no (quiz_id, question_no),
  CONSTRAINT ck_quiz_question_id CHECK (question_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_quiz_question_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1 問の中の 選択肢　choice_no：0 がア、1 がイ、2 がウ、3 がエ
CREATE TABLE IF NOT EXISTS quiz_choice (
  question_id CHAR(8)      NOT NULL,
  choice_no   TINYINT      NOT NULL,
  choice_text VARCHAR(200) NOT NULL,
  PRIMARY KEY (question_id, choice_no),
  CONSTRAINT fk_quiz_choice_question FOREIGN KEY (question_id) REFERENCES quiz_question (question_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 手紙・問題・応援スタンプ（ホームのポストと フレンド詳細の「送り合ったもの」）
--   mail_type：0 手紙 ／ 1 問題 ／ 2 応援スタンプ　　stamp_type：0 がんばって ／ 1 すごい！ ／ 2 ありがとう
--   read_at が NULL なら まだ読んでいない
CREATE TABLE IF NOT EXISTS mail (
  mail_id      CHAR(8)      NOT NULL,
  from_user_id CHAR(8)      NOT NULL,
  to_user_id   CHAR(8)      NOT NULL,
  mail_type    TINYINT(1)   NOT NULL,
  body         VARCHAR(500) NULL,
  stamp_type   TINYINT(1)   NULL,
  quiz_id      CHAR(8)      NULL,
  sent_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at      DATETIME     NULL,
  PRIMARY KEY (mail_id),
  CONSTRAINT ck_mail_id CHECK (mail_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_mail_from FOREIGN KEY (from_user_id) REFERENCES user (user_id),
  CONSTRAINT fk_mail_to FOREIGN KEY (to_user_id) REFERENCES user (user_id),
  CONSTRAINT fk_mail_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  5. チャット（個人トークとグループトークを 1 つの形で あつかう）
-- ───────────────────────────────────────────────────────────────

-- トーク　room_type：0 個人トーク ／ 1 グループトーク
--   room_name・room_color：グループのときだけ　pair_key：個人トークのとき「小さいほうの ID:大きいほうの ID」
CREATE TABLE IF NOT EXISTS chat_room (
  room_id    CHAR(8)     NOT NULL,
  room_type  TINYINT(1)  NOT NULL,
  room_name  VARCHAR(20) NULL,
  room_color VARCHAR(7)  NULL,
  pair_key   VARCHAR(17) NULL,
  created_by CHAR(8)     NOT NULL,
  created_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (room_id),
  UNIQUE KEY uq_chat_room_pair (pair_key),
  CONSTRAINT ck_chat_room_id CHECK (room_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_chat_room_user FOREIGN KEY (created_by) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- トークに入っている人と、どこまで読んだか（left_at が入っている人は ぬけた人）
CREATE TABLE IF NOT EXISTS chat_member (
  room_id      CHAR(8)  NOT NULL,
  user_id      CHAR(8)  NOT NULL,
  joined_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  left_at      DATETIME NULL,
  last_read_at DATETIME NULL,
  PRIMARY KEY (room_id, user_id),
  CONSTRAINT fk_chat_member_room FOREIGN KEY (room_id) REFERENCES chat_room (room_id),
  CONSTRAINT fk_chat_member_user FOREIGN KEY (user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- メッセージ　message_type：0 文 ／ 1 問題 ／ 2 コード ／ 9 お知らせ（送った人は NULL）
CREATE TABLE IF NOT EXISTS chat_message (
  message_id     CHAR(8)       NOT NULL,
  room_id        CHAR(8)       NOT NULL,
  sender_user_id CHAR(8)       NULL,
  message_type   TINYINT(1)    NOT NULL,
  body           VARCHAR(2000) NULL,
  quiz_id        CHAR(8)       NULL,
  code_text      TEXT          NULL,
  code_lang      VARCHAR(30)   NULL,
  sent_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at     DATETIME      NULL,
  PRIMARY KEY (message_id),
  KEY ix_chat_message_room_sent (room_id, sent_at),   -- トークを開くとき room_id と sent_at で さがす
  CONSTRAINT ck_chat_message_id CHECK (message_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_chat_message_room FOREIGN KEY (room_id) REFERENCES chat_room (room_id),
  CONSTRAINT fk_chat_message_user FOREIGN KEY (sender_user_id) REFERENCES user (user_id),
  CONSTRAINT fk_chat_message_quiz FOREIGN KEY (quiz_id) REFERENCES quiz (quiz_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ピン止めしたメッセージ（人ごとに ちがう）
CREATE TABLE IF NOT EXISTS message_pin (
  user_id    CHAR(8)  NOT NULL,
  message_id CHAR(8)  NOT NULL,
  pinned_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, message_id),
  CONSTRAINT fk_message_pin_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_message_pin_message FOREIGN KEY (message_id) REFERENCES chat_message (message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 自分で作る トークの分類（例：クラス・部活）。同じ人が 同じ名前の分類は 作れない
CREATE TABLE IF NOT EXISTS talk_category (
  category_id   CHAR(8)     NOT NULL,
  user_id       CHAR(8)     NOT NULL,
  category_name VARCHAR(12) NOT NULL,
  created_at    DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_talk_category_name (user_id, category_name),
  CONSTRAINT ck_talk_category_id CHECK (category_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_talk_category_user FOREIGN KEY (user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- どの分類に どのトークを入れたか（分類を消したら いっしょに消える）
CREATE TABLE IF NOT EXISTS talk_category_item (
  category_id CHAR(8) NOT NULL,
  room_id     CHAR(8) NOT NULL,
  PRIMARY KEY (category_id, room_id),
  CONSTRAINT fk_talk_category_item_category FOREIGN KEY (category_id) REFERENCES talk_category (category_id) ON DELETE CASCADE,
  CONSTRAINT fk_talk_category_item_room FOREIGN KEY (room_id) REFERENCES chat_room (room_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 分類のタブの順番（「すべて」は いつも左はしなので入れない）
--   tab_key：solo 個人 ／ fav お気に入り ／ unread 未読 ／ online オンライン ／ rooms グループ ／ cat:<category_id> 自分で作った分類
CREATE TABLE IF NOT EXISTS talk_tab_order (
  user_id    CHAR(8)     NOT NULL,
  tab_key    VARCHAR(20) NOT NULL,
  sort_order INT         NOT NULL,
  PRIMARY KEY (user_id, tab_key),
  CONSTRAINT fk_talk_tab_order_user FOREIGN KEY (user_id) REFERENCES user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ───────────────────────────────────────────────────────────────
--  6. 学習の記録・アチーブ
-- ───────────────────────────────────────────────────────────────

-- アプリを開いていた時間（日付・時・アプリごとの秒数）。use_hour：0〜23
CREATE TABLE IF NOT EXISTS usage_time (
  user_id  CHAR(8)     NOT NULL,
  use_date DATE        NOT NULL,
  use_hour TINYINT(2)  NOT NULL,
  app_id   VARCHAR(20) NOT NULL,
  seconds  INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, use_date, use_hour, app_id),
  CONSTRAINT fk_usage_time_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_usage_time_app FOREIGN KEY (app_id) REFERENCES app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- アプリの中で何をしていたかの時間（例：quiz の make 問題を作る・answer 問題を解く）
--   time_key は home_setting/<アプリ>.js の time の id
CREATE TABLE IF NOT EXISTS study_time (
  user_id    CHAR(8)     NOT NULL,
  app_id     VARCHAR(20) NOT NULL,
  time_key   VARCHAR(30) NOT NULL,
  study_date DATE        NOT NULL,
  seconds    INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, app_id, time_key, study_date),
  CONSTRAINT fk_study_time_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_study_time_app FOREIGN KEY (app_id) REFERENCES app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- アプリごとの大事な数（例：quiz の answered 解答した問題）
--   stat_key は home_setting/<アプリ>.js の stats の id
CREATE TABLE IF NOT EXISTS user_stat (
  user_id    CHAR(8)     NOT NULL,
  app_id     VARCHAR(20) NOT NULL,
  stat_key   VARCHAR(30) NOT NULL,
  stat_value INT         NOT NULL DEFAULT 0,
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, app_id, stat_key),
  CONSTRAINT fk_user_stat_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_user_stat_app FOREIGN KEY (app_id) REFERENCES app (app_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ユーザが手に入れたアチーブと、数をためるアチーブの今の数
--   unlocked_at が NULL なら まだ手に入れていない（progress だけ たまっている）
CREATE TABLE IF NOT EXISTS user_achievement (
  user_id        CHAR(8)  NOT NULL,
  achievement_id CHAR(8)  NOT NULL,
  progress       INT      NOT NULL DEFAULT 0,
  unlocked_at    DATETIME NULL,
  PRIMARY KEY (user_id, achievement_id),
  CONSTRAINT fk_user_achievement_user FOREIGN KEY (user_id) REFERENCES user (user_id),
  CONSTRAINT fk_user_achievement_achievement FOREIGN KEY (achievement_id) REFERENCES achievement (achievement_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
