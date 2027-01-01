// ═══════════════════════════════════════════════════════════════
//  データベース（MariaDB）への接続 ★ このファイルは本体の共通部分（ふだんは触らなくて大丈夫です）
//
//  ・アプリを起動したときに、裏で 1 回だけ MariaDB につなぎます（lib.rs の setup から connect_in_background）
//    つなぎ先は src-tauri/.env の DATABASE_URL（例：mysql://zemi3:nkc123@localhost:3306/zemi3）
//    ※ .env は PC ごとのファイル（パスワードが入るので git に入れない）。見本は .env.example
//  ・DB が無い・動いていない・.env が無いときは、つながずに そのまま起動します（アプリは ふつうに使える）
//    つながったか どうかは、npm run tauri dev の画面に [DB] … と出ます（つながらない ときは くわしい 理由と 直し方も）
//  ・つながらなかったときは、画面から「もう一度つなぐ」ことが できます（db_reconnect。.env も 読みなおす）
//    また、つながらない あいだは 30 秒ごとに 裏で つなぎなおします（reconnect_quiet。src/sync.rs から）
//  ・つながっていない あいだも、データは PC の 中の SQLite（src/local.rs）に 保存して、つながったら 送ります（src/sync.rs）
//  ・接続は「コネクションプール」（接続を いくつか用意して 使い回す仕組み）を 1 つだけ作り、全部のアプリで使い回す
//
//  各アプリの rust/main.rs からの使い方（くわしくは 各アプリの メモ/DBのデータ取得方法.md）
//    let pool = crate::db::pool()?;                      // 接続を借りる（つながっていなければ Err：文が入っている）
//    sqlx::query("…").bind(…).execute(pool).await …     // SQL を実行する
//  画面（JS）からは、どのアプリからでも  await app.invoke("db_status")  で つながっているかが分かります
//    → { connected: true/false, message: "…", detail: { … くわしい 情報 … } }
//       （db_status・db_reconnect は 本体の名前。各アプリで同じ名前の関数は作らない）
//    もう一度 つなぐ：await invoke("db_reconnect")（ログインの画面の「もう一度つなぐ」で 使っている。返す形は db_status と同じ）
// ═══════════════════════════════════════════════════════════════
use serde::Serialize;
use sqlx::mysql::{MySqlConnectOptions, MySqlConnection, MySqlPool, MySqlPoolOptions};
use sqlx::Connection;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::RwLock;
use std::time::Duration;

/// 今の つながり具合
enum State {
    Connecting,                       // つないでいる とちゅう（起動してすぐ・もう一度つなぐ とき）
    Connected(&'static MySqlPool),    // つながった（全部のアプリで 使い回す）
    Failed(String),                   // つながらなかった（理由）
}

static DB: RwLock<State> = RwLock::new(State::Connecting);
/// つないだときの くわしい 情報（画面の「くわしく見る」と ターミナルに出す）
static DETAIL: RwLock<Option<Detail>> = RwLock::new(None);

/// 接続を借りる。つながっていないときは Err（画面に出せる文）
pub fn pool() -> Result<&'static MySqlPool, String> {
    match &*DB.read().unwrap() {
        State::Connected(pool) => Ok(*pool),
        State::Failed(why) => Err(format!("データベースに つながっていません（{why}）")),
        State::Connecting => Err("データベースに つないでいるところです。少し待ってから もう一度ためしてください".into()),
    }
}

/// つながっているか
pub fn is_connected() -> bool {
    matches!(&*DB.read().unwrap(), State::Connected(_))
}

/// 起動したときに呼ぶ（lib.rs）：裏で つなぐので、アプリの起動は待たせない
pub fn connect_in_background() {
    tauri::async_runtime::spawn(async {
        connect_and_save().await;
    });
}

/// つないで、結果を 覚えて、ターミナルに 出す
async fn connect_and_save() {
    *DB.write().unwrap() = State::Connecting;
    let (result, detail) = connect().await;
    print_detail(&detail, result.as_ref().err());
    *DETAIL.write().unwrap() = Some(detail);
    let ok = result.is_ok();
    *DB.write().unwrap() = match result {
        // つながった 接続は アプリを 終わるまで 使うので、ずっと 置いておく（Box::leak）
        Ok(pool) => State::Connected(Box::leak(Box::new(pool))),
        Err(why) => State::Failed(why),
    };
    if ok { crate::sync::on_connected(); }   // オフラインの あいだに PC に ためた 分を 送る（src/sync.rs）
}

