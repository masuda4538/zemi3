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
//    ・DB に つながっていないときは、画面に出せる文の エラーになる（そのときは 記録しない）
// ═══════════════════════════════════════════════════════════════
use crate::db::pool;
use serde::{Deserialize, Serialize};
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
#[derive(Serialize)]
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
    let text = e.to_string();
    if text.contains("doesn't exist") {
        return format!("学習の記録の テーブルが ありません（docs/sql/03_create_app_tables.sql を 流してください）：{text}");
    }
    if text.contains("fk_records_") && text.contains("_app") { return format!("アプリの id が core_app に ありません：{text}"); }
    format!("データベースの エラー：{text}")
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

/// 記録を 読む
///   app_id … その アプリの 内訳と 大事な 数だけ 読む（null なら 全部の アプリ）
///   usage  … true なら アプリを 開いていた 時間も 読む（ホーム・記録の ページ）
///   study  … true なら 内訳と 大事な 数も 読む
#[tauri::command]
pub async fn records_load(user_id: String, app_id: Option<String>, usage: bool, study: bool) -> Result<Records, String> {
    let mut out = Records { usage: vec![], study: vec![], stats: vec![] };
    if usage {
        let rows = sqlx::query(
            "SELECT DATE_FORMAT(use_date, '%Y-%m-%d') AS d, CAST(use_hour AS SIGNED) AS h, app_id, CAST(seconds AS SIGNED) AS s \
             FROM records_usage_time WHERE user_id = ? ORDER BY use_date, use_hour",
        )
        .bind(&user_id)
        .fetch_all(pool()?)
        .await
        .map_err(db_err)?;
        out.usage = rows.iter().map(|r| UsageRow { date: r.get("d"), hour: r.get("h"), app_id: r.get("app_id"), sec: r.get("s") }).collect();
    }
    if study {
        let filter = if app_id.is_some() { " AND app_id = ?" } else { "" };
        let sql = format!(
            "SELECT app_id, time_key, CAST(SUM(seconds) AS SIGNED) AS s FROM records_study_time WHERE user_id = ?{filter} GROUP BY app_id, time_key"
        );
        let mut q = sqlx::query(&sql).bind(&user_id);
        if let Some(a) = &app_id { q = q.bind(a); }
        let rows = q.fetch_all(pool()?).await.map_err(db_err)?;
        out.study = rows.iter().map(|r| StudyRow { app_id: r.get("app_id"), time_key: r.get("time_key"), sec: r.get("s") }).collect();

        let sql = format!("SELECT app_id, stat_key, CAST(stat_value AS SIGNED) AS v FROM records_user_stat WHERE user_id = ?{filter}");
        let mut q = sqlx::query(&sql).bind(&user_id);
        if let Some(a) = &app_id { q = q.bind(a); }
        let rows = q.fetch_all(pool()?).await.map_err(db_err)?;
        out.stats = rows.iter().map(|r| StatRow { app_id: r.get("app_id"), stat_key: r.get("stat_key"), value: r.get("v") }).collect();
    }
    Ok(out)
}

/// アプリを 開いていた 時間を 足す（30 秒ごと などに まとめて 送られてくる）。同じ 日・時・アプリの 行が あれば 足す（1 時間 3600 秒まで）
#[tauri::command]
pub async fn records_add_usage(user_id: String, rows: Vec<UsageRow>) -> Result<(), String> {
    let mut tx = pool()?.begin().await.map_err(db_err)?;
    for r in rows.iter().filter(|r| r.sec > 0) {
        check_date(&r.date)?;
        if !(0..24).contains(&r.hour) { return Err(format!("時が 正しくありません：{}", r.hour)); }
        sqlx::query(
            "INSERT INTO records_usage_time (user_id, app_id, use_date, use_hour, seconds) VALUES (?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE seconds = LEAST(seconds + VALUES(seconds), 3600)",
        )
        .bind(&user_id)
        .bind(&r.app_id)
        .bind(&r.date)
        .bind(r.hour)
        .bind(r.sec)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(())
}

/// 学習時間の 内訳を 足す（date の 行に sec 秒）
#[tauri::command]
pub async fn records_add_study(user_id: String, app_id: String, time_key: String, date: String, sec: i64) -> Result<(), String> {
    check_date(&date)?;
    if sec <= 0 { return Ok(()); }
    sqlx::query(
        "INSERT INTO records_study_time (user_id, app_id, time_key, study_date, seconds) VALUES (?, ?, ?, ?, ?) \
         ON DUPLICATE KEY UPDATE seconds = seconds + VALUES(seconds)",
    )
    .bind(&user_id)
    .bind(&app_id)
    .bind(&time_key)
    .bind(&date)
    .bind(sec)
    .execute(pool()?)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// 大事な 数を value に する
#[tauri::command]
pub async fn records_set_stat(user_id: String, app_id: String, stat_key: String, value: i64) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO records_user_stat (user_id, app_id, stat_key, stat_value) VALUES (?, ?, ?, ?) \
         ON DUPLICATE KEY UPDATE stat_value = VALUES(stat_value)",
    )
    .bind(&user_id)
    .bind(&app_id)
    .bind(&stat_key)
    .bind(value.max(0))
    .execute(pool()?)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// ホームの 掲示板の ランキング：自分・DB の フレンド・ids の 人の、今日・今週・先週・これまでの 時間と 連続ログイン日数
///   apps … 数える アプリ（プログラム学習〜タイマー。ホームなどは 数えない）
///   today・monday・last_monday … 今日・今週の 月曜日・先週の 月曜日（PC の 日付）
#[tauri::command]
pub async fn records_ranking(
    user_id: String,
    ids: Vec<String>,
    apps: Vec<String>,
    today: String,
    monday: String,
    last_monday: String,
) -> Result<Vec<Rank>, String> {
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
    for a in &apps { q = q.bind(a); }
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
