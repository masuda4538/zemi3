// ═══════════════════════════════════════════════════════════════
//  同期：PC の 中の SQLite と MariaDB を そろえる ★ このファイルは本体の共通部分です（ふだんは触らなくて大丈夫です）
//
//  きまり（オフラインでも 動かすため）
//    ・読む … いつも PC の 中の SQLite から（src/local.rs）
//    ・書く … まず SQLite に 書いて、送る 予定の 箱（sync_outbox）に 1 行 ためる（enqueue）。そのあと kick() で 送りはじめる
//    ・送る … MariaDB に つながっていれば、箱の 中を 古い 順に 送る（push）。送れたら 箱から 消す
//             つながらなく なったら そこで やめて、箱に のこしておく（30 秒ごとに つなぎなおして また 送る）
//             MariaDB に ことわられた もの（データの まちがい）は failed = 1 に して、もう 送らない（画面に 件数を 出す）
//    ・もらう … 送りおわって 箱が 空に なったら、今 使っている 人の データを MariaDB から もらって SQLite を 新しくする（pull）
//              「先に 送る → そのあとで もらう」の 順なので、オフラインの あいだに ためた 分は 消えない
//
//  オンラインか（online）… MariaDB に つながっていて、さいごに MariaDB を 使ったときに 通信の エラーが 出ていない
//    通信の エラー（つながらない・時間切れ）が 出たら mark_offline() → 30 秒ごとに たしかめて、もどったら mark_online()
//
//  画面（JS）から（lib.rs で 下の COMMANDS の 名前を ここへ わたす）
//    invoke("sync_status")            … { online, pending, failed, lastError, pulled, pulledAt, localPath, localError }
//    invoke("sync_now", { userId })   … 今 使っている 人を 伝えて、つなぎなおし → 送る → もらう を すぐ 行う
//    invoke("sync_retry_failed", { userId }) ／ invoke("sync_discard_failed") … ことわられた ものを もう一度 送る ／ 消す
//  画面の 上の 札（core/components/SyncBadge.jsx）が 3 秒ごとに sync_status を 見て、オフラインの ときに 出る
// ═══════════════════════════════════════════════════════════════
use crate::local;
use serde::Serialize;
use serde_json::Value;
use sqlx::mysql::MySqlPool;
use sqlx::{Row, SqliteConnection};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::RwLock;
use std::time::Duration;

/// 何秒 ごとに つなぎなおす・送る か
const LOOP_SECS: u64 = 30;
/// 見まわり 何回 ごとに MariaDB から もらう か（10 回 × 30 秒 ＝ 5 分ごと。ほかの PC で 使った 分も 入るように）
const PULL_ROUNDS: u64 = 10;

static OFFLINE: AtomicBool = AtomicBool::new(false);   // 通信の エラーが 出た（MariaDB が 止まった など）
static BUSY: AtomicBool = AtomicBool::new(false);      // 送る・もらう の とちゅう
static AGAIN: AtomicBool = AtomicBool::new(false);     // とちゅうに また 頼まれた（おわったら もう 1 回）
static PULL_DUE: AtomicBool = AtomicBool::new(true);   // 次に 送りおわったら もらう（起動・ログイン・つながった とき・5 分ごと）
static ROUNDS: AtomicU64 = AtomicU64::new(0);          // 見まわりの 回数
static PULLED: AtomicU64 = AtomicU64::new(0);          // もらった 回数（画面は これが 変わったら 読みなおす）
static CURRENT: RwLock<Option<String>> = RwLock::new(None);   // 今 使っている 人（もらう 人）
static LAST_ERROR: RwLock<Option<String>> = RwLock::new(None);

// ───────── オンラインか ─────────

/// MariaDB を 使ってよいか（つながっていて、通信の エラーが 出ていない）
pub fn online() -> bool {
    crate::db::is_connected() && !OFFLINE.load(Ordering::Relaxed)
}
/// 通信の エラーが 出た → しばらく MariaDB を 使わない（30 秒ごとに たしかめる）
pub fn mark_offline() {
    if !OFFLINE.swap(true, Ordering::Relaxed) { println!("[同期] MariaDB に つながらなく なりました。PC の 中（SQLite）に 保存して、あとで 送ります"); }
}
/// つながった（db.rs が つないだ ときにも 呼ぶ）→ すぐ 送って、そのあと もらう
pub fn on_connected() {
    OFFLINE.store(false, Ordering::Relaxed);
    pull_soon();
}