/// 裏で もう一度 つなぐ（つながっていない とき、30 秒ごとに src/sync.rs が 呼ぶ）。つながったら true
///   つながらない ときは ターミナルに 何も 出さない（30 秒ごとに 同じ 文が 出ないように）
pub async fn reconnect_quiet() -> bool {
    match &*DB.read().unwrap() {
        State::Connected(_) => return true,
        State::Connecting => return false,   // 今 つないでいる とちゅう
        State::Failed(_) => {}
    }
    let (result, detail) = connect().await;
    let ok = result.is_ok();
    if ok { print_detail(&detail, None); }
    *DETAIL.write().unwrap() = Some(detail);
    *DB.write().unwrap() = match result {
        Ok(pool) => State::Connected(Box::leak(Box::new(pool))),
        Err(why) => State::Failed(why),
    };
    ok
}

// ───────── くわしい 情報 ─────────

/// 画面の「くわしく見る」に出す 情報（パスワードは 出さない）
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    /// 動いている 場所（Windows ／ WSL（Ubuntu） ／ Linux ／ macOS）
    place: String,
    /// アプリの 今の フォルダー（.env は ここから 上へ さがす）
    work_dir: String,
    /// 読んだ .env の 場所（見つからなければ ""）
    env_file: String,
    /// .env を さがした 場所
    searched: Vec<String>,
    /// つなぎ先（ユーザー名@ホスト:ポート/DB の名前。パスワードは ****）
    target: String,
    /// MariaDB（sqlx）から 返ってきた そのままの エラー文
    raw_error: String,
    /// つながったあとに 見つかった 気になること（テーブルが ない など）
    warnings: Vec<String>,
    /// 直し方の ヒント
    hints: Vec<String>,
    /// 確かめた 日時
    checked_at: String,
}

/// 動いている 場所
fn place() -> String {
    if cfg!(target_os = "windows") { return "Windows".into(); }
    if cfg!(target_os = "macos") { return "macOS".into(); }
    let wsl = std::fs::read_to_string("/proc/version").map(|v| v.to_lowercase().contains("microsoft")).unwrap_or(false);
    if wsl { "WSL（Ubuntu）".into() } else { "Linux".into() }
}
fn is_wsl() -> bool { place().starts_with("WSL") }

/// .env を さがす：今の フォルダーから 上へ → なければ exe と 同じ フォルダー（それぞれ src-tauri\.env も 見る）。見つかったら その場所
fn find_env(d: &mut Detail) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        d.work_dir = cwd.display().to_string();
        dirs.extend(cwd.ancestors().map(Path::to_path_buf));
    }
    if let Some(dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
        dirs.push(dir);
    }
    for dir in dirs {
        let file = dir.join(".env");
        d.searched.push(file.display().to_string());
        if file.is_file() { return Some(file); }
        // zemi3 フォルダーに 置いた exe（学習支援アプリ.exe）から 起動したとき：その 下の src-tauri\.env
        let inner = dir.join("src-tauri").join(".env");
        if inner.is_file() { return Some(inner); }
        // メモ帳で 保存すると「.env.txt」に なってしまうことがある
        let txt = dir.join(".env.txt");
        if txt.is_file() {
            d.hints.push(format!("「{}」が あります。名前を「.env」に してください（メモ帳で 保存すると .txt が つくことがあります）。", txt.display()));
        }
    }
    None
}

/// つなぎ先を パスワードなしで 書く（例：root@localhost:3306/zemi3）
fn target_text(o: &MySqlConnectOptions) -> String {
    format!("{}@{}:{}/{}", o.get_username(), o.get_host(), o.get_port(), o.get_database().unwrap_or("（DB の名前が ありません）"))
}

