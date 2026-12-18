-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：ユーザまわりの テーブルを作る SQL（MariaDB）
--  作るテーブル（5 こ）：core_gender 性別 ／ core_user ユーザ ／ core_language 言語・試験 ／ core_user_language ユーザの言語・試験 ／ core_login_history ログイン履歴
--  ※ フレンド・チャット・記録・アチーブの テーブルは 03_create_app_tables.sql（データは 04_app_sample_data.sql）
--
--  ★ テーブル名の きまり（チームで そろえる）
--    ・システム全体で 使うもの（ログイン・ユーザ・一覧 など）… core_〇〇（src/system/core と 同じ 名前）
--    ・各アプリの もの … アプリの id_〇〇（id は core/page-list.js と 同じ：home_・programming_・research_・zukan_・quiz_・timer_）
--    ・アプリではない 共通の ページ … ページの 名前_〇〇（friends_・records_・achieve_）
--    ・小文字と _ だけ。アプリの id は 略さない。ユーザを 指す 列は user_id（VARCHAR(16)）で core_user.user_id に つなぐ
--    ・アプリの テーブルから core_ の テーブルには つないでよい。ほかの アプリの テーブルには つながない
--  もとにした設計書：docs/DB_テーブル追加.docx（user）・docs/gender_性別テーブル.docx・
--                    docs/テーブル設計書_フレンド・チャット・記録.docx（language・user_language・login_history）
--
--  使い方（PowerShell で、zemi3 フォルダーにいるとき。パスワードを聞かれたら MariaDB の root のパスワード）
--    01 → 02 → 03 → 04 の じゅんに 1 回ずつ 流すと、テーブルが できて テスト用の データが 入る
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\01_create_tables.sql"   … DB「zemi3」と テーブルを作る
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\02_sample_data.sql"     … テスト用の データを入れる（1 回だけ）
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\03_create_app_tables.sql" … フレンド・チャット・記録・アチーブの テーブルを作る
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\04_app_sample_data.sql"  … その テスト用の データを入れる（1 回だけ）
--    ※ PowerShell では「<」が 使えないので、cmd /c "…" で コマンドプロンプトに まかせている
--  ※ もう あるもの（DB・テーブル）は作りなおさない（IF NOT EXISTS）。消す命令（DROP）は 入れていません
--  ※ 入れなおすときは、DB「zemi3」を 自分で 消してから 01 → 02 → 03 → 04 を 流す（前の テーブルが 残っていると 作りなおされない）
--
--  共通のきまり
--    ・文字コードは utf8mb4（日本語と記号がそのまま入る）
--    ・ユーザ ID（user_id）は、新規登録で 自分で 決める（VARCHAR(16)。半角の 英字・数字・「_」で 3〜16 文字。例：taro・nkc_2025）
--      登録画面では、メールアドレスを もとに まだ 使われていない ID を はじめから 入れておく（そのままでも 自分で 変えても よい）
--      ほかの人と 同じ ID は 入らない（PRIMARY KEY。大文字と 小文字は 同じと みなす：Taro と taro は 同じ）
--    ・ほかの 番号の ID（language_id など）は、英数字 8 けた（CHAR(8)。例：K7QD2M4X）。行を入れるときに アプリが 作って入れる
--      自動の番号（AUTO_INCREMENT）は 使わない
--    ・CHECK で 決まった 形 以外を 入れられないようにしている
--    ・gender_id（1・2・3・9）は 番号のまま
--    ・作成日時などは、書かなければ 今の日時が入る（DEFAULT CURRENT_TIMESTAMP）
--    ・画像は DB に入れない。images フォルダーに保存して、DB には 場所（例：images/avatar/xxx.png）だけ入れる
-- ═══════════════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS zemi3 CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE zemi3;
SET NAMES utf8mb4;   -- 下の カタカナの きまり（CHECK）を 正しく 送るため

