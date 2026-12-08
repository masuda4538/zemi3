// ═══════════════════════════════════════════════════════════════
//  アカウント（ログイン・新規登録・プロフィール・ログインした日）を データベース（MariaDB）で あつかう
//  ★ このファイルは本体の共通部分です（各アプリの rust/main.rs ではない）
//
//  使うテーブル（docs/sql/01_create_tables.sql。システム全体で 使う テーブルなので 名前の 頭に core_ が つく）
//    core_user          … ユーザ（ニックネーム・姓・名・カタカナ・メール・パスワード・生年月日・性別・アイコンの場所 など）
//    core_gender        … 性別の一覧　　core_language … 言語・試験の一覧　　core_user_language … ユーザがえらんだ 言語・試験
//    core_login_history … ログインした日（1 日 1 行）
//
//  画面（JS）からは src/system/log_in/session.js・core/storage/account.js・core/storage/logins.js が
//    invoke("account_login", { … }) のように呼ぶ（lib.rs で「account_」で はじまる名前を ここへ 渡している）
//
//  きまり
//    ・user_id は 半角の 英字・数字・「_」で 3〜16 文字（例：taro・nkc_2025）。新規登録のときに 自分で 決める
//      登録画面を 開くと、メールアドレスを もとに まだ 使われていない ID を 入れておく（account_suggest_id）
//      ほかの人と 同じ ID は 使えない（大文字と 小文字は 同じと みなす：Taro と taro は 同じ）。登録したあとは 変えられない
//    ・ログインは メールアドレスと パスワード。2 段階で 行う
//        ① account_check_login … あっているか だけ 確かめて、アイコン・ニックネーム・ID を 返す（ログインの 記録は しない）
//        ② 画面で「この アカウントで 合っていますか？」→「はい」を 押したら account_login で ログインする
//    ・パスワードは 入力した文字を そのまま入れて、そのまま くらべる（★ あとで ハッシュにするなら check_password と 入れるところを 直す）
//    ・アイコンの画像は DB に入れない：AppData の images/avatar/<user_id>.png に 保存して、user.avatar_url に 場所だけ入れる
//      画面には 画像を data URL（data:image/png;base64,…）にして わたす
//    ・DB に つながっていないときは、画面に出せる文（「データベースに つながっていません…」）の エラーになる
//    ・日時は 文字にして返す（例：2026-12-04 10:00）
// ═══════════════════════════════════════════════════════════════
use crate::db::pool;
use serde::{Deserialize, Serialize};
use sqlx::mysql::MySqlRow;
use sqlx::{MySql, Row, Transaction};
use std::path::PathBuf;
use tauri::Manager;

// ───────── 画面に返す形（JS では userId・name … の名前になる） ─────────