/// 次に 送りおわったら MariaDB から もらう（ログインした とき など）
pub fn pull_soon() {
    PULL_DUE.store(true, Ordering::Release);
    kick();
}

/// つながらない・時間切れ など「通信の エラー」か（データの まちがいでは ない）
pub fn is_conn_err(e: &sqlx::Error) -> bool {
    matches!(e, sqlx::Error::Io(_) | sqlx::Error::PoolTimedOut | sqlx::Error::PoolClosed | sqlx::Error::Tls(_) | sqlx::Error::WorkerCrashed)
}
/// MariaDB の エラーを 見て、通信の エラーなら オフラインに する（そのまま 返す）
pub fn check(e: sqlx::Error) -> sqlx::Error {
    if is_conn_err(&e) { mark_offline(); }
    e
}

/// 今 使っている 人を 決める（ログイン・起動したとき。ログアウトは None）
pub fn set_current(user_id: Option<String>) {
    *CURRENT.write().unwrap() = user_id.filter(|u| !u.is_empty());
}
fn current() -> Option<String> {
    CURRENT.read().unwrap().clone()
}

// ───────── 送る 予定の 箱に ためる ─────────

/// 箱に 1 行 ためる（SQLite の トランザクションの 中で 呼ぶ：書いた ことと 箱が いつも そろうように）
pub async fn enqueue(conn: &mut SqliteConnection, user_id: &str, op: &str, payload: Value) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO sync_outbox (user_id, op, payload, created_at) VALUES (?, ?, ?, ?)")
        .bind(user_id)
        .bind(op)
        .bind(payload.to_string())
        .bind(local::now())
        .execute(conn)
        .await?;
    Ok(())
}

/// 送りはじめる（裏で。オフラインなら 何もしない：30 秒ごとの 見まわりが 送る）
pub fn kick() {
    if !online() { return; }
    if BUSY.swap(true, Ordering::AcqRel) { AGAIN.store(true, Ordering::Release); return; }
    tauri::async_runtime::spawn(async {
        loop {
            AGAIN.store(false, Ordering::Release);
            run_once().await;
            if !AGAIN.load(Ordering::Acquire) { break; }
        }
        BUSY.store(false, Ordering::Release);
    });
}

/// 送る → (もらう 時なら、今の 人の 箱が 空なら) もらう
///   もらうのは 起動・ログイン・つながった とき・5 分ごと だけ（30 秒ごとの 記録の たびに もらうと 重いので）
async fn run_once() {
    if !online() { return; }
    push_all().await;
    if !PULL_DUE.load(Ordering::Acquire) { return; }
    let Some(u) = current() else { return };
    if !online() { return; }
    match pull_user(&u).await {
        Ok(true) => { PULLED.fetch_add(1, Ordering::Relaxed); PULL_DUE.store(false, Ordering::Release); }
        Ok(false) => {}   // まだ 送っていない ものが ある（送りおわってから もう一度）
        Err(e) => { *LAST_ERROR.write().unwrap() = Some(format!("MariaDB から もらえませんでした：{e}")); }
    }
}

/// 起動したときに 1 回 呼ぶ（lib.rs）：30 秒ごとに つなぎなおす・送る
pub fn start() {
    tauri::async_runtime::spawn(async {
        loop {
            tokio::time::sleep(Duration::from_secs(LOOP_SECS)).await;
            round().await;
        }
    });
}

/// 見まわり 1 回：つながっていなければ つなぎなおす。通信の エラーの あとなら たしかめる。つながっていれば 送る・もらう
async fn round() {
    if !crate::db::is_connected() {
        if crate::db::reconnect_quiet().await { on_connected(); }
        return;
    }
    if ROUNDS.fetch_add(1, Ordering::Relaxed) % PULL_ROUNDS == PULL_ROUNDS - 1 { PULL_DUE.store(true, Ordering::Release); }
    if OFFLINE.load(Ordering::Relaxed) {
        let Ok(pool) = crate::db::pool() else { return };
        let ping = tokio::time::timeout(Duration::from_secs(4), sqlx::query("SELECT 1").execute(pool)).await;
        if matches!(ping, Ok(Ok(_))) {
            println!("[同期] MariaDB に また つながりました。ためていた 分を 送ります");
            on_connected();
        }
        return;
    }
    kick();
}

// ───────── 送る（SQLite の 箱 → MariaDB） ─────────

