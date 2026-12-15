// ═══════════════════════════════════════════════════════════════
//  学習の記録（アプリを 開いていた 時間・学習時間の 内訳・大事な 数・ランキング）を データベース（MariaDB）で あつかう
//  ★ このファイルは本体の共通部分です（各アプリの rust/main.rs ではない）
//
//  使うテーブル（docs/sql/03_create_app_tables.sql）
//    records_usage_time … アプリを 開いていた 時間（人・アプリ・日付・時 ごとの 秒）
//    records_study_time … 学習時間の 内訳（人・アプリ・内訳の キー・日付 ごとの 秒。home_setting/<アプリ>.js の time）
//    records_user_stat  … 大事な 数（人・アプリ・数の キー。home_setting/<アプリ>.js の stats）
//    ランキングでは core_login_history（連続日数）と friends_list（フレンド）も 読む
//
//  画面（JS）からは core/storage/usage.js・stats.js・app-data.js が
//    invoke("records_load", { … }) のように呼ぶ（lib.rs で「records_」で はじまる名前を ここへ 渡している）
//  アプリを 開くとき（ロード画面の あいだ）に、そのアプリに 必要な ものだけ 読む（core/storage/app-data.js）
//
//  きまり
//    ・日付は 画面（PC）の 日付を 文字で もらう（"2026-12-07"）。PC と DB の 時計が ずれていても 日付が 合うように
//    ・時間は 秒（整数）。同じ 行が あれば 足していく（INSERT … ON DUPLICATE KEY UPDATE）
//    ・オフラインでも 記録できるように、まず PC の 中の SQLite（src/local.rs）に 書いて・読む
//      書いた ものは 送る 予定の 箱（sync_outbox）に ためて、MariaDB に つながったら 送る（src/sync.rs）
//      時間は「足した 分」を 送るので、2 台の PC で 使っても 時間が 足し合わされる
//    ・ランキング（ほかの 人の 時間）は オンラインの ときに MariaDB から 読んで、PC に 覚えておく（オフラインの ときは それを 出す）
// ═══════════════════════════════════════════════════════════════
use crate::db::pool;
use crate::local;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;
use std::collections::HashMap;

// ───────── 画面と やりとりする 形（JS では appId・timeKey … の名前になる） ─────────

/// アプリを 開いていた 時間 1 行（日付・時・アプリ・秒）
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageRow {
    date: String,   // 2026-12-07
    hour: i64,      // 0〜23
    app_id: String,
    sec: i64,
}

/// 学習時間の 内訳（その アプリ・内訳の キーの これまでの 合計の 秒）
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyRow {
    app_id: String,
    time_key: String,
    sec: i64,
}

/// 大事な 数
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatRow {
    app_id: String,
    stat_key: String,
    value: i64,
}

/// records_load が 返す もの（たのまれなかった ものは 空）
#[derive(Serialize)]
pub struct Records {
    usage: Vec<UsageRow>,
    study: Vec<StudyRow>,
    stats: Vec<StatRow>,
}

/// ランキングの 1 人分（秒）と 連続ログイン日数
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Rank {
    user_id: String,
    today_sec: i64,
    week_sec: i64,
    last_week_sec: i64,
    total_sec: i64,
    streak: i64,
}

// ───────── 共通の 小さな関数 ─────────

/// DB の エラーを、画面に出せる文にする
fn db_err(e: sqlx::Error) -> String {
    let e = crate::sync::check(e);   // つながらない エラーなら オフラインに する（src/sync.rs）
    let text = e.to_string();
    if text.contains("doesn't exist") {
        return format!("学習の記録の テーブルが ありません（docs/sql/03_create_app_tables.sql を 流してください）：{text}");
    }
    if text.contains("fk_records_") && text.contains("_app") { return format!("アプリの id が core_app に ありません：{text}"); }
    format!("データベースの エラー：{text}")
}

