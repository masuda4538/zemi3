// ═══════════════════════════════════════════════════════════════
//  データベース（MariaDB）への接続 ★ このファイルは本体の共通部分（ふだんは触らなくて大丈夫です）
//
//  ・アプリを起動したときに、裏で 1 回だけ MariaDB につなぎます（lib.rs の setup から connect_in_background）
//    つなぎ先は src-tauri/.env の DATABASE_URL（例：mysql://zemi3:nkc123@localhost:3306/zemi3）
//    ※ .env は PC ごとのファイル（パスワードが入るので git に入れない）。見本は .env.example
//  ・DB が無い・動いていない・.env が無いときは、つながずに そのまま起動します（アプリは ふつうに使える）
//    つながったか どうかは、npm run tauri dev の画面に [DB] … と出ます
//  ・接続は「コネクションプール」（接続を いくつか用意して 使い回す仕組み）を 1 つだけ作り、全部のアプリで使い回す
//
//  各アプリの rust/main.rs からの使い方（くわしくは 各アプリの メモ/DBのデータ取得方法.md）
//    let pool = crate::db::pool()?;                      // 接続を借りる（つながっていなければ Err：文が入っている）
//    sqlx::query("…").bind(…).execute(pool).await …     // SQL を実行する
//  画面（JS）からは、どのアプリからでも  await app.invoke("db_status")  で つながっているかが分かります
//    → { connected: true/false, message: "…" }   （db_status は 本体の名前。各アプリで同じ名前の関数は作らない）
// ═══════════════════════════════════════════════════════════════
use serde::Serialize;
use sqlx::mysql::{MySqlPool, MySqlPoolOptions};
use std::sync::OnceLock;
use std::time::Duration;

/// つないだ結果（起動してから 1 回だけ決まる）。Ok … 接続 ／ Err … つながなかった理由
static DB: OnceLock<Result<MySqlPool, String>> = OnceLock::new();

/// 接続を借りる。つながっていないときは Err（画面に出せる文）
pub fn pool() -> Result<&'static MySqlPool, String> {
    match DB.get() {
        Some(Ok(pool)) => Ok(pool),
        Some(Err(why)) => Err(format!("データベースに つながっていません（{why}）")),
        None => Err("データベースに つないでいるところです。少し待ってから もう一度ためしてください".into()),
    }
}

/// つながっているか
pub fn is_connected() -> bool {
    matches!(DB.get(), Some(Ok(_)))
}

/// 起動したときに呼ぶ（lib.rs）：裏で つなぐので、アプリの起動は待たせない
pub fn connect_in_background() {
    tauri::async_runtime::spawn(async {
        let result = connect().await;
        match &result {
            Ok(_) => println!("[DB] データベースに つながりました（{}）", where_to()),
            Err(why) => println!("[DB] データベースには つながずに 起動します：{why}"),
        }
        let _ = DB.set(result);
    });
}

/// .env を読んで、MariaDB につなぐ（3 秒で つながらなければ あきらめる）
async fn connect() -> Result<MySqlPool, String> {
    load_env();
    let url = std::env::var("DATABASE_URL")
        .map_err(|_| "DATABASE_URL がありません（src-tauri/.env を作ってください。見本は .env.example）".to_string())?;
    MySqlPoolOptions::new()
        .max_connections(5)                          // 同時に使う接続の いちばん多い数
        .acquire_timeout(Duration::from_secs(3))     // つながるまで いちばん長く待つ時間
        .connect(&url)
        .await
        .map_err(|e| match e {
            sqlx::Error::PoolTimedOut => "MariaDB が動いていないか、.env の つなぎ先（ホスト・ポート）が ちがいます（3 秒待っても つながりませんでした）".to_string(),
            e if e.to_string().contains("Access denied") => "ユーザー名か パスワードが ちがいます（.env の DATABASE_URL を確かめてください）".to_string(),
            e if e.to_string().contains("Unknown database") => "DB（データベース）が ありません（CREATE DATABASE で作ってください）".to_string(),
            e => e.to_string(),
        })
}

/// .env を読む（今いる場所から上へ さがす → なければ exe と同じフォルダー）
fn load_env() {
    if dotenvy::dotenv().is_ok() {
        return;
    }
    if let Some(dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())) {
        let _ = dotenvy::from_path(dir.join(".env"));
    }
}

/// つなぎ先（パスワードは 出さない）例：localhost:3306/zemi3
fn where_to() -> String {
    std::env::var("DATABASE_URL")
        .ok()
        .and_then(|u| u.rsplit('@').next().map(str::to_owned))
        .unwrap_or_default()
}

/// 画面（JS）から：つながっているか  → await app.invoke("db_status")
#[derive(Serialize)]
pub struct DbStatus {
    connected: bool,
    message: String,
}

#[tauri::command]
pub fn db_status() -> DbStatus {
    match pool() {
        Ok(_) => DbStatus { connected: true, message: format!("つながっています（{}）", where_to()) },
        Err(why) => DbStatus { connected: false, message: why },
    }
}
