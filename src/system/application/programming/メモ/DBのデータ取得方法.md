# プログラム学習：DB（MariaDB）の データの 取り方

このメモは 読むだけのファイルです（アプリの動きには 関係しません）。
Rust の 書き方そのものは、となりの「Rust使い方.md」。

---

## 1. しくみ

```
画面（JS）  await app.invoke("user_list")
   │
   ▼
application/programming/rust/main.rs     … #[tauri::command] の関数
   │  let pool = crate::db::pool()?;   ← 本体の接続を 借りる
   ▼
src-tauri/src/db.rs（本体）          … 起動したときに 1 回だけ MariaDB に つないで 持っている
   │  つなぎ先は src-tauri/.env の DATABASE_URL
   ▼
MariaDB（DB：zemi3 ／ ユーザー：zemi3）
```

- 接続（コネクションプール）は 本体に **1 つだけ**。全部の アプリで 使い回します。各アプリで 接続を作らない。
- パスワードは `src-tauri/.env` だけに 書きます（git に入れない）。アプリの プログラムには 書かない。
- **DB が無い・MariaDB が動いていない・.env が無い ときは、つながずに アプリが ふつうに起動します。**
  そのとき `crate::db::pool()` は `Err`（理由の文）を返します。
- つながったか どうかは、`npm run tauri dev` の画面に 出ます。

  ```
  [DB] データベースに つながりました（localhost:3306/zemi3）
  [DB] データベースには つながずに 起動します：MariaDB が動いていないか、…
  ```

## 2. 大本（本体）の接続を 借りる

DB を使う関数の はじめに、この 1 行を書くだけです。接続を 自分で作る必要は ありません。

```rust
let pool = crate::db::pool()?;
```

- `crate::db::pool()` … 本体（`src-tauri/src/db.rs`）が 起動したときに作った 接続を 借ります。
- つながっていれば `Ok(接続)`、つながっていなければ `Err(理由の文)` を返します。
- 最後の `?` で、つながっていないときは その理由を そのまま JS に返して、関数を終わります。
- 借りた `pool` を、下の例のように `.fetch_one(pool)` や `.execute(pool)` に わたして使います。
- 接続の数・つなぎ先・パスワードは 本体が 決めています。アプリの中に `mysql://…` や パスワードを 書かない。

つながっているかだけ 知りたいときは、Rust では `crate::db::is_connected()`（`true` ／ `false`）、画面（JS）では `await app.invoke("db_status")`（6 を見る）。

## 3. 基本の形

```rust
#[tauri::command]
async fn 関数の名前(引数: 型) -> Result<返す型, String> {
    let pool = crate::db::pool()?;                 // ① 接続を借りる（つながっていなければ ここで Err を返す）
    sqlx::query_scalar("SELECT … WHERE 列 = ?")    // ② SQL（値を入れる所は ?）
        .bind(引数)                                 // ③ ? に 値を入れる（? の数だけ、前から順に）
        .fetch_one(pool)                            // ④ 実行して 受け取る
        .await
        .map_err(|e| e.to_string())                 // ⑤ 失敗は 文にして返す
}
```

- DB を使う関数は **`async fn`** にする。
- 戻り値は **`Result<〇〇, String>`** にする（DB に つながっていない・SQL の まちがい を JS に 伝えるため）。
- 作った関数は、`rust/main.rs` の いちばん下の `crate::commands![ ]` に 名前を足す。

## 4. 例

### ① 1 つの値を 取る（`query_scalar` ＋ `fetch_one`）

```rust
#[tauri::command]
async fn user_name(user_id: String) -> Result<String, String> {
    let pool = crate::db::pool()?;
    sqlx::query_scalar("SELECT user_name FROM core_user WHERE user_id = ?")
        .bind(&user_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())
}
```

`fetch_one` は、行が 1 つも なければ Err になる。

### ② あるかもしれない・ないかもしれない（`fetch_optional` → `Option`）

```rust
#[tauri::command]
async fn find_name(user_id: String) -> Result<Option<String>, String> {
    let pool = crate::db::pool()?;
    sqlx::query_scalar("SELECT user_name FROM core_user WHERE user_id = ?")
        .bind(&user_id)
        .fetch_optional(pool)                       // 無ければ None（JS では null）
        .await
        .map_err(|e| e.to_string())
}
```

