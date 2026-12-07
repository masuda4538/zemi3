-- ═══════════════════════════════════════════════════════════════
--  デジタル図鑑（zukan）：図鑑の テーブルだけを 消す SQL（やり直し用・手で 流すときだけ）
--  ※ 共通の きまりで「DROP は 入れない」ので、テーブルを 作る SQL とは 別ファイルに している
--  ※ 消えるのは 図鑑の 4 つだけ。ほかの アプリ・ユーザまわりの テーブルは そのまま
--  ※ 図鑑の データは ぜんぶ 消える
--  ※ 外部キーが あるので、子（説明・関連）→ 親（タグ・単語）の 順に 消す
--
--  使い方（PowerShell で、zemi3 フォルダーにいるとき）
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < src\system\application\zukan\zukan_drop_tables.sql"
--    そのあと zukan_create_tables.sql → zukan_sample_data.sql の 順に 流す
-- ═══════════════════════════════════════════════════════════════
USE zemi3;

DROP TABLE IF EXISTS zukan_word_tag;
DROP TABLE IF EXISTS zukan_description;
DROP TABLE IF EXISTS zukan_tag;
DROP TABLE IF EXISTS zukan_word;
