// ═══════════════════════════════════════════════════════════════
//  ホーム：Rust の窓口 ★ 書きかえてよい（このファイルの名前と場所だけは変えない）
//  JS（js/main.js）から呼べる関数を、ここに「登録」します。中身の処理は、このフォルダー（rust/）のほかのファイルに書きます。
//
//    js/main.js   await app.invoke("hello", { name: "太郎" })
//       ↓
//    rust/main.rs    #[tauri::command] fn hello(…)  ← 窓口（ここ）。いちばん下の crate::commands![ ] に登録
//       ↓
//    rust/logic.rs   pub fn greeting(…)         ← 中身の処理
//
//  ■ JS から呼べる関数を足す
//    1. ここに関数を書いて、上に #[tauri::command] を付ける
//    2. いちばん下の crate::commands![ ] に、関数の名前を足す
//    名前は自由です（ほかのアプリと同じ名前でも大丈夫）。
//    ・JS の { } の中の名前は、Rust の引数の名前と同じにする（Rust の user_name は、JS では userName）
//    ・Err を返すと、JS ではエラーになる → try { … } catch (err) { … } で受け取る
//
//  ■ 処理のファイルを足す（このフォルダーに calc.rs を作った例）
//    下の「mod logic;」の下に  mod calc;  を足す → calc::関数名() で使える
//    （calc.rs の中で、使わせたい関数には pub を付ける）
//
//  ■ 保存したら
//    npm run tauri dev が自動で Rust を作り直して、アプリが開き直します（少し時間がかかります）。
//    うまく作り直されないときは、Ctrl + C で止めて、もう一度 npm run tauri dev を実行します。
//    エラー「cannot find macro `__cmd__名前`」が出たら → crate::commands![ ] の名前と、関数の名前がちがう
// ═══════════════════════════════════════════════════════════════

// 処理のファイルをつなぐ（同じフォルダーの logic.rs）
mod logic;
mod stappy;      // スタッピーとの会話（ローカル AI の Ollama に たずねる。同じフォルダーの stappy.rs）
mod stappy_db;   // 会話・予定を DB に 入れる・読む（同じフォルダーの stappy_db.rs）

/// 例 1：あいさつを返す
///   JS：await app.invoke("hello", { name: "太郎" })
#[tauri::command]
fn hello(name: String) -> String {
    logic::greeting(&name)
}

/// 例 2：割り算（0 で割るとエラー）
///   JS：await app.invoke("divide", { a: 10, b: 4 })   →  2.5
#[tauri::command]
fn divide(a: f64, b: f64) -> Result<f64, String> {
    logic::divide(a, b)
}

// ───────── スタッピーとの会話（js/stappy-chat.js から 呼ぶ） ─────────
//   user_id … ログインしている人（app.user.userId）。ゲストなら null（会話は できるが、DB には 入れない・予定は 使えない）
//   会話・予定は PC の 中の SQLite に 入れて、MariaDB に つながったら 本体が 送る（rust/stappy_db.rs・src-tauri/src/sync.rs）。オフラインでも 使える

/// AI（Ollama）が 起きているか・gemma3:4b が 入っているか
///   JS：await app.invoke("stappy_status")   →  { running, hasModel, model }
#[tauri::command]
async fn stappy_status() -> stappy::Status {
    stappy::status().await
}

/// これまでの 会話（新しい 30 こ。古い 順）
///   JS：await app.invoke("stappy_history", { userId })   →  [{ role: "user" | "stappy", text, at }, …]
#[tauri::command]
async fn stappy_history(user_id: String) -> Result<Vec<stappy_db::ChatRow>, String> {
    stappy_db::history(&user_id, 30).await
}

/// stappy_send が 返す もの
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SendStart {
    stream_id: String,            // 返事の 受け取り箱の 番号（stappy_poll に わたす）
    save_error: Option<String>,   // 自分の ことばを DB に 入れられなかった わけ
    can_schedule: bool,           // 予定を 使えるか（ログインしている。オフラインでも PC の 中の SQLite で 使える）
}