/// SQLite の エラーを、画面に出せる文にする
fn lite_err(e: sqlx::Error) -> String {
    format!("PC の 中の データベース（SQLite）の エラー：{e}")
}

/// "2026-12-07" の 形か（ちがえば エラー）
fn check_date(d: &str) -> Result<chrono::NaiveDate, String> {
    chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").map_err(|_| format!("日付の 形が 正しくありません：{d}"))
}

/// IN ( ?, ?, … ) の ? を n こ
fn marks(n: usize) -> String {
    vec!["?"; n].join(", ")
}

// ───────── 画面から呼ぶ 関数（invoke("records_…")） ─────────

/// 記録を 読む（PC の 中の SQLite から。オフラインでも 読める）
///   app_id … その アプリの 内訳と 大事な 数だけ 読む（null なら 全部の アプリ）
///   usage  … true なら アプリを 開いていた 時間も 読む（ホーム・記録の ページ）
///   study  … true なら 内訳と 大事な 数も 読む
#[tauri::command]
pub async fn records_load(user_id: String, app_id: Option<String>, usage: bool, study: bool) -> Result<Records, String> {
    let lite = local::pool()?;
    let mut out = Records { usage: vec![], study: vec![], stats: vec![] };
    if usage {
        let rows = sqlx::query(
            "SELECT use_date AS d, use_hour AS h, app_id, seconds AS s FROM records_usage_time WHERE user_id = ? ORDER BY use_date, use_hour",
        )
        .bind(&user_id)
        .fetch_all(lite)
        .await
        .map_err(lite_err)?;
        out.usage = rows.iter().map(|r| UsageRow { date: r.get("d"), hour: r.get("h"), app_id: r.get("app_id"), sec: r.get("s") }).collect();
    }
    if study {
        let filter = if app_id.is_some() { " AND app_id = ?" } else { "" };
        let sql = format!("SELECT app_id, time_key, SUM(seconds) AS s FROM records_study_time WHERE user_id = ?{filter} GROUP BY app_id, time_key");
        let mut q = sqlx::query(&sql).bind(&user_id);
        if let Some(a) = &app_id { q = q.bind(a); }
        let rows = q.fetch_all(lite).await.map_err(lite_err)?;
        out.study = rows.iter().map(|r| StudyRow { app_id: r.get("app_id"), time_key: r.get("time_key"), sec: r.get("s") }).collect();

        let sql = format!("SELECT app_id, stat_key, stat_value AS v FROM records_user_stat WHERE user_id = ?{filter}");
        let mut q = sqlx::query(&sql).bind(&user_id);
        if let Some(a) = &app_id { q = q.bind(a); }
        let rows = q.fetch_all(lite).await.map_err(lite_err)?;
        out.stats = rows.iter().map(|r| StatRow { app_id: r.get("app_id"), stat_key: r.get("stat_key"), value: r.get("v") }).collect();
    }
    Ok(out)
}

/// アプリを 開いていた 時間を 足す（30 秒ごと などに まとめて 送られてくる）。同じ 日・時・アプリの 行が あれば 足す（1 時間 3600 秒まで）
///   PC の 中に 足して、足した 分を MariaDB へ 送る 予定の 箱に ためる
#[tauri::command]
pub async fn records_add_usage(user_id: String, rows: Vec<UsageRow>) -> Result<(), String> {
    let rows: Vec<&UsageRow> = rows.iter().filter(|r| r.sec > 0).collect();
    for r in &rows {
        check_date(&r.date)?;
        if !(0..24).contains(&r.hour) { return Err(format!("時が 正しくありません：{}", r.hour)); }
    }
    if rows.is_empty() { return Ok(()); }
    let mut tx = local::pool()?.begin().await.map_err(lite_err)?;
    for r in &rows {
        sqlx::query(
            "INSERT INTO records_usage_time (user_id, app_id, use_date, use_hour, seconds) VALUES (?, ?, ?, ?, ?) \
             ON CONFLICT (user_id, app_id, use_date, use_hour) DO UPDATE SET seconds = MIN(seconds + excluded.seconds, 3600)",
        )
        .bind(&user_id)
        .bind(&r.app_id)
        .bind(&r.date)
        .bind(r.hour)
        .bind(r.sec)
        .execute(&mut *tx)
        .await
        .map_err(lite_err)?;
    }
    crate::sync::enqueue(&mut tx, &user_id, "usage_add", json!({ "userId": user_id, "rows": rows })).await.map_err(lite_err)?;
    tx.commit().await.map_err(lite_err)?;
    crate::sync::kick();
    Ok(())
}