/// ログインしている人（画面の user）
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    user_id: String,
    name: String,              // ニックネーム（core_user.user_name）
    last_name: String,         // 姓（漢字。外国の人は 本名）
    first_name: String,        // 名
    last_name_kana: String,    // 姓（カタカナ）
    first_name_kana: String,   // 名（カタカナ）
    mail: String,
    gender_id: i64,
    gender_name: String,
    birth_date: String,        // 2005-04-12
    languages: Vec<Language>,
    avatar: String,            // アイコンの画像（data URL）。なければ ""
    color: String,             // キャラクターの色（user_color。なければ ""）
    created_at: String,
    updated_at: String,
    last_login_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gender {
    gender_id: i64,
    gender_name: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Language {
    language_id: String,
    language_name: String,
    language_kind: i64,   // 0 プログラム言語 ／ 1 試験
}

/// ログインの 前の 確認に 出す 人（account_check_login が 返す）
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginPreview {
    user_id: String,
    name: String,     // ニックネーム
    avatar: String,   // アイコンの画像（data URL）。なければ ""
    color: String,    // キャラクターの色（なければ ""）
}

/// 新規登録・プロフィールの変更で 画面から 送られてくる形
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileInput {
    name: String,
    last_name: String,
    first_name: String,
    last_name_kana: String,
    first_name_kana: String,
    mail: String,
    gender_id: i64,
    birth_date: String,
    #[serde(default)]
    language_ids: Vec<String>,
    #[serde(default)]
    password: String,   // 新規登録のときだけ
    #[serde(default)]
    user_id: String,    // 新規登録のときだけ（自分で 決めた ユーザ ID。空なら メールアドレスから 作る）
}

// ───────── 共通の 小さな関数 ─────────

/// DB の エラーを、画面に出せる文にする
fn db_err(e: sqlx::Error) -> String {
    let text = e.to_string();
    if text.contains("uq_user_email") { return "そのメールアドレスは もう登録されています。".into(); }
    if text.contains("ck_user_last_name_kana") { return "姓（カタカナ）は カタカナで入力してください。".into(); }
    if text.contains("ck_user_first_name_kana") { return "名（カタカナ）は カタカナで入力してください。".into(); }
    if text.contains("fk_user_gender") { return "性別が正しくありません。".into(); }
    if text.contains("ck_user_id") { return "ユーザ ID は 半角の 英字・数字・「_」で 3〜16 文字にしてください。".into(); }
    if text.contains("doesn't exist") { return format!("データベースに テーブルが ありません（docs/sql/01_create_tables.sql と 02_sample_data.sql を 流してください）：{text}"); }
    format!("データベースの エラー：{text}")
}

/// でたらめな 数（ID を作るのに使う。今の時刻と、Rust が 毎回 ちがう値で 用意する ハッシュの たね を まぜる）
fn random_u64() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNT: AtomicU64 = AtomicU64::new(0);
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    h.write_u64(COUNT.fetch_add(1, Ordering::Relaxed));
    h.finish()
}

/// 英数字 8 けたの ID を作る（言語・試験の ID に 使う。数字と 英字が かならず 両方 入る。見まちがえやすい 0 O 1 I L は 使わない）
///   すでに 使われている ID と 同じに なったときは、入れるところで 作りなおす
fn new_id() -> String {
    const CHARS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    loop {
        let id: String = (0..8).map(|_| CHARS[(random_u64() % CHARS.len() as u64) as usize] as char).collect();
        if id.chars().any(|c| c.is_ascii_digit()) && id.chars().any(|c| c.is_ascii_alphabetic()) {
            return id;
        }
    }
}

// ───────── ユーザ ID ─────────

const USER_ID_MIN: usize = 3;
const USER_ID_MAX: usize = 16;

/// ユーザ ID の 形が 正しいか（半角の 英字・数字・「_」で 3〜16 文字）。だめなら 理由の文
fn check_user_id_format(id: &str) -> Result<(), String> {
    if id.is_empty() { return Err("ユーザ ID を入力してください。".into()); }
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("ユーザ ID は 半角の 英字・数字・「_」だけで 入力してください。".into());
    }
    let n = id.chars().count();
    if !(USER_ID_MIN..=USER_ID_MAX).contains(&n) { return Err(format!("ユーザ ID は {USER_ID_MIN}〜{USER_ID_MAX} 文字にしてください。")); }
    Ok(())
}

/// その ユーザ ID が もう 使われているか（退会した人の ID も 使えない。大文字と 小文字は 同じと みなす）
async fn user_id_taken(id: &str) -> Result<bool, String> {
    Ok(sqlx::query("SELECT 1 FROM core_user WHERE user_id = ?").bind(id).fetch_optional(pool()?).await.map_err(db_err)?.is_some())
}

/// まだ 使われていない ユーザ ID を 作る。base … もとに する 文字（メールアドレスの @ の 前 など）
///   使えない 文字は 消して 小文字に する → 使われていれば 後ろに 2・3・… を つける（taro → taro2 → taro3 …）
async fn free_user_id(base: &str) -> Result<String, String> {
    let mut b: String = base.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').map(|c| c.to_ascii_lowercase()).take(12).collect();
    if b.chars().count() < USER_ID_MIN { b = format!("user{b}"); }
    if !user_id_taken(&b).await? { return Ok(b); }
    for n in 2..1000 {
        let id = format!("{b}{n}");
        if !user_id_taken(&id).await? { return Ok(id); }
    }
    loop {   // ここまで 使われていることは まず ないが、念のため でたらめな 数字を つける
        let id = format!("user{}", random_u64() % 100_000_000);
        if !user_id_taken(&id).await? { return Ok(id); }
    }
}