/// スタッピーに 話しかける。返事は 裏で 受け取りはじめて、受け取り箱の 番号を すぐ 返す
///   JS：await app.invoke("stappy_send", { userId, message, context, history })
///       context … 今の ようす（名前・学習時間・ログイン日数。stappy.rs の Context）
///       history … 前の やりとり（[{ role, text }, …]。新しい 10 こを AI に 送る）
#[tauri::command]
async fn stappy_send(user_id: Option<String>, message: String, context: stappy::Context, history: Vec<stappy::Turn>) -> Result<SendStart, String> {
    let message = message.trim().to_owned();
    if message.is_empty() { return Err("ことばを 入れてね。".into()); }
    if message.chars().count() > stappy::MAX_INPUT { return Err(format!("{} 文字までに してね。", stappy::MAX_INPUT)); }
    let user_id = user_id.filter(|u| !u.is_empty());

    // 自分の ことばを DB に 入れて、予定を 読む（PC の 中の SQLite。つながったら MariaDB へ 送られる。ゲストの ときは とばす）
    let mut save_error = None;
    let mut schedules = None;
    if let Some(uid) = &user_id {
        if let Err(e) = stappy_db::save_chat(uid, 0, &message).await { save_error = Some(e); }
        schedules = stappy_db::schedules(uid).await.ok();
    }
    let can_schedule = schedules.is_some();
    let msgs = stappy::build_messages(&context, schedules.as_deref(), &history, &message, chrono::Local::now().naive_local());

    // 受け取り箱を 作って、裏で AI に たずねる（終わったら 返事を DB に 入れる）
    let id = stappy_db::new_id();
    stappy::open(&id);
    let sid = id.clone();
    tauri::async_runtime::spawn(async move {
        match stappy::stream_chat(&sid, msgs).await {
            Ok(raw) => {
                let (text, plans) = stappy::split_plans(&raw, schedules.as_deref());
                let mut save_error = None;
                if let (Some(uid), false) = (&user_id, text.is_empty()) {
                    if let Err(e) = stappy_db::save_chat(uid, 1, &text).await { save_error = Some(e); }
                }
                stappy::finish(&sid, |p| { p.final_text = Some(text); p.plans = plans; p.save_error = save_error; });
            }
            Err((code, msg)) => stappy::finish(&sid, |p| { p.error_code = Some(code); p.error = Some(msg); }),
        }
    });
    Ok(SendStart { stream_id: id, save_error, can_schedule })
}

/// 返事の 受け取り箱を のぞく（JS が 何度も 呼ぶ。done が true なら おわり）
///   JS：await app.invoke("stappy_poll", { streamId })   →  { text, done, finalText, plans, errorCode, error, saveError }
#[tauri::command]
fn stappy_poll(stream_id: String) -> Result<stappy::Poll, String> {
    stappy::poll(&stream_id).ok_or_else(|| "返事が 見つかりません。".into())
}

/// 返事を とちゅうで 止める（そこまでの 返事は のこる）
///   JS：await app.invoke("stappy_stop", { streamId })
#[tauri::command]
fn stappy_stop(stream_id: String) {
    stappy::stop(&stream_id);
}

// ───────── 予定（スケジュール。js/stappy-chat.js の「予定」の タブ・スタッピーの 提案から 呼ぶ） ─────────

/// 予定の 一覧（今日から 先 ＋ すぎたけど まだ 終わっていない もの）
///   JS：await app.invoke("stappy_schedules", { userId })   →  [{ scheduleId, title, date, time, done }, …]
#[tauri::command]
async fn stappy_schedules(user_id: String) -> Result<Vec<stappy_db::Schedule>, String> {
    stappy_db::schedules(&user_id).await
}

/// 予定を 足す（time は "15:00" か null）
///   JS：await app.invoke("stappy_schedule_add", { userId, title, date: "2026-12-20", time: "15:00" })
#[tauri::command]
async fn stappy_schedule_add(user_id: String, title: String, date: String, time: Option<String>) -> Result<stappy_db::Schedule, String> {
    stappy_db::add_schedule(&user_id, &title, &date, time.as_deref()).await
}

/// 終わった ／ まだ を 切りかえる
///   JS：await app.invoke("stappy_schedule_done", { userId, scheduleId, done: true })
#[tauri::command]
async fn stappy_schedule_done(user_id: String, schedule_id: String, done: bool) -> Result<bool, String> {
    stappy_db::set_done(&user_id, &schedule_id, done).await
}

/// 予定を 消す
///   JS：await app.invoke("stappy_schedule_delete", { userId, scheduleId })
#[tauri::command]
async fn stappy_schedule_delete(user_id: String, schedule_id: String) -> Result<bool, String> {
    stappy_db::delete_schedule(&user_id, &schedule_id).await
}

// ★ JS から呼べるようにする関数を、ここに並べる（カンマで区切る）
crate::commands![
    hello, divide,
    stappy_status, stappy_history, stappy_send, stappy_poll, stappy_stop,
    stappy_schedules, stappy_schedule_add, stappy_schedule_done, stappy_schedule_delete,
];