/// 学習時間の 内訳を 足す（date の 行に sec 秒）。PC の 中に 足して、MariaDB へ 送る 予定の 箱に ためる
#[tauri::command]
pub async fn records_add_study(user_id: String, app_id: String, time_key: String, date: String, sec: i64) -> Result<(), String> {
    check_date(&date)?;
    if sec <= 0 { return Ok(()); }
    let mut tx = local::pool()?.begin().await.map_err(lite_err)?;
    sqlx::query(
        "INSERT INTO records_study_time (user_id, app_id, time_key, study_date, seconds) VALUES (?, ?, ?, ?, ?) \
         ON CONFLICT (user_id, app_id, time_key, study_date) DO UPDATE SET seconds = seconds + excluded.seconds",
    )
    .bind(&user_id)
    .bind(&app_id)
    .bind(&time_key)
    .bind(&date)
    .bind(sec)
    .execute(&mut *tx)
    .await
    .map_err(lite_err)?;
    let p = json!({ "userId": user_id, "appId": app_id, "timeKey": time_key, "date": date, "sec": sec });
    crate::sync::enqueue(&mut tx, &user_id, "study_add", p).await.map_err(lite_err)?;
    tx.commit().await.map_err(lite_err)?;
    crate::sync::kick();
    Ok(())
}

/// 大事な 数を value に する。PC の 中を 変えて、MariaDB へ 送る 予定の 箱に ためる（2 台で 変えたら、あとから 送った ほう）
#[tauri::command]
pub async fn records_set_stat(user_id: String, app_id: String, stat_key: String, value: i64) -> Result<(), String> {
    let value = value.max(0);
    let mut tx = local::pool()?.begin().await.map_err(lite_err)?;
    sqlx::query(
        "INSERT INTO records_user_stat (user_id, app_id, stat_key, stat_value, updated_at) VALUES (?, ?, ?, ?, ?) \
         ON CONFLICT (user_id, app_id, stat_key) DO UPDATE SET stat_value = excluded.stat_value, updated_at = excluded.updated_at",
    )
    .bind(&user_id)
    .bind(&app_id)
    .bind(&stat_key)
    .bind(value)
    .bind(local::now())
    .execute(&mut *tx)
    .await
    .map_err(lite_err)?;
    let p = json!({ "userId": user_id, "appId": app_id, "statKey": stat_key, "value": value });
    crate::sync::enqueue(&mut tx, &user_id, "stat_set", p).await.map_err(lite_err)?;
    tx.commit().await.map_err(lite_err)?;
    crate::sync::kick();
    Ok(())
}