/// パスワードが あっているか（★ 今は そのまま くらべる）
fn check_password(input: &str, saved: &str) -> bool {
    input == saved
}

/// カタカナ（と「ー」「・」空白）だけか
fn is_kana(s: &str) -> bool {
    !s.trim().is_empty() && s.chars().all(|c| ('ァ'..='ヶ').contains(&c) || matches!(c, 'ー' | '・' | ' ' | '　'))
}

/// 入力の チェック（画面でも チェックしているが、ここでも 確かめる）
fn check_input(p: &ProfileInput) -> Result<(), String> {
    if p.name.trim().is_empty() { return Err("ニックネームを入力してください。".into()); }
    if p.last_name.trim().is_empty() || p.first_name.trim().is_empty() { return Err("姓と名を入力してください。".into()); }
    if !is_kana(&p.last_name_kana) || !is_kana(&p.first_name_kana) { return Err("姓・名（カタカナ）は カタカナで入力してください。".into()); }
    if !p.mail.contains('@') { return Err("メールアドレスの形が正しくありません。".into()); }
    if chrono::NaiveDate::parse_from_str(&p.birth_date, "%Y-%m-%d").is_err() { return Err("生年月日が正しくありません。".into()); }
    Ok(())
}

// ───────── アイコンの画像（AppData の images/avatar に 保存） ─────────

/// AppData の フォルダー（Windows：C:\Users\<名前>\AppData\Roaming\<アプリの識別子>）
fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| format!("保存する フォルダーが 見つかりません：{e}"))
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// base64 の 文字 → バイト
fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut buf, mut bits) = (0u32, 0u32);
    for c in s.bytes().filter(|c| !c.is_ascii_whitespace() && *c != b'=') {
        let v = B64.iter().position(|&x| x == c)? as u32;
        buf = (buf << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Some(out)
}

/// バイト → base64 の 文字
fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let n = chunk.iter().enumerate().fold(0u32, |n, (i, &b)| n | (b as u32) << (16 - 8 * i));
        for i in 0..4 {
            if i <= chunk.len() { out.push(B64[(n >> (18 - 6 * i) & 63) as usize] as char); } else { out.push('='); }
        }
    }
    out
}

/// avatar_url（images/avatar/xxx.png）の 画像を読んで data URL にする（なければ ""）
fn read_avatar(app: &tauri::AppHandle, avatar_url: &str) -> String {
    if avatar_url.is_empty() { return String::new(); }
    let Ok(dir) = data_dir(app) else { return String::new() };
    match std::fs::read(dir.join(avatar_url)) {
        Ok(bytes) => format!("data:image/png;base64,{}", b64_encode(&bytes)),
        Err(_) => String::new(),   // ファイルが ない（ほかの PC で 変えた など）→ 名前の 1 文字を出す
    }
}

// ───────── user を 読む ─────────

const USER_COLUMNS: &str = "u.user_id, u.user_name, u.last_name, u.first_name, u.last_name_kana, u.first_name_kana, u.email, \
     CAST(u.gender AS SIGNED) AS gender_id, g.gender_name, DATE_FORMAT(u.birthday, '%Y-%m-%d') AS birth_date, \
     COALESCE(u.avatar_url, '') AS avatar_url, COALESCE(u.user_color, '') AS user_color, u.password, \
     DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i') AS created_at, DATE_FORMAT(u.updated_at, '%Y-%m-%d %H:%i') AS updated_at, \
     COALESCE(DATE_FORMAT(u.last_login_at, '%Y-%m-%d %H:%i'), '') AS last_login_at";

/// その人が えらんだ 言語・試験
async fn languages_of(user_id: &str) -> Result<Vec<Language>, String> {
    let rows = sqlx::query(
        "SELECT l.language_id, l.language_name, CAST(l.language_kind AS SIGNED) AS language_kind \
         FROM core_user_language ul JOIN core_language l ON l.language_id = ul.language_id \
         WHERE ul.user_id = ? ORDER BY l.language_kind, l.language_name",
    )
    .bind(user_id)
    .fetch_all(pool()?)
    .await
    .map_err(db_err)?;
    Ok(rows.iter().map(language_of).collect())
}