/// .env を読んで、MariaDB に つなぐ。（結果, くわしい 情報）
async fn connect() -> (Result<MySqlPool, String>, Detail) {
    let mut d = Detail { place: place(), checked_at: chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(), ..Default::default() };

    // ① .env を さがして 読む（もう一度 つなぐ ときも 読みなおすので、前の 値を 上書きする）
    match find_env(&mut d) {
        Some(file) => {
            d.env_file = file.display().to_string();
            if let Err(e) = dotenvy::from_path_override(&file) {
                d.raw_error = e.to_string();
                d.hints.push(".env の 書き方を 確かめてください（1 行に「名前=値」。DATABASE_URL=mysql://ユーザー名:パスワード@localhost:3306/zemi3）。".into());
                return (Err(".env を 読めませんでした".into()), d);
            }
        }
        None => {
            d.hints.push("src-tauri フォルダーに .env が ありません。zemi3 フォルダーの PowerShell で Copy-Item src-tauri\\.env.example src-tauri\\.env を 実行して、中の DATABASE_URL を 書きかえてください。".into());
            if std::env::var("DATABASE_URL").is_err() {
                return (Err("DATABASE_URL がありません（src-tauri/.env を作ってください。見本は .env.example）".into()), d);
            }
        }
    }

    // ② DATABASE_URL を 読む
    let Ok(url) = std::env::var("DATABASE_URL") else {
        d.hints.push(".env の中に「DATABASE_URL=…」の 行が ありません（# で はじまる行は 読まれません）。".into());
        return (Err("DATABASE_URL がありません（.env の中に DATABASE_URL= の行を 書いてください）".into()), d);
    };
    let opts = match MySqlConnectOptions::from_str(url.trim()) {
        Ok(o) => o,
        Err(e) => {
            d.raw_error = e.to_string();
            d.hints.push("DATABASE_URL の 形が 正しくありません。mysql://ユーザー名:パスワード@localhost:3306/zemi3 の 形に してください。".into());
            d.hints.push("パスワードに @ : / # ? % などの 記号が 入っていると 読めません。記号の ない パスワードに するか、%40（@）のように 書きかえてください。".into());
            return (Err("DATABASE_URL の 形が 正しくありません".into()), d);
        }
    };
    d.target = target_text(&opts);
    if opts.get_database().is_none() {
        d.hints.push("DATABASE_URL の 最後に DB の 名前（/zemi3）を 書いてください。".into());
    }

    // ③ まず 1 本だけ つないでみる（つながらない 本当の 理由が わかる）。5 秒 待っても 返事が なければ あきらめる
    let first = tokio::time::timeout(Duration::from_secs(5), MySqlConnection::connect_with(&opts)).await;
    let mut conn = match first {
        Err(_) => {
            d.raw_error = "5 秒 待っても 返事が ありませんでした（timeout）".into();
            d.hints.push(format!("{} に 届いていません。ホスト名・IP アドレスと、ファイアウォールを 確かめてください。", opts.get_host()));
            add_wsl_hint(&mut d, &opts);
            return (Err(format!("MariaDB から 返事が ありません（{}）", d.target)), d);
        }
        Ok(Err(e)) => {
            d.raw_error = e.to_string();
            let why = explain(&e.to_string(), &opts, &mut d);
            return (Err(why), d);
        }
        Ok(Ok(c)) => c,
    };

    // ④ つながった：テーブルが そろっているか 見る（ない ときは ヒントだけ。つながった ことに する）
    //   システム全体で 使う テーブルは 名前の 頭に core_ が つく（01_create_tables.sql）
    const NEED: [&str; 5] = ["core_gender", "core_user", "core_language", "core_user_language", "core_login_history"];
    let have: Vec<String> = sqlx::query_scalar("SELECT CAST(table_name AS CHAR) FROM information_schema.tables WHERE table_schema = DATABASE()")
        .fetch_all(&mut conn)
        .await
        .unwrap_or_default();
    let missing: Vec<&str> = NEED.iter().copied().filter(|t| !have.iter().any(|h| h.eq_ignore_ascii_case(t))).collect();
    if !missing.is_empty() {
        d.warnings.push(format!("テーブルが ありません：{}", missing.join("・")));
        d.hints.push("docs\\sql\\01_create_tables.sql と 02_sample_data.sql を 流してください（HeidiSQL の「ファイル」→「SQL ファイルを実行」でも できます）。".into());
    }
    let _ = conn.close().await;

    // ⑤ 全部の アプリで 使い回す 接続（プール）を 作る
    match MySqlPoolOptions::new()
        .max_connections(5)                          // 同時に使う接続の いちばん多い数
        .acquire_timeout(Duration::from_secs(3))     // つながるまで いちばん長く待つ時間
        .connect_with(opts)
        .await
    {
        Ok(pool) => (Ok(pool), d),
        Err(e) => {
            d.raw_error = e.to_string();
            (Err(format!("接続を 用意できませんでした：{e}")), d)
        }
    }
}

