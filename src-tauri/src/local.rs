// ═══════════════════════════════════════════════════════════════
//  PC の 中の データベース（SQLite）★ このファイルは本体の共通部分です（ふだんは触らなくて大丈夫です）
//
//  ・オフライン（MariaDB に つながらない とき）でも アプリが 動くように、データを PC の 中に 持っておく
//  ・ファイル：AppData の zemi3_local.db（Windows：C:\Users\<名前>\AppData\Roaming\com.nkc-user.tauri-app\zemi3_local.db）
//  ・起動したときに 1 回だけ 開いて（lib.rs の setup から open）、テーブルが なければ 作る
//    テーブルの 形は docs/sql/sqlite/01_local_tables.sql（この ファイルが 中身を 読みこんで 流す。手で 流さなくて よい）
//  ・書くとき・読むときの きまり、MariaDB へ 送る しくみは src/sync.rs
//  ・各アプリの テーブル（rust/sqlite.sql）・JS の app.sql は src/appdb.rs（説明書：docs/SQLiteの使い方.md）
//
//  使い方（account.rs・records.rs・各アプリの rust/ から）
//    let pool = crate::local::pool()?;                     // PC の 中の DB を 借りる
//    sqlx::query("…").bind(…).execute(pool).await …        // SQL は SQLite の 書き方（? で 値を 入れるのは 同じ）
//    crate::local::now()                                   // 今の 日時の 文字（"2026-12-15 19:05:00"）
// ═══════════════════════════════════════════════════════════════
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions, SqliteSynchronous};
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};
use std::time::Duration;

/// テーブルを 作る SQL（docs/sql/sqlite/01_local_tables.sql を そのまま アプリに 入れる）
pub const SCHEMA: &str = include_str!("../../docs/sql/sqlite/01_local_tables.sql");
/// ファイルの 名前（AppData の 中）
pub const FILE_NAME: &str = "zemi3_local.db";

static POOL: OnceLock<SqlitePool> = OnceLock::new();
static PATH: OnceLock<PathBuf> = OnceLock::new();
/// 開けなかったときの 理由
static ERROR: RwLock<Option<String>> = RwLock::new(None);

/// PC の 中の DB を 借りる（開けなかったときは 理由の 文の Err）
pub fn pool() -> Result<&'static SqlitePool, String> {
    if let Some(p) = POOL.get() { return Ok(p); }
    Err(ERROR.read().unwrap().clone().unwrap_or_else(|| "PC の 中の データベース（SQLite）を まだ 開いていません".into()))
}

/// ファイルの 場所（画面の「くわしく」に 出す）
pub fn path() -> String {
    PATH.get().map(|p| p.display().to_string()).unwrap_or_default()
}
/// 開けなかった 理由（開けていれば None）
pub fn error() -> Option<String> {
    ERROR.read().unwrap().clone()
}

/// 今の 日時（"2026-12-15 19:05:00"。PC の 時計）
pub fn now() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}
/// 今の 日時（ミリ秒まで："2026-12-15 19:05:00.123"。会話の 順番に 使う）
pub fn now_ms() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string()
}
/// 今日（"2026-12-15"）
pub fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

/// 起動したときに 1 回だけ 呼ぶ（lib.rs）：dir … AppData の フォルダー
pub async fn open(dir: &Path) -> Result<(), String> {
    let file = dir.join(FILE_NAME);
    let r = open_at(&file).await;
    let _ = PATH.set(file.clone());
    match r {
        Ok(pool) => {
            let _ = POOL.set(pool);
            println!("[SQLite] PC の 中の データベースを 開きました（{}）", file.display());
            Ok(())
        }
        Err(e) => {
            println!("[SQLite] PC の 中の データベースを 開けませんでした（{}）：{e}", file.display());
            *ERROR.write().unwrap() = Some(format!("PC の 中の データベースを 開けませんでした：{e}"));
            Err(e)
        }
    }
}

/// file を 開いて（なければ 作って）、テーブルを 作る
pub async fn open_at(file: &Path) -> Result<SqlitePool, String> {
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("フォルダーを 作れませんでした：{e}"))?;
    }
    let opts = SqliteConnectOptions::new()
        .filename(file)
        .create_if_missing(true)                   // なければ 作る
        .journal_mode(SqliteJournalMode::Wal)      // 読む・書くが 同時に できる 書き方
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(5))      // ほかが 書いている ときは 5 秒まで 待つ
        .foreign_keys(false);                      // FOREIGN KEY は 確かめない（01_local_tables.sql の きまり）
    let pool = SqlitePoolOptions::new().max_connections(4).connect_with(opts).await.map_err(|e| e.to_string())?;
    sqlx::raw_sql(SCHEMA).execute(&pool).await.map_err(|e| format!("テーブルを 作れませんでした：{e}"))?;
    // 各アプリの rust/sqlite.sql を 流して、テーブルを 登録する（src/appdb.rs。APP_SQL は build.rs が 作る）
    crate::appdb::setup(&pool, crate::APP_SQL).await;
    Ok(pool)
}

/// テストで 使う：file の DB を 開いて、pool() で 借りられるように する
#[cfg(test)]
pub async fn open_for_test(file: &Path) {
    let _ = std::fs::remove_file(file);
    let pool = open_at(file).await.expect("SQLite");
    let _ = POOL.set(pool);
}

// ───────── 同期の ようす（sync_state：キー と 値） ─────────

/// 値を 読む（なければ None）
pub async fn state_get(key: &str) -> Option<String> {
    sqlx::query_scalar("SELECT state_value FROM sync_state WHERE state_key = ?").bind(key).fetch_optional(pool().ok()?).await.ok().flatten()
}
/// 値を 入れる（あれば 上書き）
pub async fn state_set(key: &str, value: &str) -> Result<(), String> {
    sqlx::query("INSERT INTO sync_state (state_key, state_value, updated_at) VALUES (?, ?, ?) \
                 ON CONFLICT (state_key) DO UPDATE SET state_value = excluded.state_value, updated_at = excluded.updated_at")
        .bind(key)
        .bind(value)
        .bind(now())
        .execute(pool()?)
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}