/// 送れなかった わけ
enum Fail {
    Conn(String),   // 通信の エラー（あとで また 送る）
    Data(String),   // データの まちがい（もう 送らない）
}
impl From<sqlx::Error> for Fail {
    fn from(e: sqlx::Error) -> Self {
        if is_conn_err(&e) { Fail::Conn(e.to_string()) } else { Fail::Data(e.to_string()) }
    }
}

/// 箱の 中を 古い 順に 全部 送る
async fn push_all() {
    let (Ok(lite), Ok(maria)) = (local::pool(), crate::db::pool()) else { return };
    loop {
        let row = sqlx::query("SELECT outbox_id, op, payload FROM sync_outbox WHERE failed = 0 ORDER BY outbox_id LIMIT 1")
            .fetch_optional(lite)
            .await;
        let Ok(Some(row)) = row else { return };
        let id: i64 = row.get("outbox_id");
        let op: String = row.get("op");
        let payload: Value = serde_json::from_str(&row.get::<String, _>("payload")).unwrap_or(Value::Null);
        match apply(maria, &op, &payload).await {
            Ok(()) => {
                let _ = sqlx::query("DELETE FROM sync_outbox WHERE outbox_id = ?").bind(id).execute(lite).await;
            }
            Err(Fail::Conn(e)) => {
                let _ = sqlx::query("UPDATE sync_outbox SET tries = tries + 1, last_error = ? WHERE outbox_id = ?").bind(&e).bind(id).execute(lite).await;
                mark_offline();
                return;
            }
            Err(Fail::Data(e)) => {
                let e = explain_fail(&e);
                println!("[同期] MariaDB に ことわられました（{op}）：{e}");
                *LAST_ERROR.write().unwrap() = Some(format!("{op}：{e}"));
                let _ = sqlx::query("UPDATE sync_outbox SET tries = tries + 1, failed = 1, last_error = ? WHERE outbox_id = ?").bind(&e).bind(id).execute(lite).await;
            }
        }
    }
}

/// ことわられた わけを わかる 文に
fn explain_fail(raw: &str) -> String {
    if raw.contains("doesn't exist") {
        return format!("MariaDB に テーブルが ありません（docs/sql/03_create_app_tables.sql を 流してください）：{raw}");
    }
    if raw.contains("foreign key constraint fails") {
        let what = if raw.contains("core_app") { "アプリ（core_app）" } else if raw.contains("core_user") { "ユーザ（core_user）" } else { "つながる 先の データ" };
        return format!("MariaDB に {what} が ないので 入れられません：{raw}");
    }
    raw.to_owned()
}

/// payload の 中の 文字・数
fn s(p: &Value, k: &str) -> Result<String, Fail> {
    p[k].as_str().map(str::to_owned).ok_or_else(|| Fail::Data(format!("{k} が ありません")))
}
fn n(p: &Value, k: &str) -> Result<i64, Fail> {
    p[k].as_i64().ok_or_else(|| Fail::Data(format!("{k} が ありません")))
}
fn opt(p: &Value, k: &str) -> Option<String> {
    p[k].as_str().map(str::to_owned)
}

