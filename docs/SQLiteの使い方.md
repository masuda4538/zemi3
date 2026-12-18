# 各アプリで SQLite（PC の 中の データベース）を 使う

このメモは 読むだけのファイルです（アプリの動きには 関係しません）。
どの アプリ（programming・quiz・research・timer・zukan・home）でも、同じ 方法で 使えます。

---

## 1. しくみ

```
各アプリの rust/sqlite.sql   … テーブルを 作る SQL（自分で 書いて 置く）
        │  build.rs が 見つけて アプリに 入れる → 起動したときに 本体が 流す（src-tauri/src/appdb.rs）
        ▼
PC の 中の SQLite（AppData\Roaming\com.nkc-user.tauri-app\zemi3_local.db。全部の アプリで 1 つ）
        ▲                                   ▲
JS：app.sql.query / run / batch       Rust：crate::local::pool()
        │
        └─ -- @sync を つけた テーブルは、MariaDB に つながったら 自動で 送る・もらう（src-tauri/src/sync.rs）
```

- **オフラインでも 使えます**（PC の 中なので）。
- SQLite の 本体は アプリに 入っています（`sqlite3` コマンドを 入れなくても 動く）。
- テーブルの 名前の 頭は **アプリの id**（quiz なら `quiz_〇〇`）。**自分の アプリの テーブルだけ** さわれます。

## 2. テーブルを 作る（rust/sqlite.sql）

自分の アプリの フォルダーに `rust/sqlite.sql` を 作ります（`rust/main.rs` が なくても 大丈夫）。
**ファイルを 足したら、`npm run tauri dev` を 止めて もう一度 起動**します（アプリに 入れなおす ため）。

```sql
-- quiz：自分で 作った 問題の 下書き（PC の 中だけ）
CREATE TABLE IF NOT EXISTS quiz_draft (
  draft_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT    NOT NULL,
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL DEFAULT '',
  updated_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS quiz_draft_user ON quiz_draft (user_id);
```

きまり

| きまり | わけ |
|---|---|
| 名前（テーブル・目じるし）の 頭は `アプリの id_` | ほかの アプリと ぶつからないように。ちがうと ファイルごと 流さない |
| `CREATE TABLE IF NOT EXISTS` で 書く | 起動する たびに 流すので、2 回目からは 作らない |
| 書けるのは `CREATE TABLE`・`CREATE INDEX`・`CREATE TRIGGER`・`ALTER TABLE` だけ | データを 入れるのは JS か Rust で |
| `DROP`（消す）は 書かない | テーブルを 消すのは 自分で 行う（下の 6） |
| 型は `TEXT`・`INTEGER`・`REAL` | 日付・日時は `'2026-12-18'`・`'2026-12-18 10:00:00'` の 文字で 入れる |

**あとから 列を 足す** ときは、ファイルの **いちばん 下に** 足します（前に 足した 列は 2 回目から とばす）。

```sql
ALTER TABLE quiz_draft ADD COLUMN level INTEGER NOT NULL DEFAULT 1;
```

列の 名前・型を 変えたい・列を 消したい ときは、テーブルを 自分で 消して（6）作りなおします。

## 3. JS から 使う（app.sql）

```js
const me = app.user?.userId;   // ログインしている人（ゲストなら null）

// 読む → [{ 列名: 値 }, …]
const rows = await app.sql.query("SELECT * FROM quiz_draft WHERE user_id = ? ORDER BY updated_at DESC", [me]);

// 書く → { changes: 変わった 行の 数, lastId: 入った 行の 番号 }
const r = await app.sql.run("INSERT INTO quiz_draft (user_id, title, body) VALUES (?, ?, ?)", [me, "1 問目", "…"]);
await app.sql.run("UPDATE quiz_draft SET title = ?, updated_at = datetime('now','localtime') WHERE draft_id = ?", ["新しい 題", r.lastId]);
await app.sql.run("DELETE FROM quiz_draft WHERE draft_id = ?", [r.lastId]);

// まとめて 書く（ぜんぶ 成功するか、ぜんぶ やめるか）
await app.sql.batch([
  { sql: "INSERT INTO quiz_draft (user_id, title) VALUES (?, ?)", params: [me, "A"] },
  { sql: "INSERT INTO quiz_draft (user_id, title) VALUES (?, ?)", params: [me, "B"] },
]);

// この アプリの テーブルの 一覧と、sqlite.sql の まちがい
console.log(await app.sql.tables());   // { tables: [{ name, columns, pk, sync, core }], notes: [ … ] }
```

