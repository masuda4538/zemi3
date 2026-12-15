// ═══════════════════════════════════════════════════════════════
//  ホーム：スタッピーとの会話・予定 を DB（MariaDB）に 入れる・読む ★ 自由に書きかえてよい
//  rust/main.rs（窓口）から呼ばれます。
//  オフラインでも 使えるように、PC の 中の SQLite（本体の crate::local::pool()）に 書いて・読む
//    書いた ものは 送る 予定の 箱に ためて（crate::sync::enqueue）、MariaDB に つながったら 本体が 送る（src-tauri/src/sync.rs）
//    MariaDB の 最新は、本体が ログインした ときなどに SQLite へ もらってくる
//
//  使う テーブル（MariaDB は docs/sql/03_create_app_tables.sql の「6. ホーム」、SQLite は docs/sql/sqlite/01_local_tables.sql）
//    home_stappy_chat … スタッピーとの 会話（1 つの ことばが 1 行。speaker：0 自分 ／ 1 スタッピー）
//    home_schedule    … 予定（日付・時刻・内容・終わったか）
// ═══════════════════════════════════════════════════════════════
use serde::Serialize;
use serde_json::json;

/// 予定 1 つ（JS では scheduleId・title・date・time・done）
#[derive(sqlx::FromRow, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub schedule_id: String,
    pub title: String,
    pub date: String,           // 2026-12-20（SQL の DATE_FORMAT で 文字に している）
    pub time: Option<String>,   // 15:00（時刻なしは NULL → null）
    pub done: bool,
}

/// 会話 1 つ（JS では role・text・at）
#[derive(sqlx::FromRow, Serialize)]
pub struct ChatRow {
    pub role: String,   // "user" ／ "stappy"
    pub text: String,
    pub at: String,     // 2026-12-14 19:05
}

/// 予定を 読む SQL の 列（どの 関数でも 同じ 形で 読む。SQLite では 日付・時刻は もともと 文字）
const SCHEDULE_COLS: &str = "schedule_id, title, schedule_date AS date, start_time AS time, is_done AS done";

/// DB の エラーを わかる 文に
fn db_error(e: sqlx::Error) -> String {
    format!("PC の 中の データベース（SQLite）の エラー：{e}")
}

/// でたらめな 数（ID を作るのに使う。src-tauri/src/account.rs と 同じ 作りかた）
fn random_u64() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNT: AtomicU64 = AtomicU64::new(0);
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    h.write_u64(COUNT.fetch_add(1, Ordering::Relaxed));
    h.finish()
}

/// 英数字 8 けたの ID（数字と 英字が かならず 両方 入る。見まちがえやすい 0 O 1 I L は 使わない）
pub fn new_id() -> String {
    const CHARS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    loop {
        let id: String = (0..8).map(|_| CHARS[(random_u64() % CHARS.len() as u64) as usize] as char).collect();
        if id.chars().any(|c| c.is_ascii_digit()) && id.chars().any(|c| c.is_ascii_alphabetic()) {
            return id;
        }
    }
}

/// ID が 重なった（UNIQUE constraint failed）か
fn is_dup(e: &sqlx::Error) -> bool {
    e.to_string().contains("UNIQUE constraint failed")
}

// ───────── 会話 ─────────

/// 会話を 1 つ 入れる（speaker：0 自分 ／ 1 スタッピー）
pub async fn save_chat(user_id: &str, speaker: u8, text: &str) -> Result<(), String> {
    let pool = crate::local::pool()?;
    for _ in 0..5 {
        let id = new_id();
        let at = crate::local::now_ms();
        let mut tx = pool.begin().await.map_err(db_error)?;
        let r = sqlx::query("INSERT INTO home_stappy_chat (chat_id, user_id, speaker, body, sent_at) VALUES (?, ?, ?, ?, ?)")
            .bind(&id)
            .bind(user_id)
            .bind(speaker)
            .bind(text)
            .bind(&at)
            .execute(&mut *tx)
            .await;
        match r {
            Ok(_) => {
                let p = json!({ "chatId": id, "userId": user_id, "speaker": speaker, "body": text, "sentAt": at });
                crate::sync::enqueue(&mut tx, user_id, "chat_add", p).await.map_err(db_error)?;
                tx.commit().await.map_err(db_error)?;
                crate::sync::kick();   // MariaDB へ 送る（オフラインなら あとで）
                return Ok(());
            }
            Err(e) if is_dup(&e) => continue,   // ID が たまたま 同じだった → 作りなおす
            Err(e) => return Err(db_error(e)),
        }
    }
    Err("ID を 作れませんでした。もう一度 ためしてください。".into())
}

