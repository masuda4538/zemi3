-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：ユーザまわりの テスト用の データ（MariaDB）
--  先に 01_create_tables.sql で テーブルを作ってから、からの テーブルに 1 回だけ 流す
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\02_sample_data.sql"
--  入れるもの：core_gender 性別 4 ／ core_user ユーザ 15 人 ／ core_language 言語・試験 10 ／ core_user_language ／ core_login_history
--  ※ 同じ ID の行が もう あると「Duplicate entry」の エラーになる（2 回目は 流さない）
--  ※ 日時は、この SQL を 流した 日時（@now）を もとに 入れる（「3 日前の 19:00」「30 分前」など）
--     いつ 入れなおしても、今日・今週の データが ある。オンラインの 人は 流してから 5 分くらいの あいだ オンラインに 見える
--  ※ ID は 英数字 8 けた（大文字と数字。見まちがえやすい 0・O・1・I・L は 使っていない）
--     下の core_user の 一覧に、だれが どの ID かを 書いてある
--  ※ 名前は ぜんぶ 架空の人。外国の人（スミス・王・ガルシア）は 本名を そのまま、読みを カタカナで 入れている
--  ※ パスワードは テスト用に そのままの文字（全員 password1）。本当は ハッシュにして入れる
--  ※ メールアドレスは 見本用の example.com（本当には 届かない アドレス）
-- ═══════════════════════════════════════════════════════════════
USE zemi3;
SET NAMES utf8mb4;
SET @now = NOW();         -- 流した 日時
SET @today = CURDATE();   -- 流した 日
START TRANSACTION;   -- mariadb コマンドで 流して とちゅうで エラーが出たら、それまでの分も 入らない（最後の COMMIT で まとめて 入る）

-- ───────────────────────────────────────────────────────────────
--  1. 性別
-- ───────────────────────────────────────────────────────────────
INSERT INTO core_gender (gender_id, gender_name) VALUES
  (1, '男性'),
  (2, '女性'),
  (3, 'その他'),
  (9, '回答しない');