-- 性別（core_user.gender が指す 一覧）  1 男性 ／ 2 女性 ／ 3 その他 ／ 9 回答しない
CREATE TABLE IF NOT EXISTS core_gender (
  gender_id   INT(3)      NOT NULL,
  gender_name VARCHAR(20) NOT NULL,
  PRIMARY KEY (gender_id),
  UNIQUE KEY uq_gender_name (gender_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ユーザ
--   user_name       … ニックネーム（呼び名。広場や フレンド一覧に出す。例：たろう）
--   last_name       … 姓（漢字。外国の人は 本名。例：田中 ／ Smith）
--   first_name      … 名（漢字。外国の人は 本名。ミドルネームも ここに。例：太郎 ／ Emily Rose）
--   last_name_kana  … 姓（カタカナ。例：タナカ ／ スミス）
--   first_name_kana … 名（カタカナ。例：タロウ ／ エミリー・ローズ）
--     カタカナの 2 列は、カタカナ・のばす「ー」・中黒「・」・空白 だけ 入れられる（ひらがな・漢字・半角カナ・英字は エラー）
--   last_active_at  … アプリを使っているあいだ ときどき更新（例えば 5 分以内なら「オンライン」）
--   user_color      … 広場のキャラクターとアイコンの丸の色（例：#3b82f6）。NULL なら アプリで決めた色
--   password        … ★ テスト用のデータは そのままの文字。本当は ハッシュ（元にもどせない形）にして入れる
CREATE TABLE IF NOT EXISTS core_user (
  user_id         VARCHAR(16)  NOT NULL,      -- 自分で 決める ID（ログインは メールアドレス）
  user_name       VARCHAR(255) NOT NULL,
  last_name       VARCHAR(100) NOT NULL,
  first_name      VARCHAR(100) NOT NULL,
  last_name_kana  VARCHAR(100) NOT NULL,
  first_name_kana VARCHAR(100) NOT NULL,
  email           VARCHAR(255) NOT NULL,
  password        VARCHAR(255) NOT NULL,
  birthday        DATE         NOT NULL,
  gender          INT(3)       NOT NULL,
  avatar_url      VARCHAR(255) NULL,
  is_deleted      TINYINT(1)   NOT NULL DEFAULT 0,          -- 0 ふつう ／ 1 退会した
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      DATETIME     NULL,
  last_login_at   DATETIME     NULL,
  last_active_at  DATETIME     NULL,
  user_color      VARCHAR(7)   NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_user_email (email),
  CONSTRAINT ck_user_id CHECK (user_id REGEXP '^[A-Za-z0-9_]{3,16}$'),
  CONSTRAINT ck_user_last_name_kana CHECK (last_name_kana REGEXP '^[ァ-ヶー・ 　]+$'),
  CONSTRAINT ck_user_first_name_kana CHECK (first_name_kana REGEXP '^[ァ-ヶー・ 　]+$'),
  CONSTRAINT fk_user_gender FOREIGN KEY (gender) REFERENCES core_gender (gender_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 言語・試験（アカウントでえらぶ一覧。ユーザが追加することもできる）
--   language_kind：0 プログラム言語 ／ 1 試験　　created_by：はじめから入れたものは NULL
CREATE TABLE IF NOT EXISTS core_language (
  language_id   CHAR(8)      NOT NULL,
  language_name VARCHAR(100) NOT NULL,
  language_kind TINYINT(1)   NOT NULL,
  created_by    VARCHAR(16)  NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (language_id),
  UNIQUE KEY uq_language_name (language_name),
  CONSTRAINT ck_language_id CHECK (language_id REGEXP '^[A-Za-z0-9]{8}$'),
  CONSTRAINT fk_language_user FOREIGN KEY (created_by) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ユーザがえらんだ 言語・試験（1 人が いくつもえらべる）。PK は user_id と language_id の組み合わせ
CREATE TABLE IF NOT EXISTS core_user_language (
  user_id     VARCHAR(16) NOT NULL,
  language_id CHAR(8)     NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, language_id),
  CONSTRAINT fk_user_language_user FOREIGN KEY (user_id) REFERENCES core_user (user_id),
  CONSTRAINT fk_user_language_language FOREIGN KEY (language_id) REFERENCES core_language (language_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ログイン履歴（ログインした日。1 日に何回開いても 1 行）。最後にログインした日時は core_user.last_login_at
CREATE TABLE IF NOT EXISTS core_login_history (
  user_id    VARCHAR(16) NOT NULL,
  login_date DATE        NOT NULL,
  PRIMARY KEY (user_id, login_date),
  CONSTRAINT fk_login_history_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