### ③ 何行も 取る（`query_as` ＋ 形を 作る）

```rust
use chrono::NaiveDateTime;
use serde::Serialize;

/// 1 行の形（列の名前と 同じ名前にする）
#[derive(sqlx::FromRow, Serialize)]
#[serde(rename_all = "camelCase")]                  // JS では userId・userName・avatarUrl・createdAt
pub struct UserRow {
    pub user_id: String,
    pub user_name: String,
    pub avatar_url: Option<String>,                 // NULL が入る列は Option
    pub created_at: NaiveDateTime,                  // DATETIME（JS には "2026-11-30T12:34:56" の文字で届く）
}

#[tauri::command]
async fn user_list() -> Result<Vec<UserRow>, String> {
    let pool = crate::db::pool()?;
    sqlx::query_as::<_, UserRow>(
        "SELECT user_id, user_name, avatar_url, created_at FROM core_user WHERE is_deleted = 0 ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())
}
```

### ④ 足す（INSERT）

```rust
#[tauri::command]
async fn add_login(user_id: String) -> Result<u64, String> {
    let pool = crate::db::pool()?;
    let r = sqlx::query("INSERT INTO core_login_history (user_id, login_date) VALUES (?, CURDATE())")
        .bind(&user_id)
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;
    Ok(r.rows_affected())                           // 入った行の数
}
```

AUTO_INCREMENT で 付いた番号が ほしいときは `r.last_insert_id()`。

### ⑤ 変える（UPDATE）・消す（DELETE）

```rust
#[tauri::command]
async fn rename(user_id: String, user_name: String) -> Result<bool, String> {
    let pool = crate::db::pool()?;
    let r = sqlx::query("UPDATE core_user SET user_name = ? WHERE user_id = ?")
        .bind(&user_name)                           // 1 つ目の ?
        .bind(&user_id)                             // 2 つ目の ?
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;
    Ok(r.rows_affected() > 0)                       // 変わった行が あったか
}
```

消すときも 同じ形（`DELETE FROM … WHERE …`）。ユーザーのように 残しておきたいものは、消さずに `is_deleted = 1` にする。

### ⑥ 数える（COUNT）

```rust
let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM friends_list WHERE user_id = ?")
    .bind(&user_id)
    .fetch_one(pool)
    .await
    .map_err(|e| e.to_string())?;                   // COUNT(*) は i64 で受け取る
```

### ⑦ まとめて 全部 成功させる（トランザクション）

フレンド申請を 承認したら「申請を 1 に変える ＋ friends_list に 2 行 入れる」のように、途中で 失敗したら 全部 やめたいとき。

```rust
let pool = crate::db::pool()?;
let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
sqlx::query("UPDATE friends_request SET status = 1, responded_at = NOW() WHERE request_id = ?")
    .bind(request_id).execute(&mut *tx).await.map_err(|e| e.to_string())?;
sqlx::query("INSERT INTO friends_list (user_id, friend_user_id, created_at, updated_at) VALUES (?, ?, NOW(), NOW()), (?, ?, NOW(), NOW())")
    .bind(&a).bind(&b).bind(&b).bind(&a).execute(&mut *tx).await.map_err(|e| e.to_string())?;
tx.commit().await.map_err(|e| e.to_string())?;      // ここで まとめて 決まる（途中で Err なら 何も変わらない）
```

## 5. 型の 対応表（SQL → Rust）

| SQL の型 | Rust の型 | メモ |
|---|---|---|
| VARCHAR・TEXT | `String` | |
| INT | `i32` | |
| BIGINT | `i64` | COUNT(*) も `i64` |
| TINYINT(1) | `bool` | 0 ／ 1 |
| DATE | `chrono::NaiveDate` | |
| DATETIME | `chrono::NaiveDateTime` | 文字で ほしいときは SQL で `DATE_FORMAT(created_at, '%Y-%m-%d %H:%i')` → `String` |
| NULL が入る列 | `Option<…>` | 例：`Option<String>` |

## 6. 画面（JS）から 呼ぶ