fn language_of(r: &MySqlRow) -> Language {
    Language {
        language_id: r.get("language_id"),
        language_name: r.get("language_name"),
        language_kind: r.get("language_kind"),
    }
}

/// 1 行 → User（言語・試験・アイコンの画像も つける）
async fn to_user(app: &tauri::AppHandle, r: &MySqlRow) -> Result<User, String> {
    let user_id: String = r.get("user_id");
    let avatar_url: String = r.get("avatar_url");
    Ok(User {
        languages: languages_of(&user_id).await?,
        avatar: read_avatar(app, &avatar_url),
        name: r.get("user_name"),
        last_name: r.get("last_name"),
        first_name: r.get("first_name"),
        last_name_kana: r.get("last_name_kana"),
        first_name_kana: r.get("first_name_kana"),
        mail: r.get("email"),
        gender_id: r.get("gender_id"),
        gender_name: r.get("gender_name"),
        birth_date: r.get("birth_date"),
        color: r.get("user_color"),
        created_at: r.get("created_at"),
        updated_at: r.get("updated_at"),
        last_login_at: r.get("last_login_at"),
        user_id,
    })
}

/// user_id で 1 人 さがす（退会した人は 見つからない）
async fn find_user(user_id: &str) -> Result<Option<MySqlRow>, String> {
    sqlx::query(&format!("SELECT {USER_COLUMNS} FROM core_user u JOIN core_gender g ON g.gender_id = u.gender WHERE u.user_id = ? AND u.is_deleted = 0"))
        .bind(user_id)
        .fetch_optional(pool()?)
        .await
        .map_err(db_err)
}

/// ログインしている人を 読みなおす（いなければ エラー）
async fn load_user(app: &tauri::AppHandle, user_id: &str) -> Result<User, String> {
    match find_user(user_id).await? {
        Some(r) => to_user(app, &r).await,
        None => Err("アカウントが 見つかりません。もう一度ログインしてください。".into()),
    }
}

/// えらんだ 言語・試験を 入れなおす（いったん ぜんぶ消して 入れる）
async fn save_languages(tx: &mut Transaction<'_, MySql>, user_id: &str, ids: &[String]) -> Result<(), String> {
    sqlx::query("DELETE FROM core_user_language WHERE user_id = ?").bind(user_id).execute(&mut **tx).await.map_err(db_err)?;
    for id in ids {
        sqlx::query("INSERT IGNORE INTO core_user_language (user_id, language_id) VALUES (?, ?)")
            .bind(user_id)
            .bind(id)
            .execute(&mut **tx)
            .await
            .map_err(db_err)?;
    }
    Ok(())
}

/// ログインした日を 1 行 入れる（同じ日は 入れない）
async fn add_login_day(user_id: &str, day: &str) -> Result<(), String> {
    sqlx::query("INSERT IGNORE INTO core_login_history (user_id, login_date) VALUES (?, ?)")
        .bind(user_id)
        .bind(day)
        .execute(pool()?)
        .await
        .map_err(db_err)?;
    Ok(())
}

// ───────── 画面から呼ぶ 関数（invoke("account_…")） ─────────

/// 性別の一覧
#[tauri::command]
pub async fn account_genders() -> Result<Vec<Gender>, String> {
    let rows = sqlx::query("SELECT CAST(gender_id AS SIGNED) AS gender_id, gender_name FROM core_gender ORDER BY gender_id")
        .fetch_all(pool()?)
        .await
        .map_err(db_err)?;
    Ok(rows.iter().map(|r| Gender { gender_id: r.get("gender_id"), gender_name: r.get("gender_name") }).collect())
}

