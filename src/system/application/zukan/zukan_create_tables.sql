-- ═══════════════════════════════════════════════════════════════
--  デジタル図鑑（zukan）：テーブルを作る SQL（MariaDB）
--  作るテーブル（4 こ）：zukan_word 単語 ／ zukan_description 説明 ／ zukan_tag タグ ／ zukan_word_tag 単語とタグの関連
--  ※ ER 図（単語・説明・タグ・単語_タグ関連）の とおりに 作る。ほかのアプリ・ユーザまわりの テーブルは ここでは 作らない
--
--  使い方（PowerShell で、zemi3 フォルダーにいるとき。パスワードを聞かれたら MariaDB の root のパスワード）
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < src\system\application\zukan\zukan_create_tables.sql"   … 図鑑の テーブルを作る
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < src\system\application\zukan\zukan_sample_data.sql"     … テスト用の データを入れる（1 回だけ）
--    ※ PowerShell では「<」が 使えないので、cmd /c "…" で コマンドプロンプトに まかせている
--  ※ もう あるもの（DB・テーブル）は作りなおさない（IF NOT EXISTS）。消す命令（DROP）は 入れていません
--     作り直したいときは、別ファイル zukan_drop_tables.sql で 図鑑の 4 つだけ 消してから もう一度 流す
--
--  きまり
--    ・テーブル名は「アプリ名_テーブル名」（zukan_word など）
--    ・文字コードは utf8mb4（日本語と記号がそのまま入る）
--    ・ID（word_id・description_id・tag_id）は ER 図どおり 整数の 自動の番号（INT AUTO_INCREMENT）。行を入れるときは ID を書かなくてよい
--      ※ ゼミ共通の ほかの テーブルは 英数字 8 けた（CHAR(8)）。図鑑も 合わせることに なったら ここを 直す
--    ・単語の 説明は description_id の 小さい順（＝登録した順）で 取り出す。単語の 一覧の 並びは 取り出すときに ORDER BY で 決める
-- ═══════════════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS zemi3 CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE zemi3;
SET NAMES utf8mb4;

-- 単語
--   word_name … 単語名（100 文字まで）。同じ名前は 登録できない（大文字と小文字は 同じ扱い。例：tcp と TCP は 同じ）
CREATE TABLE IF NOT EXISTS zukan_word (
  word_id   INT          NOT NULL AUTO_INCREMENT,
  word_name VARCHAR(100) NOT NULL,
  PRIMARY KEY (word_id),
  UNIQUE KEY uq_zukan_word_name (word_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- タグ
--   tag_name … タグ名（50 文字まで）。同じ名前は 登録できない
CREATE TABLE IF NOT EXISTS zukan_tag (
  tag_id   INT         NOT NULL AUTO_INCREMENT,
  tag_name VARCHAR(50) NOT NULL,
  PRIMARY KEY (tag_id),
  UNIQUE KEY uq_zukan_tag_name (tag_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 説明（1 つの単語に いくつでも）
--   単語を 消すと、その 単語の 説明も いっしょに 消える（ON DELETE CASCADE）
CREATE TABLE IF NOT EXISTS zukan_description (
  description_id INT  NOT NULL AUTO_INCREMENT,
  word_id        INT  NOT NULL,
  content        TEXT NOT NULL,
  PRIMARY KEY (description_id),
  CONSTRAINT fk_zukan_description_word FOREIGN KEY (word_id) REFERENCES zukan_word (word_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 単語と タグの 関連（1 つの単語に いくつものタグ ／ 1 つのタグを いくつもの単語が つかう）。PK は word_id と tag_id の組み合わせ
--   単語を 消すと その 単語の 関連が、タグを 消すと その タグの 関連が いっしょに 消える（単語や タグ そのものは 相手を 消さない）
CREATE TABLE IF NOT EXISTS zukan_word_tag (
  word_id INT NOT NULL,
  tag_id  INT NOT NULL,
  PRIMARY KEY (word_id, tag_id),
  CONSTRAINT fk_zukan_word_tag_word FOREIGN KEY (word_id) REFERENCES zukan_word (word_id) ON DELETE CASCADE,
  CONSTRAINT fk_zukan_word_tag_tag  FOREIGN KEY (tag_id)  REFERENCES zukan_tag  (tag_id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;