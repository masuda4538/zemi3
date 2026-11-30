# プログラム学習：Rust の使い方

このメモは 読むだけのファイルです（アプリの動きには 関係しません）。
プログラム学習の Rust は `src/system/application/programming/rust/` に書きます。

---

## 1. しくみ

```
画面（JS）                       Rust（application/programming/rust/）
await app.invoke("関数の名前", { … })
        │
        ▼
rust/main.rs  … 窓口。JS から呼べる関数を ここに「登録」する
        │  mod でつなぐ
        ▼
rust/〇〇.rs  … 中身の処理（ファイル名は自由）
```

- `rust/main.rs` がある アプリは、本体の `src-tauri/build.rs` が 自動で見つけて アプリに組み込みます。
- `npm run tauri dev` を 1 回起動すれば、全部の アプリの Rust が いっしょに動きます。
- どの アプリから呼んだかで 分けているので、ほかの アプリと 同じ関数名でも 大丈夫です。

## 2. 決まり（ここだけは 守る）

| 決まり | 理由 |
|---|---|
| 入口は `rust/main.rs`（名前と場所を 変えない） | 本体が この名前で さがしている |
| ほかの .rs は 名前自由。`main.rs` から `mod ファイル名;` で つなぐ | つないでいない .rs は 使われない |
| JS から呼べるのは `crate::commands![ ]` に書いた関数だけ | ここに書いたものだけを 登録している |
| アプリの中に `src-tauri`・`tauri.conf.json`・`Cargo.toml` を作らない | アプリは 本体の 1 つだけ。別に作ると 動かない |
| `tauri::Builder` や `fn run()` を書かない | 本体（`src-tauri/src/lib.rs`）に 1 つだけ |
| 画面から `window.__TAURI__` で呼ばない。`app.invoke` を使う | `app.invoke` が「どの アプリから」を つけて送る |
| `db_status` という名前の関数は 作らない | 本体の関数（DB に つながっているか）の名前 |
| push する前に、自分の PC で `npm run tauri dev` が 起動するのを 確かめる | だれかの Rust に エラーがあると、全員が 起動できなくなる |

## 3. 関数を足す（3 ステップ）

**① `rust/main.rs` に関数を書いて、上に `#[tauri::command]` を付ける**

```rust
/// 2 つの数を足す
#[tauri::command]
fn add(a: i32, b: i32) -> i32 {
    a + b
}
```

**② いちばん下の `crate::commands![ ]` に 名前を足す（カンマで区切る）**

```rust
crate::commands![ping, add];
```

**③ 画面（JS）から呼ぶ**

```js
const n = await app.invoke("add", { a: 2, b: 3 });   // 5
```

保存すると、`npm run tauri dev` が 自動で Rust を 作り直して、アプリが 開き直します（少し時間がかかります）。

## 4. 引数と 戻り値

- **JS の名前は キャメルケース**：Rust の `user_name` は、JS では `userName` と書く。

  ```js
  await app.invoke("hello", { userName: "たろう" });   // Rust：fn hello(user_name: String)
  ```

- **失敗を返すときは `Result<〇〇, String>`**：`Err("文")` を返すと、JS では エラーになる。

  ```rust
  #[tauri::command]
  fn divide(a: f64, b: f64) -> Result<f64, String> {
      if b == 0.0 { return Err("0 では割れません".into()); }
      Ok(a / b)
  }
  ```
  ```js
  try {
    const x = await app.invoke("divide", { a: 1, b: 0 });
  } catch (err) {
    app.notify({ type: "error", title: String(err) });   // 「0 では割れません」
  }
  ```

- **返せるもの**：`String`・数（`i32`・`i64`・`f64`）・`bool`・`Vec<…>`（JS の 配列）・`Option<…>`（ないときは `null`）・自分で作った 形（下）
- **形（オブジェクト）を返す・受け取る**：`#[derive(Serialize)]`（返す）・`#[derive(Deserialize)]`（受け取る）を付ける。

  ```rust
  use serde::{Deserialize, Serialize};

  #[derive(Serialize)]
  #[serde(rename_all = "camelCase")]   // JS では userId・userName になる
  pub struct Card {
      pub user_id: String,
      pub user_name: String,
  }
  ```

## 5. ファイルを 分ける

`rust/calc.rs` を作った 例：

```rust
// rust/calc.rs
pub fn twice(n: i32) -> i32 { n * 2 }          // main.rs から使わせる関数には pub を付ける
```
```rust
// rust/main.rs
mod calc;   // calc.rs を つなぐ

#[tauri::command]
fn double(n: i32) -> i32 { calc::twice(n) }
```

- calc.rs の中に `#[tauri::command]` の関数を書いて そのまま登録したいときは、`main.rs` に `use calc::*;` も書いて、`crate::commands![ ]` には **名前だけ** を書く（`calc::関数名` とは 書けない）。
- フォルダーで分けたいときは、`rust/calc/mod.rs` を作って `mod calc;`。

## 6. 時間のかかる処理（async）

DB・ファイル・ネットなど、待つ処理は `async fn` にします（その間 画面が止まらない）。

```rust
#[tauri::command]
async fn slow() -> Result<String, String> {
    tokio::time::sleep(std::time::Duration::from_secs(1)).await;
    Ok("おわり".into())
}
```

## 7. アプリ全体（AppHandle）を 受け取るとき

アプリのデータ用フォルダーの 場所を 調べるときなど。`<R: tauri::Runtime>` を付けて `AppHandle<R>` と書きます。

```rust
use tauri::Manager;

#[tauri::command]
fn data_dir<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.display().to_string())
}
```

`<R>` を書かないと「the trait bound `AppHandle: CommandArg<'_, R>` is not satisfied」の エラーになります。

## 8. ライブラリ（クレート）を 使う

本体の `src-tauri/Cargo.toml` の `[dependencies]` に 足します（みんなで使う ファイルなので、足すときは 声をかける）。
今 入っているもの：`serde`・`serde_json`・`tokio`・`reqwest`・`sqlx`（DB）・`chrono`（日時）・`dotenvy`。

## 9. うまくいかないとき

| 出たこと | なおし方 |
|---|---|
| `cannot find macro __cmd__名前` | `crate::commands![ ]` の名前と、関数の名前が ちがう |
| JS で「Rust の『〇〇』が見つかりません」 | `crate::commands![ ]` に 書き忘れ。または 保存のあと まだ 作り直していない |
| JS で「npm run tauri dev で開いたアプリの中でだけ呼べます」 | ブラウザ（npm run dev）で 開いている。Rust は アプリの中だけ |
| 作り直されない | `Ctrl + C` で止めて、もう一度 `npm run tauri dev` |
| `the trait bound AppHandle …` | 7 の `<R: tauri::Runtime>` |

書き方の 見本：ホームの `src/system/application/home/rust/`（`main.rs` と `logic.rs`）
DB の データの 取り方は、となりの「DBのデータ取得方法.md」。
