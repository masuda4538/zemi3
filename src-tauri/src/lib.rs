// ═══════════════════════════════════════════════════════════════
//  Rust 側の入口 ★ このファイルは触らなくて大丈夫です
//
//  Rust は、各アプリのフォルダーの rust/main.rs に書きます（ほかの人とぶつからないように）
//    例）src/system/application/home/rust/main.rs
//  rust/main.rs があるアプリは、build.rs が自動で見つけて読み込みます
//  （アプリを増やしても、このファイルは書きかえなくてよい。rust/main.rs が無いアプリは Rust を使わないだけ）
//
//  画面（JS）で app.invoke("hello", { … }) と書くと、
//  そのアプリの rust/main.rs の hello が呼ばれます（下の invoke_handler がアプリごとに分けて渡す）。
//  ほかのアプリに同じ名前の関数があっても大丈夫です。
//
//  WSL で重くならないように、起動したときに WEBKIT_DISABLE_DMABUF_RENDERER=1 にしている（run の最初）
//  WSL でスクロールがもたつかないように、「なめらかスクロール」を切っている（setup。Linux だけ）
//
//  データベース（MariaDB）… 起動したときに 裏で 1 回だけ つなぐ（src/db.rs。つなぎ先は src-tauri/.env）
//    DB が無いときは つながずに そのまま起動する。各アプリの rust/main.rs からは crate::db::pool() で借りる
//    画面からは どのアプリでも app.invoke("db_status") で つながっているかが分かる（下の invoke_handler で 先に受け取る）
//    つながらなかったときは invoke("db_reconnect") で もう一度 つなげる（.env も 読みなおす）
//  アカウント（ログイン・新規登録・プロフィール・ログインした日）… src/account.rs（DB の user などの テーブルを使う）
//    画面の log_in/session.js などが invoke("account_login") のように呼ぶ（「account_」で はじまる名前は 下で 先に受け取る）
//  学習の記録（アプリを 開いていた 時間・学習時間の 内訳・大事な 数・ランキング）… src/records.rs（DB の records_ の テーブル）
//    画面の core/storage/usage.js・stats.js・app-data.js が invoke("records_load") のように呼ぶ（「records_」も 下で 先に受け取る）
//  オフラインでも 動かす … PC の 中の SQLite（src/local.rs。AppData の zemi3_local.db）に まず 書いて・読む
//    MariaDB に つながったら ためた 分を 送って、最新を もらう（src/sync.rs。画面は invoke("sync_status")・invoke("sync_now")）
//    各アプリも 使える：rust/sqlite.sql に テーブルを 書く → JS は app.sql.query／run、Rust は crate::local::pool()（src/appdb.rs・docs/SQLiteの使い方.md）
//
//  自動アップデート … exe を 起動したときに、exe を 作ったあとに プログラムを 変えたかを 確かめる（src/updater.rs）
//    変わっていれば スタート画面で「新しい版があります」→ exeを作る.bat と 同じ ビルドを して、新しい exe に 入れかえる
//
//  使っているプラグイン
//    opener … URL やフォルダーを開く（設定画面の「フォルダを開く」、app.openUrl）
//    store  … 設定をファイル（AppData の settings.json）に保存する（src/system/pages/settings/settings.js）
// ═══════════════════════════════════════════════════════════════
pub mod db;   // データベースへの接続（src/db.rs）
pub mod account;   // アカウント（src/account.rs）
pub mod records;   // 学習の記録（src/records.rs）
pub mod local;     // PC の 中の データベース（SQLite。オフラインでも 動かすため：src/local.rs）
pub mod sync;      // SQLite と MariaDB を そろえる（送る・もらう：src/sync.rs）
pub mod appdb;     // 各アプリが SQLite を 使う しくみ（rust/sqlite.sql・JS の app.sql：src/appdb.rs）
pub mod updater;   // 自動アップデート（exe を 起動したときに 新しい版が あるか 確かめる：src/updater.rs）

use tauri::ipc::{Invoke, InvokeBody};
use tauri::Runtime;
#[cfg(target_os = "linux")]
use tauri::Manager;

/// 各アプリの rust/main.rs のいちばん下に書く：crate::commands![hello, add];
/// 並べた関数を、画面から呼べるようにする（中で Tauri の generate_handler! を使っている）
#[macro_export]
macro_rules! commands {
    ($($name:ident),* $(,)?) => {
        pub fn handle<R: tauri::Runtime>(invoke: tauri::ipc::Invoke<R>) -> bool {
            $crate::typed::<R, _>(tauri::generate_handler![$($name),*])(invoke)
        }
    };
}