-- ───────────────────────────────────────────────────────────────
--  2. ユーザ（15 人）
--    user_name は ニックネーム。本名は 姓・名（漢字 ／ 外国の人は 本名）と、その カタカナ
--    だれが どの ID かは 行の右の コメント。オンラインの人は last_active_at が 流した 日時の すぐ前
-- ───────────────────────────────────────────────────────────────
INSERT INTO core_user (user_id, user_name, last_name, first_name, last_name_kana, first_name_kana, email, password, birthday, gender, avatar_url, is_deleted, created_at, updated_at, deleted_at, last_login_at, last_active_at, user_color) VALUES
  ('2SANCG3F', 'nkc', '中川', '健一', 'ナカガワ', 'ケンイチ', 'nkc@example.com', 'password1', '2005-04-12', 9, 'images/avatar/2SANCG3F.png', 0, TIMESTAMP(@today - INTERVAL 60 DAY, '09:00:00'), @now - INTERVAL 30 MINUTE, NULL, @now - INTERVAL 30 MINUTE, @now - INTERVAL 0 MINUTE, '#2563eb'),   -- 中川 健一（nkc） オンライン
  ('DT5UGNFU', 'たろう', '田中', '太郎', 'タナカ', 'タロウ', 'taro@example.com', 'password1', '2005-06-03', 1, 'images/avatar/DT5UGNFU.png', 0, TIMESTAMP(@today - INTERVAL 57 DAY, '10:07:00'), @now - INTERVAL 37 MINUTE, NULL, @now - INTERVAL 37 MINUTE, @now - INTERVAL 1 MINUTE, '#3b82f6'),   -- 田中 太郎（たろう） オンライン
  ('XM7ANXC7', 'はなこ', '山田', '花子', 'ヤマダ', 'ハナコ', 'hanako@example.com', 'password1', '2005-09-21', 2, 'images/avatar/XM7ANXC7.png', 0, TIMESTAMP(@today - INTERVAL 54 DAY, '11:14:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '10:22:00'), NULL, TIMESTAMP(@today - INTERVAL 3 DAY, '10:22:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '10:22:00'), '#ec4899'),   -- 山田 花子（はなこ）
  ('VNF7Z9PV', 'じろう', '鈴木', '次郎', 'スズキ', 'ジロウ', 'jiro@example.com', 'password1', '2006-01-15', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 51 DAY, '12:21:00'), @now - INTERVAL 51 MINUTE, NULL, @now - INTERVAL 51 MINUTE, @now - INTERVAL 3 MINUTE, '#22c55e'),   -- 鈴木 次郎（じろう） オンライン
  ('ARTU9PGA', 'ゆき', '佐藤', '由紀', 'サトウ', 'ユキ', 'yuki@example.com', 'password1', '2005-12-08', 2, NULL, 0, TIMESTAMP(@today - INTERVAL 48 DAY, '13:28:00'), TIMESTAMP(@today - INTERVAL 1 DAY, '09:44:00'), NULL, TIMESTAMP(@today - INTERVAL 1 DAY, '09:44:00'), TIMESTAMP(@today - INTERVAL 1 DAY, '09:44:00'), '#a855f7'),   -- 佐藤 由紀（ゆき）
  ('VK7J4FSB', 'みさき', '高橋', '美咲', 'タカハシ', 'ミサキ', 'misaki@example.com', 'password1', '2005-03-30', 2, 'images/avatar/VK7J4FSB.png', 0, TIMESTAMP(@today - INTERVAL 45 DAY, '14:35:00'), @now - INTERVAL 65 MINUTE, NULL, @now - INTERVAL 65 MINUTE, @now - INTERVAL 1 MINUTE, '#14b8a6'),   -- 高橋 美咲（みさき） オンライン
  ('VZGCA869', 'そうた', '伊藤', '蒼太', 'イトウ', 'ソウタ', 'sota@example.com', 'password1', '2006-02-11', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 42 DAY, '15:42:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '08:06:00'), NULL, TIMESTAMP(@today - INTERVAL 3 DAY, '08:06:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '08:06:00'), '#f97316'),   -- 伊藤 蒼太（そうた）
  ('3HEAZ3CB', 'りん', '渡辺', '凛', 'ワタナベ', 'リン', 'rin@example.com', 'password1', '2005-07-19', 3, NULL, 0, TIMESTAMP(@today - INTERVAL 39 DAY, '16:49:00'), @now - INTERVAL 79 MINUTE, NULL, @now - INTERVAL 79 MINUTE, @now - INTERVAL 3 MINUTE, '#eab308'),   -- 渡辺 凛（りん） オンライン
  ('F83A82H5', 'けんた', '小林', '健太', 'コバヤシ', 'ケンタ', 'kenta@example.com', 'password1', '2004-11-02', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 36 DAY, '09:56:00'), TIMESTAMP(@today - INTERVAL 1 DAY, '10:28:00'), NULL, TIMESTAMP(@today - INTERVAL 1 DAY, '10:28:00'), TIMESTAMP(@today - INTERVAL 1 DAY, '10:28:00'), '#0ea5e9'),   -- 小林 健太（けんた）
  ('NFTM5FHY', 'さくら', '加藤', 'さくら', 'カトウ', 'サクラ', 'sakura@example.com', 'password1', '2005-04-01', 2, 'images/avatar/NFTM5FHY.png', 0, TIMESTAMP(@today - INTERVAL 33 DAY, '10:03:00'), @now - INTERVAL 93 MINUTE, NULL, @now - INTERVAL 93 MINUTE, @now - INTERVAL 1 MINUTE, '#f43f5e'),   -- 加藤 さくら（さくら） オンライン
  ('95DBYVDN', 'ひろと', '吉田', '大翔', 'ヨシダ', 'ヒロト', 'hiroto@example.com', 'password1', '2005-08-25', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 30 DAY, '11:10:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '09:50:00'), NULL, TIMESTAMP(@today - INTERVAL 3 DAY, '09:50:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '09:50:00'), '#6366f1'),   -- 吉田 大翔（ひろと）
  ('7YXW8YEX', 'エミリー', 'Smith', 'Emily Rose', 'スミス', 'エミリー・ローズ', 'emily@example.com', 'password1', '2006-03-03', 2, NULL, 0, TIMESTAMP(@today - INTERVAL 27 DAY, '12:17:00'), TIMESTAMP(@today - INTERVAL 4 DAY, '10:01:00'), NULL, TIMESTAMP(@today - INTERVAL 4 DAY, '10:01:00'), TIMESTAMP(@today - INTERVAL 4 DAY, '10:01:00'), '#06b6d4'),   -- Smith Emily Rose（エミリー）
  ('BSK625VX', 'ゆうと', '山本', '悠斗', 'ヤマモト', 'ユウト', 'yuto@example.com', 'password1', '2005-10-10', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 24 DAY, '13:24:00'), @now - INTERVAL 114 MINUTE, NULL, @now - INTERVAL 114 MINUTE, @now - INTERVAL 0 MINUTE, '#84cc16'),   -- 山本 悠斗（ゆうと） オンライン
  ('UVTHAJ5H', 'めい', '王', '美玲', 'ワン', 'メイリン', 'mei@example.com', 'password1', '2005-05-05', 2, NULL, 0, TIMESTAMP(@today - INTERVAL 21 DAY, '14:31:00'), TIMESTAMP(@today - INTERVAL 2 DAY, '09:23:00'), NULL, TIMESTAMP(@today - INTERVAL 2 DAY, '09:23:00'), TIMESTAMP(@today - INTERVAL 2 DAY, '09:23:00'), '#d946ef'),   -- 王 美玲（めい）
  ('7GQJUVHQ', 'カルロス', 'Garcia', 'Carlos Miguel', 'ガルシア', 'カルロス・ミゲル', 'carlos@example.com', 'password1', '2004-12-24', 1, NULL, 0, TIMESTAMP(@today - INTERVAL 18 DAY, '15:38:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '10:34:00'), NULL, TIMESTAMP(@today - INTERVAL 3 DAY, '10:34:00'), TIMESTAMP(@today - INTERVAL 3 DAY, '10:34:00'), '#78716c');   -- Garcia Carlos Miguel（カルロス）

-- ───────────────────────────────────────────────────────────────
--  3. 言語・試験（はじめに 入れておく 9 こ ＋ ユーザが 追加した 1 こ）
-- ───────────────────────────────────────────────────────────────
INSERT INTO core_language (language_id, language_name, language_kind, created_by, created_at) VALUES
  ('JHF4FBQD', 'Python', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('TPMKKR49', 'Java', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('9X3399WC', 'JavaScript', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('YXDUQP2N', 'C', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('QJQRY2Q2', 'C#', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('8N899CSW', 'PHP', 0, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('M5QWX5AM', 'ITパスポート試験', 1, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('CEX3K784', '基本情報技術者試験', 1, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('Y7HXXFRY', '応用情報技術者試験', 1, NULL, TIMESTAMP(@today - INTERVAL 90 DAY, '09:00:00')),
  ('AT3GSUNG', 'Rust', 0, 'DT5UGNFU', TIMESTAMP(@today - INTERVAL 40 DAY, '12:00:00'));   -- 田中 太郎（たろう）さんが 追加した言語

-- ───────────────────────────────────────────────────────────────
--  4. ユーザが えらんだ 言語・試験 ／ ログイン履歴
-- ───────────────────────────────────────────────────────────────
INSERT INTO core_user_language (user_id, language_id, created_at) VALUES
  ('2SANCG3F', 'M5QWX5AM', TIMESTAMP(@today - INTERVAL 50 DAY, '10:00:00')),
  ('DT5UGNFU', 'JHF4FBQD', TIMESTAMP(@today - INTERVAL 47 DAY, '10:00:00')),
  ('DT5UGNFU', 'M5QWX5AM', TIMESTAMP(@today - INTERVAL 47 DAY, '10:00:00')),
  ('XM7ANXC7', 'YXDUQP2N', TIMESTAMP(@today - INTERVAL 44 DAY, '10:00:00')),
  ('XM7ANXC7', '9X3399WC', TIMESTAMP(@today - INTERVAL 44 DAY, '10:00:00')),
  ('VNF7Z9PV', 'TPMKKR49', TIMESTAMP(@today - INTERVAL 41 DAY, '10:00:00')),
  ('VNF7Z9PV', 'JHF4FBQD', TIMESTAMP(@today - INTERVAL 41 DAY, '10:00:00')),
  ('VNF7Z9PV', 'Y7HXXFRY', TIMESTAMP(@today - INTERVAL 41 DAY, '10:00:00')),
  ('ARTU9PGA', '8N899CSW', TIMESTAMP(@today - INTERVAL 38 DAY, '10:00:00')),
  ('ARTU9PGA', 'CEX3K784', TIMESTAMP(@today - INTERVAL 38 DAY, '10:00:00')),
  ('VK7J4FSB', 'JHF4FBQD', TIMESTAMP(@today - INTERVAL 35 DAY, '10:00:00')),
  ('VK7J4FSB', 'TPMKKR49', TIMESTAMP(@today - INTERVAL 35 DAY, '10:00:00')),
  ('VK7J4FSB', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 35 DAY, '10:00:00')),
  ('VZGCA869', 'TPMKKR49', TIMESTAMP(@today - INTERVAL 32 DAY, '10:00:00')),
  ('3HEAZ3CB', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 29 DAY, '10:00:00')),
  ('F83A82H5', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 26 DAY, '10:00:00')),
  ('NFTM5FHY', 'CEX3K784', TIMESTAMP(@today - INTERVAL 23 DAY, '10:00:00')),
  ('NFTM5FHY', 'Y7HXXFRY', TIMESTAMP(@today - INTERVAL 23 DAY, '10:00:00')),
  ('95DBYVDN', 'CEX3K784', TIMESTAMP(@today - INTERVAL 20 DAY, '10:00:00')),
  ('95DBYVDN', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 20 DAY, '10:00:00')),
  ('95DBYVDN', '8N899CSW', TIMESTAMP(@today - INTERVAL 20 DAY, '10:00:00')),
  ('7YXW8YEX', 'TPMKKR49', TIMESTAMP(@today - INTERVAL 17 DAY, '10:00:00')),
  ('BSK625VX', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 14 DAY, '10:00:00')),
  ('BSK625VX', 'TPMKKR49', TIMESTAMP(@today - INTERVAL 14 DAY, '10:00:00')),
  ('BSK625VX', 'JHF4FBQD', TIMESTAMP(@today - INTERVAL 14 DAY, '10:00:00')),
  ('UVTHAJ5H', 'QJQRY2Q2', TIMESTAMP(@today - INTERVAL 11 DAY, '10:00:00')),
  ('7GQJUVHQ', 'YXDUQP2N', TIMESTAMP(@today - INTERVAL 8 DAY, '10:00:00')),
  ('7GQJUVHQ', '8N899CSW', TIMESTAMP(@today - INTERVAL 8 DAY, '10:00:00')),
  ('7GQJUVHQ', '9X3399WC', TIMESTAMP(@today - INTERVAL 8 DAY, '10:00:00')),
  ('DT5UGNFU', 'AT3GSUNG', TIMESTAMP(@today - INTERVAL 40 DAY, '12:00:00'));

INSERT INTO core_login_history (user_id, login_date) VALUES
  ('2SANCG3F', @today),
  ('2SANCG3F', @today - INTERVAL 1 DAY),
  ('2SANCG3F', @today - INTERVAL 2 DAY),
  ('2SANCG3F', @today - INTERVAL 3 DAY),
  ('2SANCG3F', @today - INTERVAL 5 DAY),
  ('2SANCG3F', @today - INTERVAL 6 DAY),
  ('2SANCG3F', @today - INTERVAL 8 DAY),
  ('2SANCG3F', @today - INTERVAL 9 DAY),
  ('2SANCG3F', @today - INTERVAL 12 DAY),
  ('DT5UGNFU', @today),
  ('DT5UGNFU', @today - INTERVAL 1 DAY),
  ('DT5UGNFU', @today - INTERVAL 3 DAY),
  ('DT5UGNFU', @today - INTERVAL 7 DAY),
  ('DT5UGNFU', @today - INTERVAL 8 DAY),
  ('DT5UGNFU', @today - INTERVAL 10 DAY),
  ('DT5UGNFU', @today - INTERVAL 11 DAY),
  ('DT5UGNFU', @today - INTERVAL 13 DAY),
  ('XM7ANXC7', @today - INTERVAL 3 DAY),
  ('XM7ANXC7', @today - INTERVAL 4 DAY),
  ('XM7ANXC7', @today - INTERVAL 8 DAY),
  ('XM7ANXC7', @today - INTERVAL 9 DAY),
  ('VNF7Z9PV', @today),
  ('VNF7Z9PV', @today - INTERVAL 1 DAY),
  ('VNF7Z9PV', @today - INTERVAL 2 DAY),
  ('VNF7Z9PV', @today - INTERVAL 5 DAY),
  ('VNF7Z9PV', @today - INTERVAL 7 DAY),
  ('VNF7Z9PV', @today - INTERVAL 8 DAY),
  ('VNF7Z9PV', @today - INTERVAL 9 DAY),
  ('VNF7Z9PV', @today - INTERVAL 10 DAY),
  ('VNF7Z9PV', @today - INTERVAL 13 DAY),
  ('ARTU9PGA', @today - INTERVAL 1 DAY),
  ('ARTU9PGA', @today - INTERVAL 2 DAY),
  ('ARTU9PGA', @today - INTERVAL 3 DAY),
  ('ARTU9PGA', @today - INTERVAL 4 DAY),
  ('ARTU9PGA', @today - INTERVAL 5 DAY),
  ('ARTU9PGA', @today - INTERVAL 6 DAY),
  ('ARTU9PGA', @today - INTERVAL 9 DAY),
  ('ARTU9PGA', @today - INTERVAL 13 DAY),
  ('VK7J4FSB', @today),
  ('VK7J4FSB', @today - INTERVAL 1 DAY),
  ('VK7J4FSB', @today - INTERVAL 3 DAY),
  ('VK7J4FSB', @today - INTERVAL 6 DAY),
  ('VK7J4FSB', @today - INTERVAL 7 DAY),
  ('VK7J4FSB', @today - INTERVAL 8 DAY),
  ('VK7J4FSB', @today - INTERVAL 9 DAY),
  ('VK7J4FSB', @today - INTERVAL 11 DAY),
  ('VK7J4FSB', @today - INTERVAL 12 DAY),
  ('VZGCA869', @today - INTERVAL 2 DAY),
  ('VZGCA869', @today - INTERVAL 3 DAY),
  ('VZGCA869', @today - INTERVAL 6 DAY),
  ('VZGCA869', @today - INTERVAL 7 DAY),
  ('3HEAZ3CB', @today),
  ('3HEAZ3CB', @today - INTERVAL 1 DAY),
  ('3HEAZ3CB', @today - INTERVAL 6 DAY),
  ('3HEAZ3CB', @today - INTERVAL 8 DAY),
  ('3HEAZ3CB', @today - INTERVAL 9 DAY),
  ('3HEAZ3CB', @today - INTERVAL 10 DAY),
  ('3HEAZ3CB', @today - INTERVAL 13 DAY),
  ('F83A82H5', @today - INTERVAL 1 DAY),
  ('F83A82H5', @today - INTERVAL 4 DAY),
  ('F83A82H5', @today - INTERVAL 5 DAY),
  ('F83A82H5', @today - INTERVAL 6 DAY),
  ('F83A82H5', @today - INTERVAL 10 DAY),
  ('NFTM5FHY', @today),
  ('NFTM5FHY', @today - INTERVAL 3 DAY),
  ('NFTM5FHY', @today - INTERVAL 4 DAY),
  ('NFTM5FHY', @today - INTERVAL 8 DAY),
  ('NFTM5FHY', @today - INTERVAL 9 DAY),
  ('NFTM5FHY', @today - INTERVAL 10 DAY),
  ('NFTM5FHY', @today - INTERVAL 12 DAY),
  ('NFTM5FHY', @today - INTERVAL 13 DAY),
  ('95DBYVDN', @today - INTERVAL 1 DAY),
  ('95DBYVDN', @today - INTERVAL 2 DAY),
  ('95DBYVDN', @today - INTERVAL 3 DAY),
  ('95DBYVDN', @today - INTERVAL 5 DAY),
  ('95DBYVDN', @today - INTERVAL 6 DAY),
  ('95DBYVDN', @today - INTERVAL 9 DAY),
  ('95DBYVDN', @today - INTERVAL 10 DAY),
  ('95DBYVDN', @today - INTERVAL 11 DAY),
  ('7YXW8YEX', @today - INTERVAL 2 DAY),
  ('7YXW8YEX', @today - INTERVAL 4 DAY),
  ('7YXW8YEX', @today - INTERVAL 5 DAY),
  ('7YXW8YEX', @today - INTERVAL 7 DAY),
  ('7YXW8YEX', @today - INTERVAL 10 DAY),
  ('7YXW8YEX', @today - INTERVAL 11 DAY),
  ('7YXW8YEX', @today - INTERVAL 13 DAY),
  ('BSK625VX', @today),
  ('BSK625VX', @today - INTERVAL 1 DAY),
  ('BSK625VX', @today - INTERVAL 2 DAY),
  ('BSK625VX', @today - INTERVAL 4 DAY),
  ('BSK625VX', @today - INTERVAL 5 DAY),
  ('BSK625VX', @today - INTERVAL 6 DAY),
  ('BSK625VX', @today - INTERVAL 8 DAY),
  ('BSK625VX', @today - INTERVAL 12 DAY),
  ('BSK625VX', @today - INTERVAL 13 DAY),
  ('UVTHAJ5H', @today - INTERVAL 2 DAY),
  ('UVTHAJ5H', @today - INTERVAL 5 DAY),
  ('UVTHAJ5H', @today - INTERVAL 6 DAY),
  ('UVTHAJ5H', @today - INTERVAL 7 DAY),
  ('UVTHAJ5H', @today - INTERVAL 8 DAY),
  ('UVTHAJ5H', @today - INTERVAL 12 DAY),
  ('7GQJUVHQ', @today - INTERVAL 1 DAY),
  ('7GQJUVHQ', @today - INTERVAL 2 DAY),
  ('7GQJUVHQ', @today - INTERVAL 3 DAY),
  ('7GQJUVHQ', @today - INTERVAL 4 DAY),
  ('7GQJUVHQ', @today - INTERVAL 5 DAY),
  ('7GQJUVHQ', @today - INTERVAL 6 DAY),
  ('7GQJUVHQ', @today - INTERVAL 7 DAY),
  ('7GQJUVHQ', @today - INTERVAL 12 DAY);

COMMIT;   -- ここで まとめて 入る