/// ホームの 掲示板の ランキング：自分・DB の フレンド・ids の 人の、今日・今週・先週・これまでの 時間と 連続ログイン日数
///   apps … 数える アプリ（プログラム学習〜タイマー。ホームなどは 数えない）
///   today・monday・last_monday … 今日・今週の 月曜日・先週の 月曜日（PC の 日付）
///   オンライン … MariaDB から 読んで、PC に 覚えておく（sync_state の ranking:<user_id>）
///   オフライン … 覚えておいた ものを 出す（自分の 分だけは PC の 中の 記録から 今の 数に する）
#[tauri::command]
pub async fn records_ranking(
    user_id: String,
    ids: Vec<String>,
    apps: Vec<String>,
    today: String,
    monday: String,
    last_monday: String,
) -> Result<Vec<Rank>, String> {
    let key = format!("ranking:{user_id}");
    if crate::sync::online() {
        match remote_ranking(&user_id, ids.clone(), &apps, &today, &monday, &last_monday).await {
            Ok(list) => {
                if let Ok(text) = serde_json::to_string(&list) { let _ = local::state_set(&key, &text).await; }
                return Ok(list);
            }
            Err(e) if crate::sync::online() => return Err(e),
            Err(_) => {}   // とちゅうで つながらなく なった → 覚えておいた もの
        }
    }
    // オフライン：覚えておいた ランキング ＋ 自分は PC の 中の 記録から
    let mut list: Vec<Rank> = match local::state_get(&key).await {
        Some(text) => serde_json::from_str(&text).unwrap_or_default(),
        None => vec![],
    };
    let me = local_rank(&user_id, &apps, &today, &monday, &last_monday).await?;
    list.retain(|r| r.user_id != user_id);
    for id in ids.iter().filter(|id| **id != user_id) {
        if !list.iter().any(|r| r.user_id == *id) {
            list.push(Rank { user_id: id.clone(), today_sec: 0, week_sec: 0, last_week_sec: 0, total_sec: 0, streak: 0 });
        }
    }
    list.insert(0, me);
    Ok(list)
}