/// 言語・試験の一覧（プログラム言語 → 試験 の順）
#[tauri::command]
pub async fn account_languages() -> Result<Vec<Language>, String> {
    let rows = sqlx::query("SELECT language_id, language_name, CAST(language_kind AS SIGNED) AS language_kind FROM core_language ORDER BY language_kind, language_name")
        .fetch_all(pool()?)
        .await
        .map_err(db_err)?;
    Ok(rows.iter().map(language_of).collect())
}

/// 言語・試験を 追加する（同じ名前が あれば それを返す）。名前に「試験」が入っていれば 試験に する
///   user_id … 追加した人（新規登録の とちゅうで まだ いないときは null）
#[tauri::command]
pub async fn account_add_language(name: String, user_id: Option<String>) -> Result<Language, String> {
    let name = name.trim().to_string();
    if name.is_empty() { return Err("言語・試験の名前を入力してください。".into()); }
    let find = || sqlx::query("SELECT language_id, language_name, CAST(language_kind AS SIGNED) AS language_kind FROM core_language WHERE language_name = ?").bind(name.clone());
    if let Some(r) = find().fetch_optional(pool()?).await.map_err(db_err)? {
        return Ok(language_of(&r));
    }
    let kind: i64 = if name.contains("試験") { 1 } else { 0 };
    let creator = match user_id { Some(id) if find_user(&id).await?.is_some() => Some(id), _ => None };
    sqlx::query("INSERT INTO core_language (language_id, language_name, language_kind, created_by) VALUES (?, ?, ?, ?)")
        .bind(new_id())
        .bind(&name)
        .bind(kind)
        .bind(creator)
        .execute(pool()?)
        .await
        .map_err(db_err)?;
    let r = find().fetch_one(pool()?).await.map_err(db_err)?;
    Ok(language_of(&r))
}

/// メールアドレスと パスワードで 1 人 さがす（あっていなければ エラー）。ログインの 記録は しない
async fn find_by_login(mail: &str, password: &str) -> Result<MySqlRow, String> {
    let mail = mail.trim();
    if mail.is_empty() { return Err("メールアドレスを入力してください。".into()); }
    if password.is_empty() { return Err("パスワードを入力してください。".into()); }
    let row = sqlx::query(&format!(
        "SELECT {USER_COLUMNS} FROM core_user u JOIN core_gender g ON g.gender_id = u.gender WHERE u.email = ? AND u.is_deleted = 0"
    ))
    .bind(mail)
    .fetch_optional(pool()?)
    .await
    .map_err(db_err)?;
    let Some(row) = row else { return Err("メールアドレスか パスワードが ちがいます。".into()) };
    let saved: String = row.get("password");
    if !check_password(password, &saved) { return Err("メールアドレスか パスワードが ちがいます。".into()); }
    Ok(row)
}

/// ログインの 前の 確認：メールアドレスと パスワードが あっていたら、その人の アイコン・ニックネーム・ID を返す
///   画面は「この アカウントで 合っていますか？」と 聞いて、「はい」なら account_login を 呼ぶ（ここでは ログインの 記録を しない）
#[tauri::command]
pub async fn account_check_login(app: tauri::AppHandle, mail: String, password: String) -> Result<LoginPreview, String> {
    let row = find_by_login(&mail, &password).await?;
    let avatar_url: String = row.get("avatar_url");
    Ok(LoginPreview {
        user_id: row.get("user_id"),
        name: row.get("user_name"),
        avatar: read_avatar(&app, &avatar_url),
        color: row.get("user_color"),
    })
}

/// ログイン：メールアドレスと パスワード（もう一度 確かめる）。day は 今日（"2026-12-04"。PC の 日付）
///   最後に ログインした 日時と、ログインした 日を 記録する
#[tauri::command]
pub async fn account_login(app: tauri::AppHandle, mail: String, password: String, day: String) -> Result<User, String> {
    let row = find_by_login(&mail, &password).await?;
    let user_id: String = row.get("user_id");
    sqlx::query("UPDATE core_user SET last_login_at = NOW(), last_active_at = NOW() WHERE user_id = ?")
        .bind(&user_id)
        .execute(pool()?)
        .await
        .map_err(db_err)?;
    add_login_day(&user_id, &day).await?;
    load_user(&app, &user_id).await
}