- 値は かならず `?` ＋ 配列で わたす（`"… WHERE id = " + id` のように つなげない）。
- `query` は 読む（SELECT）だけ、`run`・`batch` は 書く（INSERT・UPDATE・DELETE）だけ。1 回に 1 つの SQL。
- まちがいは `try { … } catch (err) { app.notify({ type: "error", title: "保存できませんでした", message: String(err) }) }` で 受け取る。
- ブラウザ（`npm run dev`）では 使えません（`npm run tauri dev` で 開いた アプリの 中だけ）。

## 4. Rust から 使う（rust/main.rs）

```rust
#[tauri::command]
async fn draft_count(user_id: String) -> Result<i64, String> {
    let pool = crate::local::pool()?;   // PC の 中の SQLite を 借りる
    sqlx::query_scalar("SELECT COUNT(*) FROM quiz_draft WHERE user_id = ?")
        .bind(&user_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())
}
```

- 書き方は MariaDB（`crate::db::pool()`。各アプリの メモ「DBのデータ取得方法.md」）と ほぼ 同じ。SQL は SQLite の 書き方。
- Rust からは 自分で 名前の きまりを 守る（JS の app.sql のような しらべは しない）。
- `-- @sync` の テーブルに Rust から 書いた ときは、そのあと `crate::sync::kick();` を 呼ぶと すぐ 送る（呼ばなくても 30 秒以内に 送る）。

## 5. MariaDB にも 送る（-- @sync）

ほかの PC や フレンドと 共有したい データは、CREATE TABLE の **すぐ 上の 行** に `-- @sync` と 書きます。

```sql
-- @sync
CREATE TABLE IF NOT EXISTS quiz_score (
  score_id   TEXT    NOT NULL,   -- アプリが 作る 英数字 8 けた（ほかの PC と かぶらないように）
  user_id    TEXT    NOT NULL,   -- だれの 行か（かならず いる）
  point      INTEGER NOT NULL,
  played_at  TEXT    NOT NULL,
  PRIMARY KEY (score_id)
);
```

- **`user_id` の 列** と **主キー（PRIMARY KEY）** が いります。主キーは `AUTOINCREMENT` の 番号では なく、アプリが 作る ID に します（ほかの PC と かぶるため）。
- 書きかえると 自動で 送る 予定の 箱（sync_outbox）に 入り、MariaDB に つながったら 送ります（オフラインの あいだは ためておく）。
- ログインした とき・起動した とき・5 分ごとに、その人の 行を MariaDB から もらって 入れかえます（ほかの PC で 書いた 分も 入る）。
- **MariaDB にも 同じ 名前・同じ 列の テーブルが いります。** `docs/sql/03_create_app_tables.sql`（と zemi3_remote_server の `sql\03`）に 足して、MariaDB に 流してもらいます。

```sql
CREATE TABLE IF NOT EXISTS quiz_score (
  score_id  CHAR(8)     NOT NULL,
  user_id   VARCHAR(16) NOT NULL,
  point     INT         NOT NULL,
  played_at DATETIME    NOT NULL,
  PRIMARY KEY (score_id),
  CONSTRAINT fk_quiz_score_user FOREIGN KEY (user_id) REFERENCES core_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- MariaDB に テーブルが ない・列が ちがう ときは 送れず、画面の 上に「送れなかったもの」が 出ます（札に のせると わけが 出る）。
- 画像などの バイナリ（BLOB）は 送れません。

## 6. 中身を 見る・作りなおす

- 中身を 見る：`sqlite3 -readonly "$env:APPDATA\com.nkc-user.tauri-app\zemi3_local.db"` → `.tables`・`SELECT * FROM quiz_draft;`
- 管理アプリ（zemi3_remote_server）の ER 図で「SQLite（PC の 中）」を えらぶと、テーブルの 形が 見られる。
- テーブルを 作りなおしたい ときは、アプリを 閉じてから 自分で 消す（`sqlite3` で `DROP TABLE quiz_draft;`）。次に 起動すると sqlite.sql から 作りなおされる。
  まだ MariaDB に 送っていない ものが ある ときは、先に オンラインで 送り終えてから。

## 7. うまくいかないとき

| 出た 文・ようす | 意味 |
|---|---|
| ターミナルに `[SQLite] quiz/rust/sqlite.sql を 流しませんでした：…` | 名前の 頭が ちがう・DROP などの 書けない 文が ある。直して 起動しなおす |
| `「core_user」は さわれません…` | ほかの アプリ・本体の テーブルは さわれない |
| `no such table: quiz_〇〇` | sqlite.sql を 置いた あと 起動しなおしていない・名前が ちがう（`app.sql.tables()` の notes も 見る） |
| `1 回に 1 つの SQL だけ…` | `;` で いくつも 書いた。`app.sql.batch` を 使う |
| `app.sql は、npm run tauri dev で…` | ブラウザで 開いている |