/// commands! の中で使う（関数の形を Rust に教えるため）
#[doc(hidden)]
pub fn typed<R: Runtime, F: Fn(Invoke<R>) -> bool>(f: F) -> F {
    f
}

// 各アプリの rust/main.rs を読み込む（build.rs が作った一覧。route 関数もここに入っている）
include!(concat!(env!("OUT_DIR"), "/apps.rs"));

/// 画面から送られてきた「どのアプリから呼んだか」（app.invoke が __app という名前で付けて送る）
fn app_of<R: Runtime>(invoke: &Invoke<R>) -> Option<String> {
    match invoke.message.payload() {
        InvokeBody::Json(v) => v.get("__app")?.as_str().map(str::to_owned),
        _ => None,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Linux（WSL で開発するとき）だけ：画面の描き方を、WSL でも軽く動くものにする
    //   WebKitGTK の「DMABUF」という描き方は、WSL ではとても重くなることがあるので使わない
    //   （Windows のアプリには関係ない。自分で WEBKIT_DISABLE_DMABUF_RENDERER を決めているときは、そちらを使う）
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // SAFETY: 起動してすぐ（ほかのスレッドがまだ動いていないとき）に 1 回だけ設定する
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        // Linux（WSL）だけ：「なめらかスクロール」を切る（WSL では、ホイールを回してから動くまでに遅れが出て、ラグに感じるため）
        .setup(|_app| {
            // PC の 中の データベース（SQLite）を 開く（AppData の zemi3_local.db。テーブルが なければ 作る）
            //   画面が 呼ぶ 前に 使えるように、開きおわるまで 待つ（ふつうは すぐ おわる）
            {
                use tauri::Manager as _;
                match _app.path().app_data_dir() {
                    Ok(dir) => { let _ = tauri::async_runtime::block_on(local::open(&dir)); }
                    Err(e) => println!("[SQLite] 保存する フォルダーが 見つかりません：{e}"),
                }
            }
            db::connect_in_background();   // データベースに 裏で つなぐ（つながらなくても 起動は続ける）
            sync::start();                 // 30 秒ごとに つなぎなおす・PC に ためた 分を 送る
            #[cfg(target_os = "linux")]
            for (_, window) in _app.webview_windows() {
                let _ = window.with_webview(|webview| {
                    use webkit2gtk::{SettingsExt, WebViewExt};
                    if let Some(settings) = webview.inner().settings() {
                        settings.set_enable_smooth_scrolling(false);
                    }
                });
            }
            Ok(())
        })
        // どのアプリの rust/main.rs に渡すかを決める（どのアプリでもない →「コマンドが見つかりません」のエラー）
        .invoke_handler(|invoke| {
            // 本体の関数（どのアプリからでも呼べる）：db_status … データベースに つながっているか
            //                      db_reconnect … もう一度 つなぐ（ログインの画面の「もう一度つなぐ」）
            if matches!(invoke.message.command(), "db_status" | "db_reconnect") {
                return typed::<tauri::Wry, _>(tauri::generate_handler![db::db_status, db::db_reconnect])(invoke);
            }
            // 本体の関数：account_… … ログイン・新規登録・プロフィール など（src/account.rs）
            if invoke.message.command().starts_with("account_") {
                return account::handler()(invoke);
            }
            if invoke.message.command().starts_with("records_") {
                return records::handler()(invoke);
            }
            // 本体の関数：SQLite と MariaDB を そろえる ようす（src/sync.rs）。名前が ぴったり 同じ ものだけ
            //   （programming の sync_study_logs のような、各アプリの「sync_」の 関数は そのまま 各アプリへ）
            if sync::COMMANDS.contains(&invoke.message.command()) {
                return sync::handler()(invoke);
            }
            // 本体の関数：自動アップデート（src/updater.rs。画面は start-end/update-screen.js）
            if updater::COMMANDS.contains(&invoke.message.command()) {
                return updater::handler()(invoke);
            }
            // 本体の関数：各アプリの SQLite（JS の app.sql。src/appdb.rs）
            //   appId（どの アプリの テーブルを さわるか）と、呼んだ アプリ（__app）が ちがうときは ことわる
            if appdb::COMMANDS.contains(&invoke.message.command()) {
                let asked = match invoke.message.payload() { InvokeBody::Json(v) => v.get("appId").and_then(|a| a.as_str()).map(str::to_owned), _ => None };
                if let (Some(from), Some(asked)) = (app_of(&invoke), asked) {
                    if from != asked {
                        invoke.resolver.reject(format!("{from} の アプリからは {asked} の テーブルを さわれません。"));
                        return true;
                    }
                }
                return appdb::handler()(invoke);
            }
            match app_of(&invoke) {
                Some(app) => route(&app, invoke),
                None => false,
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