/// 1 つの 変更を MariaDB に 入れる（SQL は 前の account.rs・records.rs・stappy_db.rs と 同じ）
async fn apply(maria: &MySqlPool, op: &str, p: &Value) -> Result<(), Fail> {
    match op {
        "usage_add" => {
            let user_id = s(p, "userId")?;
            let mut tx = maria.begin().await?;
            for r in p["rows"].as_array().into_iter().flatten() {
                sqlx::query(
                    "INSERT INTO records_usage_time (user_id, app_id, use_date, use_hour, seconds) VALUES (?, ?, ?, ?, ?) \
                     ON DUPLICATE KEY UPDATE seconds = LEAST(seconds + VALUES(seconds), 3600)",
                )
                .bind(&user_id).bind(s(r, "appId")?).bind(s(r, "date")?).bind(n(r, "hour")?).bind(n(r, "sec")?)
                .execute(&mut *tx).await?;
            }
            tx.commit().await?;
        }
        "study_add" => {
            sqlx::query(
                "INSERT INTO records_study_time (user_id, app_id, time_key, study_date, seconds) VALUES (?, ?, ?, ?, ?) \
                 ON DUPLICATE KEY UPDATE seconds = seconds + VALUES(seconds)",
            )
            .bind(s(p, "userId")?).bind(s(p, "appId")?).bind(s(p, "timeKey")?).bind(s(p, "date")?).bind(n(p, "sec")?)
            .execute(maria).await?;
        }
        "stat_set" => {
            sqlx::query(
                "INSERT INTO records_user_stat (user_id, app_id, stat_key, stat_value) VALUES (?, ?, ?, ?) \
                 ON DUPLICATE KEY UPDATE stat_value = VALUES(stat_value)",
            )
            .bind(s(p, "userId")?).bind(s(p, "appId")?).bind(s(p, "statKey")?).bind(n(p, "value")?)
            .execute(maria).await?;
        }
        "login_day" => {
            sqlx::query("INSERT IGNORE INTO core_login_history (user_id, login_date) VALUES (?, ?)")
                .bind(s(p, "userId")?).bind(s(p, "day")?)
                .execute(maria).await?;
            if let Some(at) = opt(p, "loginAt") {
                sqlx::query("UPDATE core_user SET last_login_at = GREATEST(COALESCE(last_login_at, ?), ?) WHERE user_id = ?")
                    .bind(&at).bind(&at).bind(s(p, "userId")?)
                    .execute(maria).await?;
            }
        }
        "user_update" => {
            let user_id = s(p, "userId")?;
            let mut tx = maria.begin().await?;
            sqlx::query(
                "UPDATE core_user SET user_name = ?, last_name = ?, first_name = ?, last_name_kana = ?, first_name_kana = ?, email = ?, birthday = ?, gender = ? \
                 WHERE user_id = ?",
            )
            .bind(s(p, "name")?).bind(s(p, "lastName")?).bind(s(p, "firstName")?).bind(s(p, "lastNameKana")?).bind(s(p, "firstNameKana")?)
            .bind(s(p, "mail")?).bind(s(p, "birthDate")?).bind(n(p, "genderId")?).bind(&user_id)
            .execute(&mut *tx).await?;
            sqlx::query("DELETE FROM core_user_language WHERE user_id = ?").bind(&user_id).execute(&mut *tx).await?;
            for id in p["languageIds"].as_array().into_iter().flatten().filter_map(Value::as_str) {
                sqlx::query("INSERT IGNORE INTO core_user_language (user_id, language_id) VALUES (?, ?)").bind(&user_id).bind(id).execute(&mut *tx).await?;
            }
            tx.commit().await?;
        }
        "avatar_set" => {
            sqlx::query("UPDATE core_user SET avatar_url = ? WHERE user_id = ?")
                .bind(opt(p, "avatarUrl")).bind(s(p, "userId")?)
                .execute(maria).await?;
        }
        "chat_add" => {
            sqlx::query("INSERT IGNORE INTO home_stappy_chat (chat_id, user_id, speaker, body, sent_at) VALUES (?, ?, ?, ?, ?)")
                .bind(s(p, "chatId")?).bind(s(p, "userId")?).bind(n(p, "speaker")?).bind(s(p, "body")?).bind(s(p, "sentAt")?)
                .execute(maria).await?;
        }
        "schedule_add" => {
            sqlx::query("INSERT IGNORE INTO home_schedule (schedule_id, user_id, title, schedule_date, start_time, created_at) VALUES (?, ?, ?, ?, ?, ?)")
                .bind(s(p, "scheduleId")?).bind(s(p, "userId")?).bind(s(p, "title")?).bind(s(p, "date")?).bind(opt(p, "time")).bind(s(p, "createdAt")?)
                .execute(maria).await?;
        }
        "schedule_done" => {
            sqlx::query("UPDATE home_schedule SET is_done = ? WHERE schedule_id = ? AND user_id = ?")
                .bind(p["done"].as_bool().unwrap_or(false)).bind(s(p, "scheduleId")?).bind(s(p, "userId")?)
                .execute(maria).await?;
        }
        "schedule_delete" => {
            sqlx::query("DELETE FROM home_schedule WHERE schedule_id = ? AND user_id = ?")
                .bind(s(p, "scheduleId")?).bind(s(p, "userId")?)
                .execute(maria).await?;
        }
        // 各アプリの テーブル（sqlite.sql で -- @sync を つけた もの。src/appdb.rs）
        "row_upsert" | "row_delete" => {
            crate::appdb::push(maria, op, p).await.map_err(|e| match e { Ok(e) => Fail::from(e), Err(why) => Fail::Data(why) })?;
        }
        other => return Err(Fail::Data(format!("知らない 変更です：{other}"))),
    }
    Ok(())
}

// ───────── もらう（MariaDB → SQLite） ─────────

