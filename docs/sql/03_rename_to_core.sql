-- ═══════════════════════════════════════════════════════════════
--  学習支援アプリ（zemi3）：前の 名前の テーブルを core_ の 名前に 変える SQL（MariaDB）
--    gender → core_gender ／ user → core_user ／ language → core_language
--    user_language → core_user_language ／ login_history → core_login_history
--
--  ・前の 01_create_tables.sql（core_ が つく前）で DB を 作った PC だけ 流す（1 回だけ）
--    新しく 作る PC は 01 → 02 を 流せば、はじめから core_ の 名前で できる（これは いらない）
--  ・名前を 変えるだけ（RENAME TABLE）。入っている データ・ID・つながり（外部キー）は そのまま
--  ・消す命令（DROP・DELETE）は 入れていません
--  ・5 つ まとめて 変える。1 つでも 失敗したら どれも 変わらない（とちゅうで 止まらない）
--
--  使い方（PowerShell で、zemi3 フォルダーにいるとき。パスワードを聞かれたら MariaDB の root のパスワード）
--    cmd /c "mariadb -u root -p --default-character-set=utf8mb4 < docs\sql\03_rename_to_core.sql"
--
--  エラーが 出たとき
--    Table 'zemi3.gender' doesn't exist … もう core_ に なっている（2 回目）か、DB が まだ ない。
--                                         もう core_ なら そのままで OK。DB が ないなら 01 → 02 を 流す
--    Table 'core_gender' already exists … core_ の テーブルが もう ある（01 を 先に 流した など）。
--                                         どちらを 使うか 決めて、いらない ほうを 自分で 消してから もう一度
--  たしかめ方：mariadb -u root -p -e "SHOW TABLES FROM zemi3"  → core_ の 5 つが 出れば OK
-- ═══════════════════════════════════════════════════════════════
USE zemi3;

RENAME TABLE
  gender        TO core_gender,
  user          TO core_user,
  language      TO core_language,
  user_language TO core_user_language,
  login_history TO core_login_history;

SHOW TABLES;   -- 変わったか 見る（core_ の 5 つが 出る）