/// MariaDB の エラー文 → 画面に出す 理由（と ヒントを 足す）
fn explain(raw: &str, opts: &MySqlConnectOptions, d: &mut Detail) -> String {
    let low = raw.to_lowercase();
    if low.contains("access denied") && low.contains("to database") {
        let db = opts.get_database().unwrap_or("?");
        d.hints.push(format!("DB「{db}」が ないか、ユーザー「{}」に その DB を 使う 権限が ありません。docs\\sql\\01_create_tables.sql を 流すか、root で GRANT ALL PRIVILEGES ON {db}.* TO '{}'@'localhost'; を 実行してください。", opts.get_username(), opts.get_username()));
        return format!("DB「{db}」を 使えません（DB が ないか、権限が ありません）");
    }
    if low.contains("access denied") {
        d.hints.push(format!("ユーザー「{}」の パスワードが ちがうか、そのユーザーが ありません。.env の DATABASE_URL の ユーザー名と パスワードを、MariaDB に 入れたときの ものに してください。", opts.get_username()));
        if !matches!(opts.get_host(), "localhost" | "127.0.0.1") {
            d.hints.push("ほかの PC（や WSL）から つなぐときは、MariaDB の ユーザーが その場所から 入れるように なっている 必要が あります（例：'zemi3'@'%'）。".into());
        }
        d.hints.push("パスワードに @ : / # ? % などの 記号が 入っていると、うまく 読めないことが あります。".into());
        return "ユーザー名か パスワードが ちがいます（.env の DATABASE_URL を確かめてください）".into();
    }
    if low.contains("unknown database") {
        d.hints.push(format!("MariaDB に DB「{}」が ありません。docs\\sql\\01_create_tables.sql を 流してください（DB も いっしょに 作られます）。", opts.get_database().unwrap_or("?")));
        return "DB（データベース）が ありません（CREATE DATABASE で作ってください）".into();
    }
    if low.contains("refused") || low.contains("10061") || low.contains("os error 111") {
        d.hints.push(format!("{}:{} で MariaDB が 待っていません。MariaDB が 動いているか（Windows：services.msc の「MariaDB」が「実行中」か）と、ポート番号（ふつうは 3306）を 確かめてください。", opts.get_host(), opts.get_port()));
        add_wsl_hint(d, opts);
        return format!("MariaDB に つながりません（{}:{} で 待っていません）", opts.get_host(), opts.get_port());
    }
    if low.contains("failed to lookup") || low.contains("no such host") || low.contains("name or service not known") || low.contains("11001") {
        d.hints.push(format!("ホスト名「{}」が 見つかりません。localhost か IP アドレスに してください。", opts.get_host()));
        return format!("ホスト名「{}」が 見つかりません", opts.get_host());
    }
    d.hints.push("「MariaDB からの エラー」の 文を 先生や チームの人に 見せてください。".into());
    format!("MariaDB に つながりません（{raw}）")
}

/// WSL の中で 動いていて、つなぎ先が localhost のとき：Windows の MariaDB には 届かない ことが ある
fn add_wsl_hint(d: &mut Detail, opts: &MySqlConnectOptions) {
    if is_wsl() && matches!(opts.get_host(), "localhost" | "127.0.0.1") {
        d.hints.push("このアプリは WSL（Ubuntu）の中で 動いています。MariaDB を Windows に 入れているなら、WSL から見た localhost は Windows では ないので 届きません。npm run tauri dev を Windows の PowerShell で 動かすか、MariaDB を WSL の中に 入れて sudo systemctl start mariadb で 起動してください。".into());
    }
}

/// ターミナル（npm run tauri dev の画面）に 出す
fn print_detail(d: &Detail, failed: Option<&String>) {
    println!("[DB] ─── データベースへの 接続（{}） ───", d.checked_at);
    match failed {
        None => println!("[DB] 結果　　　：つながりました"),
        Some(why) => println!("[DB] 結果　　　：つながりませんでした（{why}）"),
    }
    println!("[DB] 動いている場所：{}　今のフォルダー：{}", d.place, d.work_dir);
    println!("[DB] .env　　　：{}", if d.env_file.is_empty() { "見つかりません" } else { &d.env_file });
    if d.env_file.is_empty() {
        for s in &d.searched { println!("[DB]   さがした場所：{s}"); }
    }
    if !d.target.is_empty() { println!("[DB] つなぎ先　：{}（パスワードは 出しません）", d.target); }
    if !d.raw_error.is_empty() { println!("[DB] MariaDB からの エラー：{}", d.raw_error); }
    for w in &d.warnings { println!("[DB] 注意　　　：{w}"); }
    for h in &d.hints { println!("[DB] ヒント　　：{h}"); }
}

/// つなぎ先（パスワードは 出さない）例：localhost:3306/zemi3
fn where_to() -> String {
    DETAIL.read().unwrap().as_ref().map(|d| d.target.clone()).unwrap_or_default()
}

// ───────── 画面（JS）から 呼ぶ ─────────

#[derive(Serialize)]
pub struct DbStatus {
    connected: bool,
    message: String,
    detail: Option<Detail>,
}

fn status() -> DbStatus {
    let detail = DETAIL.read().unwrap().clone();
    match pool() {
        Ok(_) => DbStatus { connected: true, message: format!("つながっています（{}）", where_to()), detail },
        Err(why) => DbStatus { connected: false, message: why, detail },
    }
}

/// 画面（JS）から：つながっているか  → await app.invoke("db_status")
#[tauri::command]
pub fn db_status() -> DbStatus {
    status()
}

/// 画面（JS）から：もう一度 つなぐ（.env も 読みなおす）→ await invoke("db_reconnect")
///   もう つながっているときは 何もしない
#[tauri::command]
pub async fn db_reconnect() -> DbStatus {
    if !is_connected() {
        connect_and_save().await;
    }
    status()
}