/// 一覧（性別・言語と試験・アプリ）を MariaDB から もらう（だれの ものでもない データ）
pub async fn pull_masters() -> Result<(), String> {
    let maria = crate::db::pool()?;
    let lite = local::pool()?;
    let genders = sqlx::query("SELECT CAST(gender_id AS SIGNED) AS id, gender_name FROM core_gender").fetch_all(maria).await.map_err(|e| check(e).to_string())?;
    let langs = sqlx::query("SELECT language_id, language_name, CAST(language_kind AS SIGNED) AS kind, created_by FROM core_language").fetch_all(maria).await.map_err(|e| check(e).to_string())?;
    // core_app は 03 を 流していない DB には ない（そのときは とばす）
    let apps = sqlx::query("SELECT app_id, app_name, CAST(sort_order AS SIGNED) AS sort_order FROM core_app").fetch_all(maria).await.map_err(check).ok();
    let mut tx = lite.begin().await.map_err(|e| e.to_string())?;
    for r in &genders {
        sqlx::query("INSERT OR REPLACE INTO core_gender (gender_id, gender_name) VALUES (?, ?)")
            .bind(r.get::<i64, _>("id")).bind(r.get::<String, _>("gender_name")).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    for r in &langs {
        sqlx::query("INSERT OR REPLACE INTO core_language (language_id, language_name, language_kind, created_by) VALUES (?, ?, ?, ?)")
            .bind(r.get::<String, _>("language_id")).bind(r.get::<String, _>("language_name")).bind(r.get::<i64, _>("kind")).bind(r.get::<Option<String>, _>("created_by"))
            .execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    for r in apps.iter().flatten() {
        sqlx::query("INSERT OR REPLACE INTO core_app (app_id, app_name, sort_order) VALUES (?, ?, ?)")
            .bind(r.get::<String, _>("app_id")).bind(r.get::<String, _>("app_name")).bind(r.get::<i64, _>("sort_order"))
            .execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}

/// その人の ユーザの 行と 言語・試験を MariaDB から もらう（ログイン・プロフィールを 変えた あと）。いなければ Ok(false)
pub async fn pull_account(user_id: &str) -> Result<bool, String> {
    let maria = crate::db::pool()?;
    let lite = local::pool()?;
    let u = sqlx::query(
        "SELECT user_id, user_name, last_name, first_name, last_name_kana, first_name_kana, email, password, \
           DATE_FORMAT(birthday, '%Y-%m-%d') AS birthday, CAST(gender AS SIGNED) AS gender, avatar_url, CAST(is_deleted AS SIGNED) AS is_deleted, \
           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at, \
           DATE_FORMAT(last_login_at, '%Y-%m-%d %H:%i:%s') AS last_login_at, user_color \
         FROM core_user WHERE user_id = ?",
    )
    .bind(user_id)
    .fetch_optional(maria)
    .await
    .map_err(|e| check(e).to_string())?;
    let Some(u) = u else { return Ok(false) };
    let langs: Vec<String> = sqlx::query_scalar("SELECT language_id FROM core_user_language WHERE user_id = ?")
        .bind(user_id).fetch_all(maria).await.map_err(|e| check(e).to_string())?;
    let mut tx = lite.begin().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT OR REPLACE INTO core_user (user_id, user_name, last_name, first_name, last_name_kana, first_name_kana, email, password, \
           birthday, gender, avatar_url, is_deleted, created_at, updated_at, last_login_at, user_color) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(u.get::<String, _>("user_id")).bind(u.get::<String, _>("user_name")).bind(u.get::<String, _>("last_name")).bind(u.get::<String, _>("first_name"))
    .bind(u.get::<String, _>("last_name_kana")).bind(u.get::<String, _>("first_name_kana")).bind(u.get::<String, _>("email")).bind(u.get::<String, _>("password"))
    .bind(u.get::<String, _>("birthday")).bind(u.get::<i64, _>("gender")).bind(u.get::<Option<String>, _>("avatar_url")).bind(u.get::<i64, _>("is_deleted"))
    .bind(u.get::<String, _>("created_at")).bind(u.get::<String, _>("updated_at")).bind(u.get::<Option<String>, _>("last_login_at")).bind(u.get::<Option<String>, _>("user_color"))
    .execute(&mut *tx).await.map_err(|e| e.to_string())?;
    sqlx::query("DELETE FROM core_user_language WHERE user_id = ?").bind(user_id).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    for id in &langs {
        sqlx::query("INSERT OR IGNORE INTO core_user_language (user_id, language_id) VALUES (?, ?)").bind(user_id).bind(id).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(true)
}

/// その人の データ ぜんぶ（ユーザ・ログインした日・記録・スタッピーの 会話と 予定）を もらって、SQLite を 入れかえる
///   まだ 送っていない ものが あれば もらわない（Ok(false)。送りおわってから もらう）
pub async fn pull_user(user_id: &str) -> Result<bool, String> {
    let lite = local::pool()?;
    if pending_of(user_id).await > 0 { return Ok(false); }
    let maria = crate::db::pool()?;
    let e2s = |e: sqlx::Error| check(e).to_string();
    pull_masters().await?;
    if !pull_account(user_id).await? { return Ok(false); }   // MariaDB に いない 人

    // MariaDB から 読む（PC の 日付と 同じ 文字の 形に する）
    let days: Vec<String> = sqlx::query_scalar("SELECT DATE_FORMAT(login_date, '%Y-%m-%d') FROM core_login_history WHERE user_id = ?")
        .bind(user_id).fetch_all(maria).await.map_err(e2s)?;
    let usage = sqlx::query("SELECT app_id, DATE_FORMAT(use_date, '%Y-%m-%d') AS d, CAST(use_hour AS SIGNED) AS h, CAST(seconds AS SIGNED) AS s FROM records_usage_time WHERE user_id = ?")
        .bind(user_id).fetch_all(maria).await.map_err(e2s)?;
    let study = sqlx::query("SELECT app_id, time_key, DATE_FORMAT(study_date, '%Y-%m-%d') AS d, CAST(seconds AS SIGNED) AS s FROM records_study_time WHERE user_id = ?")
        .bind(user_id).fetch_all(maria).await.map_err(e2s)?;
    let stats = sqlx::query("SELECT app_id, stat_key, CAST(stat_value AS SIGNED) AS v, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS at FROM records_user_stat WHERE user_id = ?")
        .bind(user_id).fetch_all(maria).await.map_err(e2s)?;
    // ホームの テーブルは 03 を 流していない DB には ない（そのときは 入れかえない）
    let chats = sqlx::query(
        "SELECT chat_id, CAST(speaker AS SIGNED) AS speaker, body, DATE_FORMAT(sent_at, '%Y-%m-%d %H:%i:%s.%f') AS at \
         FROM home_stappy_chat WHERE user_id = ? ORDER BY sent_at DESC LIMIT 500",
    )
    .bind(user_id).fetch_all(maria).await.map_err(check).ok();
    let plans = sqlx::query(
        "SELECT schedule_id, title, DATE_FORMAT(schedule_date, '%Y-%m-%d') AS d, TIME_FORMAT(start_time, '%H:%i') AS t, CAST(is_done AS SIGNED) AS done, \
           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS c, DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS u \
         FROM home_schedule WHERE user_id = ?",
    )
    .bind(user_id).fetch_all(maria).await.map_err(check).ok();
    // 各アプリの MariaDB へ 送る テーブル（-- @sync。src/appdb.rs）
    let app_rows = crate::appdb::fetch(maria, user_id).await.map_err(e2s)?;

    // SQLite を 入れかえる（いちばん はじめに 書いて、ほかが 書けないように してから「まだ 送っていない もの」を もう一度 見る）
    let e = |e: sqlx::Error| e.to_string();
    let mut tx = lite.begin().await.map_err(e)?;
    sqlx::query("INSERT OR REPLACE INTO sync_state (state_key, state_value, updated_at) VALUES (?, ?, ?)")
        .bind(format!("pulled_at:{user_id}")).bind(local::now()).bind(local::now()).execute(&mut *tx).await.map_err(e)?;
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sync_outbox WHERE user_id = ? AND failed = 0").bind(user_id).fetch_one(&mut *tx).await.map_err(e)?;
    if left > 0 { return Ok(false); }   // もらっている あいだに 書いた（tx を 落として やめる）
    // 入れかえている あいだは、各アプリの テーブルの トリガー（送る 予定の 箱に 入れる）を 止める（さいごに 消す）
    sqlx::query("INSERT OR REPLACE INTO sync_state (state_key, state_value, updated_at) VALUES ('pulling', ?, ?)")
        .bind(user_id).bind(local::now()).execute(&mut *tx).await.map_err(e)?;
    crate::appdb::replace(&mut tx, user_id, &app_rows).await.map_err(e)?;

    for t in ["core_login_history", "records_usage_time", "records_study_time", "records_user_stat"] {
        sqlx::query(&format!("DELETE FROM {t} WHERE user_id = ?")).bind(user_id).execute(&mut *tx).await.map_err(e)?;
    }
    for d in &days {
        sqlx::query("INSERT OR IGNORE INTO core_login_history (user_id, login_date) VALUES (?, ?)").bind(user_id).bind(d).execute(&mut *tx).await.map_err(e)?;
    }
    for r in &usage {
        sqlx::query("INSERT OR REPLACE INTO records_usage_time (user_id, app_id, use_date, use_hour, seconds) VALUES (?, ?, ?, ?, ?)")
            .bind(user_id).bind(r.get::<String, _>("app_id")).bind(r.get::<String, _>("d")).bind(r.get::<i64, _>("h")).bind(r.get::<i64, _>("s"))
            .execute(&mut *tx).await.map_err(e)?;
    }
    for r in &study {
        sqlx::query("INSERT OR REPLACE INTO records_study_time (user_id, app_id, time_key, study_date, seconds) VALUES (?, ?, ?, ?, ?)")
            .bind(user_id).bind(r.get::<String, _>("app_id")).bind(r.get::<String, _>("time_key")).bind(r.get::<String, _>("d")).bind(r.get::<i64, _>("s"))
            .execute(&mut *tx).await.map_err(e)?;
    }
    for r in &stats {
        sqlx::query("INSERT OR REPLACE INTO records_user_stat (user_id, app_id, stat_key, stat_value, updated_at) VALUES (?, ?, ?, ?, ?)")
            .bind(user_id).bind(r.get::<String, _>("app_id")).bind(r.get::<String, _>("stat_key")).bind(r.get::<i64, _>("v")).bind(r.get::<String, _>("at"))
            .execute(&mut *tx).await.map_err(e)?;
    }
    if let Some(chats) = &chats {
        sqlx::query("DELETE FROM home_stappy_chat WHERE user_id = ?").bind(user_id).execute(&mut *tx).await.map_err(e)?;
        for r in chats {
            // %f は 6 けた（マイクロ秒）→ ミリ秒の 3 けたに そろえる
            let at: String = r.get("at");
            let at = at.get(..23).unwrap_or(&at).to_owned();
            sqlx::query("INSERT OR REPLACE INTO home_stappy_chat (chat_id, user_id, speaker, body, sent_at) VALUES (?, ?, ?, ?, ?)")
                .bind(r.get::<String, _>("chat_id")).bind(user_id).bind(r.get::<i64, _>("speaker")).bind(r.get::<String, _>("body")).bind(at)
                .execute(&mut *tx).await.map_err(e)?;
        }
    }
    if let Some(plans) = &plans {
        sqlx::query("DELETE FROM home_schedule WHERE user_id = ?").bind(user_id).execute(&mut *tx).await.map_err(e)?;
        for r in plans {
            sqlx::query("INSERT OR REPLACE INTO home_schedule (schedule_id, user_id, title, schedule_date, start_time, is_done, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
                .bind(r.get::<String, _>("schedule_id")).bind(user_id).bind(r.get::<String, _>("title")).bind(r.get::<String, _>("d"))
                .bind(r.get::<Option<String>, _>("t")).bind(r.get::<i64, _>("done")).bind(r.get::<String, _>("c")).bind(r.get::<String, _>("u"))
                .execute(&mut *tx).await.map_err(e)?;
        }
    }
    sqlx::query("DELETE FROM sync_state WHERE state_key = 'pulling'").execute(&mut *tx).await.map_err(e)?;
    tx.commit().await.map_err(e)?;
    *LAST_ERROR.write().unwrap() = None;
    Ok(true)
}

/// その人の まだ 送っていない 数（ことわられた ものは 数えない）
async fn pending_of(user_id: &str) -> i64 {
    let Ok(lite) = local::pool() else { return 0 };
    sqlx::query_scalar("SELECT COUNT(*) FROM sync_outbox WHERE user_id = ? AND failed = 0").bind(user_id).fetch_one(lite).await.unwrap_or(0)
}

// ───────── 画面（JS）から 呼ぶ ─────────

/// 同期の ようす
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    online: bool,                 // MariaDB を 使える
    busy: bool,                   // 送っている・もらっている とちゅう
    pending: i64,                 // まだ 送っていない 数（ぜんぶの 人）
    failed: i64,                  // MariaDB に ことわられた 数
    last_error: Option<String>,   // さいごの エラー
    pulled: u64,                  // もらった 回数（変わったら 画面が 読みなおす）
    pulled_at: Option<String>,    // 今の 人の データを さいごに もらった 日時
    local_path: String,           // SQLite の ファイルの 場所
    local_error: Option<String>,  // SQLite を 開けなかった わけ
}

async fn status() -> SyncStatus {
    let (pending, failed) = match local::pool() {
        Ok(lite) => {
            let p: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sync_outbox WHERE failed = 0").fetch_one(lite).await.unwrap_or(0);
            let f: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sync_outbox WHERE failed = 1").fetch_one(lite).await.unwrap_or(0);
            (p, f)
        }
        Err(_) => (0, 0),
    };
    let last_error = match failed {
        0 => LAST_ERROR.read().unwrap().clone(),
        _ => match local::pool() {
            Ok(lite) => sqlx::query_scalar("SELECT op || '：' || COALESCE(last_error, '') FROM sync_outbox WHERE failed = 1 ORDER BY outbox_id DESC LIMIT 1")
                .fetch_optional(lite).await.ok().flatten(),
            Err(_) => None,
        },
    };
    let pulled_at = match current() { Some(u) => local::state_get(&format!("pulled_at:{u}")).await, None => None };
    SyncStatus {
        online: online(),
        busy: BUSY.load(Ordering::Relaxed),
        pending,
        failed,
        last_error,
        pulled: PULLED.load(Ordering::Relaxed),
        pulled_at,
        local_path: local::path(),
        local_error: local::error(),
    }
}

/// 同期の ようす  → await invoke("sync_status")
#[tauri::command]
pub async fn sync_status() -> SyncStatus {
    status().await
}

/// 今 使っている 人を 伝えて、すぐ つなぎなおし → 送る → もらう を 行う（おわってから 返す）
///   JS：await invoke("sync_now", { userId })（起動したとき・ログアウトしたとき・画面の 上の 札を 押したとき）
#[tauri::command]
pub async fn sync_now(user_id: Option<String>) -> SyncStatus {
    set_current(user_id);
    PULL_DUE.store(true, Ordering::Release);
    if !crate::db::is_connected() {
        if crate::db::reconnect_quiet().await { OFFLINE.store(false, Ordering::Relaxed); }
    } else if OFFLINE.load(Ordering::Relaxed) {
        round().await;
    }
    if online() {
        // 裏の 仕事が おわるのを 待ってから 自分で 行う（同時に 送らない。10 秒 待っても おわらなければ 裏に まかせる）
        let mut mine = false;
        for _ in 0..100 {
            if !BUSY.swap(true, Ordering::AcqRel) { mine = true; break; }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        if mine {
            run_once().await;
            BUSY.store(false, Ordering::Release);
            if AGAIN.swap(false, Ordering::AcqRel) { kick(); }   // とちゅうで 頼まれていた 分
        }
    }
    status().await
}

/// MariaDB に ことわられた ものを もう一度 送る（画面の 上の 札の「もう一度 送る」）
///   JS：await invoke("sync_retry_failed", { userId })
#[tauri::command]
pub async fn sync_retry_failed(user_id: Option<String>) -> SyncStatus {
    if let Ok(lite) = local::pool() {
        let _ = sqlx::query("UPDATE sync_outbox SET failed = 0 WHERE failed = 1").execute(lite).await;
    }
    sync_now(user_id).await
}

/// MariaDB に ことわられた ものを 消す（送らない。PC の 中の 記録は、つぎに MariaDB から もらうと MariaDB と 同じに なる）
///   JS：await invoke("sync_discard_failed")
#[tauri::command]
pub async fn sync_discard_failed() -> SyncStatus {
    if let Ok(lite) = local::pool() {
        let _ = sqlx::query("DELETE FROM sync_outbox WHERE failed = 1").execute(lite).await;
    }
    *LAST_ERROR.write().unwrap() = None;
    kick();
    status().await
}

/// lib.rs から使う：この 名前の 関数を ここへ わたす（「sync_」で はじまる ほかの 名前は 各アプリの rust/main.rs へ）
pub const COMMANDS: [&str; 4] = ["sync_status", "sync_now", "sync_retry_failed", "sync_discard_failed"];
pub fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    tauri::generate_handler![sync_status, sync_now, sync_retry_failed, sync_discard_failed]
}

/// テストで 使う：送る → もらう を 1 回（裏の 仕事と 同時に ならないように sync_now と 同じ 形で）
#[cfg(test)]
pub async fn run_for_test(user_id: &str) -> SyncStatus {
    OFFLINE.store(false, Ordering::Relaxed);
    sync_now(Some(user_id.into())).await
}