/// 新しい 会話から limit こ（古い 順に ならべて 返す）
pub async fn history(user_id: &str, limit: u32) -> Result<Vec<ChatRow>, String> {
    let pool = crate::local::pool()?;
    sqlx::query_as::<_, ChatRow>(
        "SELECT role, text, at FROM ( \
           SELECT CASE WHEN speaker = 0 THEN 'user' ELSE 'stappy' END AS role, body AS text, \
                  substr(sent_at, 1, 16) AS at, sent_at \
           FROM home_stappy_chat WHERE user_id = ? ORDER BY sent_at DESC LIMIT ? \
         ) t ORDER BY sent_at",
    )
    .bind(user_id)
    .bind(limit)
    .fetch_all(pool)
    .await
    .map_err(db_error)
}

// ───────── 予定 ─────────

/// 予定の 一覧：今日から 先の 予定 ＋ すぎたけど まだ 終わっていない 予定（日付・時刻の 順。時刻なしは その日の さいご）
pub async fn schedules(user_id: &str) -> Result<Vec<Schedule>, String> {
    let pool = crate::local::pool()?;
    sqlx::query_as::<_, Schedule>(&format!(
        "SELECT {SCHEDULE_COLS} FROM home_schedule \
         WHERE user_id = ? AND (schedule_date >= ? OR is_done = 0) \
         ORDER BY schedule_date, start_time IS NULL, start_time, created_at LIMIT 100"
    ))
    .bind(user_id)
    .bind(crate::local::today())
    .fetch_all(pool)
    .await
    .map_err(db_error)
}

/// 予定を 足す（date：2026-12-20 ／ time：15:00 か None）。足した 予定を 返す
pub async fn add_schedule(user_id: &str, title: &str, date: &str, time: Option<&str>) -> Result<Schedule, String> {
    let title = title.trim();
    if title.is_empty() { return Err("予定の 内容を 入れてください。".into()); }
    if title.chars().count() > 100 { return Err("予定の 内容は 100 文字までに してください。".into()); }
    let date = chrono::NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d").map_err(|_| "日付が 正しくありません。".to_string())?;
    let time = match time.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => Some(chrono::NaiveTime::parse_from_str(t, "%H:%M").map_err(|_| "時刻が 正しくありません。".to_string())?),
        None => None,
    };
    let (date, time) = (date.format("%Y-%m-%d").to_string(), time.map(|t| t.format("%H:%M").to_string()));
    let pool = crate::local::pool()?;
    for _ in 0..5 {
        let id = new_id();
        let now = crate::local::now();
        let mut tx = pool.begin().await.map_err(db_error)?;
        let r = sqlx::query("INSERT INTO home_schedule (schedule_id, user_id, title, schedule_date, start_time, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(&id)
            .bind(user_id)
            .bind(title)
            .bind(&date)
            .bind(&time)
            .bind(&now)
            .bind(&now)
            .execute(&mut *tx)
            .await;
        match r {
            Ok(_) => {
                let p = json!({ "scheduleId": id, "userId": user_id, "title": title, "date": date, "time": time, "createdAt": now });
                crate::sync::enqueue(&mut tx, user_id, "schedule_add", p).await.map_err(db_error)?;
                tx.commit().await.map_err(db_error)?;
                crate::sync::kick();
                return sqlx::query_as::<_, Schedule>(&format!("SELECT {SCHEDULE_COLS} FROM home_schedule WHERE schedule_id = ?"))
                    .bind(&id)
                    .fetch_one(pool)
                    .await
                    .map_err(db_error);
            }
            Err(e) if is_dup(&e) => continue,
            Err(e) => return Err(db_error(e)),
        }
    }
    Err("ID を 作れませんでした。もう一度 ためしてください。".into())
}

/// 終わった ／ まだ を 切りかえる（その人の 予定だけ）。変わったら true
pub async fn set_done(user_id: &str, schedule_id: &str, done: bool) -> Result<bool, String> {
    let mut tx = crate::local::pool()?.begin().await.map_err(db_error)?;
    let r = sqlx::query("UPDATE home_schedule SET is_done = ?, updated_at = ? WHERE schedule_id = ? AND user_id = ?")
        .bind(done)
        .bind(crate::local::now())
        .bind(schedule_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    let changed = r.rows_affected() > 0;
    if changed {
        let p = json!({ "scheduleId": schedule_id, "userId": user_id, "done": done });
        crate::sync::enqueue(&mut tx, user_id, "schedule_done", p).await.map_err(db_error)?;
    }
    tx.commit().await.map_err(db_error)?;
    if changed { crate::sync::kick(); }
    Ok(changed)
}

/// 予定を 消す（その人の 予定だけ）。消えたら true
pub async fn delete_schedule(user_id: &str, schedule_id: &str) -> Result<bool, String> {
    let mut tx = crate::local::pool()?.begin().await.map_err(db_error)?;
    let r = sqlx::query("DELETE FROM home_schedule WHERE schedule_id = ? AND user_id = ?")
        .bind(schedule_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    let changed = r.rows_affected() > 0;
    if changed {
        crate::sync::enqueue(&mut tx, user_id, "schedule_delete", json!({ "scheduleId": schedule_id, "userId": user_id })).await.map_err(db_error)?;
    }
    tx.commit().await.map_err(db_error)?;
    if changed { crate::sync::kick(); }
    Ok(changed)
}