/// 新規登録の 画面を 開いたとき・メールアドレスを 入れたとき：まだ 使われていない ユーザ ID を 1 つ 返す
///   base … もとに する 文字（メールアドレスの @ の 前。空なら user）
#[tauri::command]
pub async fn account_suggest_id(base: String) -> Result<String, String> {
    let base = base.split('@').next().unwrap_or("").to_string();
    free_user_id(if base.is_empty() { "user" } else { &base }).await
}

/// 新規登録で 入力した ユーザ ID が 使えるか（使えれば ok、だめなら 理由の文の エラー）
#[tauri::command]
pub async fn account_check_id(user_id: String) -> Result<(), String> {
    let id = user_id.trim();
    check_user_id_format(id)?;
    if user_id_taken(id).await? { return Err("その ユーザ ID は もう 使われています。ほかの ID に してください。".into()); }
    Ok(())
}

/// 新規登録：自分で 決めた ユーザ ID で 入れる → その人で ログインした状態の User を返す
///   ユーザ ID が 空なら メールアドレスから 作る。もう 使われていたら エラー（ほかの人が 先に 登録した ときなど）
#[tauri::command]
pub async fn account_register(app: tauri::AppHandle, input: ProfileInput, day: String) -> Result<User, String> {
    check_input(&input)?;
    if input.password.chars().count() < 8 { return Err("パスワードは 8 文字以上にしてください。".into()); }
    let user_id = match input.user_id.trim() {
        "" => free_user_id(input.mail.trim().split('@').next().unwrap_or("")).await?,
        id => id.to_string(),
    };
    check_user_id_format(&user_id)?;
    if user_id_taken(&user_id).await? { return Err("その ユーザ ID は もう 使われています。ほかの ID に してください。".into()); }
    let mut tx = pool()?.begin().await.map_err(db_err)?;
    sqlx::query(
        "INSERT INTO core_user (user_id, user_name, last_name, first_name, last_name_kana, first_name_kana, email, password, birthday, gender, \
         last_login_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())",
    )
    .bind(&user_id)
    .bind(input.name.trim())
    .bind(input.last_name.trim())
    .bind(input.first_name.trim())
    .bind(input.last_name_kana.trim())
    .bind(input.first_name_kana.trim())
    .bind(input.mail.trim())
    .bind(&input.password)
    .bind(&input.birth_date)
    .bind(input.gender_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        // 確かめた あとに、ほかの人が 同じ ID で 先に 登録した とき（PRIMARY の かぶり）
        if e.to_string().contains("for key 'PRIMARY'") { "その ユーザ ID は もう 使われています。ほかの ID に してください。".to_string() } else { db_err(e) }
    })?;
    save_languages(&mut tx, &user_id, &input.language_ids).await?;
    tx.commit().await.map_err(db_err)?;
    add_login_day(&user_id, &day).await?;
    load_user(&app, &user_id).await
}

/// ログインしている人の 最新の情報（起動したとき・アカウント画面）
#[tauri::command]
pub async fn account_get_me(app: tauri::AppHandle, user_id: String) -> Result<User, String> {
    load_user(&app, &user_id).await
}