```js
// DB に つながっているか（どの アプリからでも 呼べる。本体の関数）
const st = await app.invoke("db_status");   // { connected: true, message: "つながっています（localhost:3306/zemi3）" }

if (st.connected) {
  try {
    const users = await app.invoke("user_list");          // [{ userId, userName, avatarUrl, createdAt }, …]
    const name = await app.invoke("user_name", { userId: app.user?.userId });
  } catch (err) {
    app.notify({ type: "error", title: "読み込めませんでした", message: String(err) });
  }
} else {
  // DB が ないとき：今までどおり（localStorage や 仮のデータ）で 動かす
}
```

- ログインしている人の ID は `app.user.userId`。
- JS の 引数の名前は キャメルケース（Rust の `user_id` → JS では `userId`）。

## 7. テーブルの 名前の きまり

名前の 頭を 見れば、どこの テーブルか わかるように します（小文字と `_` だけ）。

```
core_〇〇      … システム全体で 使う テーブル（本体の ログイン・ユーザ など。docs/sql/01_create_tables.sql）
programming_〇〇 … この アプリの テーブル（例：programming_progress）
friends_〇〇 ・ records_〇〇 ・ achieve_〇〇 … アプリではない 共通の ページの テーブル
```

今 ある テーブル（システム全体で 使う もの）：

| テーブル | 中身 |
|---|---|
| `core_user` | ユーザ（`user_id`・ニックネーム `user_name`・姓名・カタカナ・メール・アイコンの場所 など） |
| `core_gender` | 性別の 一覧 |
| `core_language` | 言語・試験の 一覧 |
| `core_user_language` | ユーザが えらんだ 言語・試験 |
| `core_login_history` | ログインした日（1 日 1 行） |

- この アプリで テーブルを 作るときは、名前の 頭に **`programming_`** を つける。アプリの id（`core/page-list.js` の id）は 略さない。
- ユーザを 指す 列は `user_id CHAR(8)` にして、`core_user (user_id)` に つなぐ（`FOREIGN KEY`）。
- `core_` の テーブルには つないで よい。ほかの アプリの テーブルには つながない。`core_` の テーブルの 形（列）は かってに 変えない。
- 前の 名前（`user`・`gender` など）で DB を 作った PC は、`docs\sql\03_rename_to_core.sql` を 1 回 流すと 名前だけ 変わる（データは そのまま）。

## 8. 大事なこと

- **SQL に 値を 直接 つなげない**。`format!("… WHERE user_id = '{}'", id)` は ダメ（入力しだいで ほかの データを 読まれたり 消されたりする：SQL インジェクション）。
  値は かならず `?` ＋ `.bind(値)`。
- テーブル名・列名・型は 作る SQL（`docs/sql/01_create_tables.sql`）・設計書と 同じにする。変えたいときは みんなに 相談する。
- ユーザーを表す列は、どの テーブルも `user_id CHAR(8)`（`core_user.user_id` と 同じ。英数字 8 けた）。
- 画像は DB に入れない。`images` フォルダーに置いて、DB には 場所（文字）だけ 入れる。
- テーブルや DB を 消す SQL（DROP・TRUNCATE）は プログラムに 書かない（DB の削除は 手で行う）。

## 9. うまくいかないとき

`crate::db::pool()` の Err の 文（`npm run tauri dev` の画面の [DB] にも 同じ文が出ます）：

| 出た文 | 意味 |
|---|---|
| データベースに つないでいるところです | 起動した直後。少し待って もう一度 |
| データベースに つながっていません（…） | 起動したときに つながらなかった。（ ）の中が 理由。DB の準備・.env を 確かめて、`npm run tauri dev` を 起動し直す |
| `Table 'zemi3.〇〇' doesn't exist` | テーブルを まだ 作っていない（`docs/sql/01_create_tables.sql`）。名前の 頭（`core_`・`programming_`）を わすれていないかも 見る |
| `Table 'zemi3.core_〇〇' doesn't exist` | DB が 前の 名前（`user` など）のまま。`docs\sql\03_rename_to_core.sql` を 1 回 流す |
| `Unknown column '〇〇'` | 列名が 設計書と ちがう |

DB・ユーザー・`.env` の 準備のしかたは、チームで共有している 手順を 見てください。