/// 自分の ランキングの 数（PC の 中の SQLite から）
async fn local_rank(user_id: &str, apps: &[String], today: &str, monday: &str, last_monday: &str) -> Result<Rank, String> {
    let today_d = check_date(today)?;
    check_date(monday)?;
    check_date(last_monday)?;
    let lite = local::pool()?;
    let (mut t, mut w, mut lw, mut a) = (0, 0, 0, 0);
    if !apps.is_empty() {
        let sql = format!(
            "SELECT COALESCE(SUM(CASE WHEN use_date = ? THEN seconds ELSE 0 END), 0) AS t, \
               COALESCE(SUM(CASE WHEN use_date >= ? AND use_date <= ? THEN seconds ELSE 0 END), 0) AS w, \
               COALESCE(SUM(CASE WHEN use_date >= ? AND use_date < ? THEN seconds ELSE 0 END), 0) AS lw, \
               COALESCE(SUM(seconds), 0) AS a \
             FROM records_usage_time WHERE user_id = ? AND app_id IN ({})",
            marks(apps.len())
        );
        let mut q = sqlx::query(&sql).bind(today).bind(monday).bind(today).bind(last_monday).bind(monday).bind(user_id);
        for x in apps { q = q.bind(x); }
        let r = q.fetch_one(lite).await.map_err(lite_err)?;
        (t, w, lw, a) = (r.get("t"), r.get("w"), r.get("lw"), r.get("a"));
    }
    let days: Vec<String> = sqlx::query_scalar("SELECT login_date FROM core_login_history WHERE user_id = ?").bind(user_id).fetch_all(lite).await.map_err(lite_err)?;
    let set: std::collections::HashSet<chrono::NaiveDate> = days.iter().filter_map(|d| chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").ok()).collect();
    let mut d = if set.contains(&today_d) { today_d } else { today_d - chrono::Duration::days(1) };
    let mut streak = 0;
    while set.contains(&d) { streak += 1; d -= chrono::Duration::days(1); }
    Ok(Rank { user_id: user_id.to_owned(), today_sec: t, week_sec: w, last_week_sec: lw, total_sec: a, streak })
}

/// ランキング：MariaDB（自分・DB の フレンド・ids の 人）
async fn remote_ranking(
    user_id: &str,
    ids: Vec<String>,
    apps: &[String],
    today: &str,
    monday: &str,
    last_monday: &str,
) -> Result<Vec<Rank>, String> {
    let (user_id, today, monday, last_monday) = (user_id.to_owned(), today.to_owned(), monday.to_owned(), last_monday.to_owned());
    let today_d = check_date(&today)?;
    check_date(&monday)?;
    check_date(&last_monday)?;
    // 人の 一覧：自分 ＋ たのまれた 人 ＋ DB の フレンド（friends_list が まだ ないときは 足さない）
    let mut who: Vec<String> = vec![user_id.clone()];
    who.extend(ids);
    if let Ok(rows) = sqlx::query("SELECT friend_user_id FROM friends_list WHERE user_id = ?").bind(&user_id).fetch_all(pool()?).await {
        who.extend(rows.iter().map(|r| r.get::<String, _>("friend_user_id")));
    }
    who.sort();
    who.dedup();
    if apps.is_empty() { return Ok(vec![]); }

    // 時間の 合計（1 回の SQL で 4 つ 出す）
    let sql = format!(
        "SELECT user_id, \
           CAST(SUM(IF(use_date = ?, seconds, 0)) AS SIGNED) AS t, \
           CAST(SUM(IF(use_date >= ? AND use_date <= ?, seconds, 0)) AS SIGNED) AS w, \
           CAST(SUM(IF(use_date >= ? AND use_date < ?, seconds, 0)) AS SIGNED) AS lw, \
           CAST(SUM(seconds) AS SIGNED) AS a \
         FROM records_usage_time WHERE user_id IN ({}) AND app_id IN ({}) GROUP BY user_id",
        marks(who.len()),
        marks(apps.len())
    );
    let mut q = sqlx::query(&sql).bind(&today).bind(&monday).bind(&today).bind(&last_monday).bind(&monday);
    for w in &who { q = q.bind(w); }
    for a in apps { q = q.bind(a); }
    let rows = q.fetch_all(pool()?).await.map_err(db_err)?;
    let mut sums: HashMap<String, (i64, i64, i64, i64)> = HashMap::new();
    for r in &rows {
        sums.insert(r.get("user_id"), (r.get("t"), r.get("w"), r.get("lw"), r.get("a")));
    }

    // 連続ログイン日数：今日（今日が まだなら きのう）から さかのぼって 続いている 日数
    let from = today_d - chrono::Duration::days(400);
    let sql = format!(
        "SELECT user_id, DATE_FORMAT(login_date, '%Y-%m-%d') AS d FROM core_login_history \
         WHERE user_id IN ({}) AND login_date >= ? AND login_date <= ?",
        marks(who.len())
    );
    let mut q = sqlx::query(&sql);
    for w in &who { q = q.bind(w); }
    let rows = q.bind(from.format("%Y-%m-%d").to_string()).bind(&today).fetch_all(pool()?).await.map_err(db_err)?;
    let mut days: HashMap<String, std::collections::HashSet<chrono::NaiveDate>> = HashMap::new();
    for r in &rows {
        if let Ok(d) = chrono::NaiveDate::parse_from_str(&r.get::<String, _>("d"), "%Y-%m-%d") {
            days.entry(r.get("user_id")).or_default().insert(d);
        }
    }
    let streak_of = |id: &str| -> i64 {
        let Some(set) = days.get(id) else { return 0 };
        let mut d = if set.contains(&today_d) { today_d } else { today_d - chrono::Duration::days(1) };
        let mut n = 0;
        while set.contains(&d) { n += 1; d -= chrono::Duration::days(1); }
        n
    };

    Ok(who
        .iter()
        .map(|id| {
            let (t, w, lw, a) = sums.get(id).copied().unwrap_or((0, 0, 0, 0));
            Rank { user_id: id.clone(), today_sec: t, week_sec: w, last_week_sec: lw, total_sec: a, streak: streak_of(id) }
        })
        .collect())
}

/// lib.rs から使う：「records_」で はじまる 関数を ここへ わたす
pub fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    tauri::generate_handler![records_load, records_add_usage, records_add_study, records_set_stat, records_ranking]
}