/// プロフィール（名前・メール・生年月日・性別）と 言語・試験を 変える
#[tauri::command]
pub async fn account_update_me(app: tauri::AppHandle, user_id: String, input: ProfileInput) -> Result<User, String> {
    check_input(&input)?;
    if find_user(&user_id).await?.is_none() { return Err("アカウントが 見つかりません。もう一度ログインしてください。".into()); }
    let mut tx = pool()?.begin().await.map_err(db_err)?;
    sqlx::query(
        "UPDATE core_user SET user_name = ?, last_name = ?, first_name = ?, last_name_kana = ?, first_name_kana = ?, email = ?, birthday = ?, gender = ? \
         WHERE user_id = ?",
    )
    .bind(input.name.trim())
    .bind(input.last_name.trim())
    .bind(input.first_name.trim())
    .bind(input.last_name_kana.trim())
    .bind(input.first_name_kana.trim())
    .bind(input.mail.trim())
    .bind(&input.birth_date)
    .bind(input.gender_id)
    .bind(&user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    save_languages(&mut tx, &user_id, &input.language_ids).await?;
    tx.commit().await.map_err(db_err)?;
    load_user(&app, &user_id).await
}

/// パスワードを 変える（今の パスワードが あっているときだけ）
#[tauri::command]
pub async fn account_change_password(user_id: String, current: String, next: String) -> Result<(), String> {
    let Some(row) = find_user(&user_id).await? else { return Err("アカウントが 見つかりません。もう一度ログインしてください。".into()) };
    let saved: String = row.get("password");
    if !check_password(&current, &saved) { return Err("今のパスワードが ちがいます。".into()); }
    if next.chars().count() < 8 { return Err("新しいパスワードは 8 文字以上にしてください。".into()); }
    sqlx::query("UPDATE core_user SET password = ? WHERE user_id = ?")
        .bind(&next)
        .bind(&user_id)
        .execute(pool()?)
        .await
        .map_err(db_err)?;
    Ok(())
}

/// アイコンの画像を 変える。data_url … 画像の data URL（"" なら 画像を 外す）
///   画像は AppData の images/avatar/<user_id>.png に 保存して、DB の avatar_url には 場所だけ 入れる
#[tauri::command]
pub async fn account_update_avatar(app: tauri::AppHandle, user_id: String, data_url: String) -> Result<User, String> {
    if find_user(&user_id).await?.is_none() { return Err("アカウントが 見つかりません。もう一度ログインしてください。".into()); }
    let rel = format!("images/avatar/{user_id}.png");
    let file = data_dir(&app)?.join(&rel);
    if data_url.is_empty() {
        let _ = std::fs::remove_file(&file);   // なくても よい
        sqlx::query("UPDATE core_user SET avatar_url = NULL WHERE user_id = ?").bind(&user_id).execute(pool()?).await.map_err(db_err)?;
    } else {
        let body = data_url.split_once(";base64,").map(|(_, b)| b).ok_or("画像の形が 正しくありません。")?;
        let bytes = b64_decode(body).ok_or("画像を 読めませんでした。")?;
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("images フォルダーを 作れませんでした：{e}"))?;
        }
        std::fs::write(&file, bytes).map_err(|e| format!("画像を 保存できませんでした：{e}"))?;
        sqlx::query("UPDATE core_user SET avatar_url = ? WHERE user_id = ?").bind(&rel).bind(&user_id).execute(pool()?).await.map_err(db_err)?;
    }
    load_user(&app, &user_id).await
}

/// 「今 使っている」と 記録する（core_user.last_active_at。オンラインの 表示に使う）
#[tauri::command]
pub async fn account_touch(user_id: String) -> Result<(), String> {
    sqlx::query("UPDATE core_user SET last_active_at = NOW() WHERE user_id = ?")
        .bind(&user_id)
        .execute(pool()?)
        .await
        .map_err(db_err)?;
    Ok(())
}

/// ログインした日を 記録して、その人の ログインした日 ぜんぶを返す（古い順。["2026-12-01", …]）
///   day … 今日（PC の 日付）。"" なら 記録せずに 読むだけ
#[tauri::command]
pub async fn account_login_days(user_id: String, day: String) -> Result<Vec<String>, String> {
    if !day.is_empty() { add_login_day(&user_id, &day).await?; }
    let rows = sqlx::query("SELECT DATE_FORMAT(login_date, '%Y-%m-%d') AS d FROM core_login_history WHERE user_id = ? ORDER BY login_date")
        .bind(&user_id)
        .fetch_all(pool()?)
        .await
        .map_err(db_err)?;
    Ok(rows.iter().map(|r| r.get("d")).collect())
}

/// lib.rs から使う：「account_」で はじまる 関数を ここへ わたす
pub fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    tauri::generate_handler![
        account_genders,
        account_languages,
        account_add_language,
        account_check_login,
        account_login,
        account_suggest_id,
        account_check_id,
        account_register,
        account_get_me,
        account_update_me,
        account_change_password,
        account_update_avatar,
        account_touch,
        account_login_days,
    ]
}
