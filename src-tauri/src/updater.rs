// ═══════════════════════════════════════════════════════════════
//  自動アップデート ★ ふだんは触らなくて大丈夫です
//
//  フォルダーの直下の exe（exeを作る.bat で作ったもの）を起動したときに、プログラムが変わっていないかを確かめます
//    1. 画面が selfupdate_check を呼ぶ
//       → 下の WATCH のファイルのうち、exe を作ったあとに変えたもの（git pull で入ってきたものも）があるか
//    2. あれば、画面が「新しい版があります」と聞く → 「アップデートする」で selfupdate_start
//    3. exeを作る.bat と同じビルド（npm run tauri build -- --no-bundle）を、黒い画面を出さずに動かす
//       進みぐあいは "selfupdate-progress" で画面に送る（画面のアップデート画面が受け取って、バーを進める）
//    4. できたら、今の exe を src-tauri\target\〇〇（前の版）.exe によけて、新しい exe を同じ名前で置き、起動しなおす
//    ・「やめる」で selfupdate_cancel → ビルドを止めて、今の版のまま起動する
//  ・npm run tauri dev（開発用）や、target の中の exe を直接開いたときは、何もしない
//  ・ビルドの記録は src-tauri\target\selfupdate-log.txt（うまくいかなかったときに見る）
//  ・このファイルは zemi3 と zemi3_remote_server で同じものです（無いファイル・フォルダーは飛ばすので、どちらでも動く）
// ═══════════════════════════════════════════════════════════════
use serde::Serialize;
use std::collections::VecDeque;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

/// lib.rs から使う：この名前の関数をここへわたす
pub const COMMANDS: [&str; 3] = ["selfupdate_check", "selfupdate_start", "selfupdate_cancel"];

/// 見張るファイルとフォルダー（プロジェクトのフォルダーから見た場所。無いものは飛ばす）
///   ここにあるものを exe を作ったあとに変えると「新しい版があります」になる
const WATCH: &[&str] = &[
    "src",
    "public",
    "index.html",
    "package.json",
    "package-lock.json",
    "vite.config.js",
    "vite-apps.js",
    "src-tauri/src",
    "src-tauri/capabilities",
    "src-tauri/icons",
    "src-tauri/build.rs",
    "src-tauri/Cargo.toml",
    "src-tauri/Cargo.lock",
    "src-tauri/tauri.conf.json",
];

/// 見張るフォルダーの中でも、見ないフォルダー（作られるもの・部品）
const SKIP: &[&str] = &["node_modules", "target", "gen", "dist", ".git"];

/// 画面に送る進みぐあいの名前
pub const EVENT: &str = "selfupdate-progress";

/// Windows で、黒い画面を出さずに動かす
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

static BUSY: AtomicBool = AtomicBool::new(false);
static CANCEL: AtomicBool = AtomicBool::new(false);
static PID: AtomicU32 = AtomicU32::new(0);

/// 確かめた結果（画面の selfupdate_check の答え）
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    /// 新しい版があるか
    pub available: bool,
    /// 無いときの理由（dev … 開発用 ／ not-project … プロジェクトのフォルダーの直下ではない ／ latest … 最新）
    pub reason: String,
    /// 変わったファイルの数
    pub changed: usize,
    /// 変わったファイル（新しい順に 5 つまで。プロジェクトのフォルダーから見た場所）
    pub files: Vec<String>,
    /// 前のアップデートにかかった秒数（まだ無いときは null）
    pub last_seconds: Option<u64>,
}

/// 進みぐあい（画面の アップデート画面に送る）
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// prepare（準備）／ install（部品を入れる）／ front（画面を作る）／ compile（プログラムを組み立てる）
    /// link（最後のまとめ）／ swap（入れかえ）／ done（できた）／ error（できなかった）／ cancelled（やめた）
    pub stage: String,
    /// 組み立て終わった数 ／ 全部の数（cargo の Building [...] 599/601 の数。わからないときは 0）
    pub done: u32,
    pub total: u32,
    /// 今組み立てている部品の名前
    pub name: String,
    /// 始めてからの秒数
    pub elapsed: u64,
    /// error のときの説明と、最後の数行
    pub message: String,
    pub tail: Vec<String>,
}

// ───── 1. 確かめる ─────

/// プロジェクトのフォルダーと、今の exe（フォルダーの直下の exe のときだけ）
fn project() -> Result<(PathBuf, PathBuf), String> {
    if cfg!(debug_assertions) {
        return Err("dev".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let root = exe.parent().ok_or("not-project")?.to_path_buf();
    if !is_project(&root) {
        return Err("not-project".into());
    }
    Ok((root, exe))
}

/// プロジェクトのフォルダーか（src-tauri\Cargo.toml と package.json がある）
fn is_project(root: &Path) -> bool {
    root.join("src-tauri").join("Cargo.toml").is_file() && root.join("package.json").is_file()
}

/// since よりあとに変えたファイル（新しい順）
pub fn changed_files(root: &Path, since: SystemTime) -> Vec<(SystemTime, String)> {
    // 2 秒のゆとり（コピーしたときの時刻のずれ）
    let since = since + Duration::from_secs(2);
    let mut out = Vec::new();
    for w in WATCH {
        let p = root.join(w);
        walk(root, &p, since, &mut out, 0);
    }
    out.sort_by(|a, b| b.0.cmp(&a.0));
    out
}

fn walk(root: &Path, p: &Path, since: SystemTime, out: &mut Vec<(SystemTime, String)>, depth: u32) {
    let Ok(meta) = fs::metadata(p) else { return };
    if meta.is_dir() {
        if depth > 24 {
            return;
        }
        let Ok(rd) = fs::read_dir(p) else { return };
        for e in rd.flatten() {
            let name = e.file_name();
            let name = name.to_string_lossy();
            if SKIP.contains(&name.as_ref()) {
                continue;
            }
            walk(root, &e.path(), since, out, depth + 1);
        }
    } else if let Ok(m) = meta.modified() {
        if m > since {
            let rel = p.strip_prefix(root).unwrap_or(p).to_string_lossy().replace('\\', "/");
            out.push((m, rel));
        }
    }
}

/// 前のアップデートにかかった秒数（src-tauri\target\selfupdate-last.txt）
fn last_seconds(root: &Path) -> Option<u64> {
    fs::read_to_string(target_dir(root).join("selfupdate-last.txt")).ok()?.trim().parse().ok()
}

fn target_dir(root: &Path) -> PathBuf {
    root.join("src-tauri").join("target")
}

/// exe の場所を決めて確かめる（テストからも使う）
pub fn check_at(root: &Path, exe: &Path) -> Check {
    let built = fs::metadata(exe).and_then(|m| m.modified()).unwrap_or(UNIX_EPOCH);
    let files = changed_files(root, built);
    Check {
        available: !files.is_empty(),
        reason: if files.is_empty() { "latest".into() } else { String::new() },
        changed: files.len(),
        files: files.iter().take(5).map(|f| f.1.clone()).collect(),
        last_seconds: last_seconds(root),
    }
}

/// 画面から：新しい版があるか
#[tauri::command]
pub fn selfupdate_check() -> Check {
    match project() {
        Ok((root, exe)) => check_at(&root, &exe),
        Err(reason) => Check { available: false, reason, changed: 0, files: vec![], last_seconds: None },
    }
}

// ───── 2. アップデートする ─────

/// 画面から：アップデートを始める（すぐ返る。進みぐあいは EVENT で送る）
#[tauri::command]
pub fn selfupdate_start(app: AppHandle) -> Result<(), String> {
    let (root, exe) = project().map_err(|r| match r.as_str() {
        "dev" => "開発用（npm run tauri dev）では アップデートしません".to_string(),
        "not-project" => "exe が プロジェクトの フォルダーの 直下に ないので アップデートできません".to_string(),
        other => other.to_string(),
    })?;
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("もう アップデートを しています".into());
    }
    CANCEL.store(false, Ordering::SeqCst);
    std::thread::spawn(move || {
        let started = Instant::now();
        let mut log = fs::File::create(target_dir(&root).join("selfupdate-log.txt")).ok();
        let mut p = Parser::new(started);
        let result = build(&app, &root, &mut p, &mut log).and_then(|_| {
            p.stage("swap");
            send(&app, &p.progress());
            swap(&root, &exe)
        });
        let _ = fs::write(target_dir(&root).join("selfupdate-last.txt"), started.elapsed().as_secs().to_string());
        match result {
            Ok(()) => {
                p.stage("done");
                send(&app, &p.progress());
                std::thread::sleep(Duration::from_millis(1400));
                // 新しい exe を起動して、この exe は閉じる
                let mut c = Command::new(&exe);
                c.current_dir(&root);
                match c.spawn() {
                    Ok(_) => app.exit(0),
                    Err(e) => {
                        let mut q = p.progress();
                        q.stage = "error".into();
                        q.message = format!("新しい exe を 起動できませんでした：{e}\n{}", exe.display());
                        send(&app, &q);
                    }
                }
            }
            Err(e) => {
                let mut q = p.progress();
                if CANCEL.load(Ordering::SeqCst) {
                    q.stage = "cancelled".into();
                } else {
                    q.stage = "error".into();
                    q.message = e;
                    q.tail = p.tail_for_error();
                }
                if let Some(f) = log.as_mut() {
                    let _ = writeln!(f, "\n[{}] {}", q.stage, q.message);
                }
                send(&app, &q);
            }
        }
        PID.store(0, Ordering::SeqCst);
        BUSY.store(false, Ordering::SeqCst);
    });
    Ok(())
}

/// 画面から：やめる（ビルドを止める。止まったら "cancelled" を送る）
#[tauri::command]
pub fn selfupdate_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
    let pid = PID.load(Ordering::SeqCst);
    if pid != 0 {
        let mut c = Command::new("taskkill");
        c.args(["/PID", &pid.to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null());
        hide(&mut c);
        let _ = c.status();
    }
}

fn send(app: &AppHandle, p: &Progress) {
    let _ = app.emit(EVENT, p.clone());
}

fn hide(_c: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        _c.creation_flags(CREATE_NO_WINDOW);
    }
}

/// cmd /C で動かすコマンドを作る
fn shell(line: &str, root: &Path) -> Command {
    let mut c = if cfg!(windows) { Command::new("cmd") } else { Command::new("sh") };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.arg("/C").raw_arg(line);
    }
    #[cfg(not(windows))]
    c.arg("-c").arg(line);
    c.current_dir(root)
        // 黒い画面が無くても、cargo の「Building [...] 599/601」を出してもらう
        .env("CARGO_TERM_PROGRESS_WHEN", "always")
        .env("CARGO_TERM_PROGRESS_WIDTH", "100")
        .env("CARGO_TERM_COLOR", "never")
        .env("NO_COLOR", "1")
        .env("FORCE_COLOR", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide(&mut c);
    c
}

/// exeを作る.bat と同じビルド
fn build(app: &AppHandle, root: &Path, p: &mut Parser, log: &mut Option<fs::File>) -> Result<(), String> {
    p.stage("prepare");
    send(app, &p.progress());
    let found = shell(if cfg!(windows) { "where npm" } else { "command -v npm" }, root)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if !found {
        return Err("Node.js（npm）が 見つかりません。setup-kit で 環境を 作ってから もう一度 ためしてください。".into());
    }
    if !root.join("node_modules").is_dir() {
        p.stage("install");
        send(app, &p.progress());
        run(app, shell("npm install", root), p, log)?;
    }
    p.stage("front");
    send(app, &p.progress());
    run(app, shell("npm run tauri build -- --no-bundle", root), p, log)
}

/// コマンドを動かして、出てくる文を読みながら進みぐあいを送る
fn run(app: &AppHandle, mut cmd: Command, p: &mut Parser, log: &mut Option<fs::File>) -> Result<(), String> {
    if CANCEL.load(Ordering::SeqCst) {
        return Err("cancelled".into());
    }
    let mut child = cmd.spawn().map_err(|e| format!("ビルドを 始められませんでした：{e}"))?;
    PID.store(child.id(), Ordering::SeqCst);
    let (tx, rx) = mpsc::channel::<String>();
    let mut readers = Vec::new();
    if let Some(out) = child.stdout.take() {
        readers.push(read_lines(out, tx.clone()));
    }
    if let Some(err) = child.stderr.take() {
        readers.push(read_lines(err, tx.clone()));
    }
    drop(tx);
    let mut last_send = Instant::now() - Duration::from_secs(1);
    let mut last_stage = p.stage.clone();
    loop {
        match rx.recv_timeout(Duration::from_millis(500)) {
            Ok(line) => {
                if let Some(f) = log.as_mut() {
                    let _ = writeln!(f, "{line}");
                }
                p.feed(&line);
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        // 段階が変わったときと、0.25 秒ごと（時間の表示を進めるため）に送る
        if p.stage != last_stage || last_send.elapsed() >= Duration::from_millis(250) {
            last_stage = p.stage.clone();
            last_send = Instant::now();
            send(app, &p.progress());
        }
    }
    for r in readers {
        let _ = r.join();
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    PID.store(0, Ordering::SeqCst);
    if CANCEL.load(Ordering::SeqCst) {
        return Err("cancelled".into());
    }
    if !status.success() {
        return Err(match status.code() {
            Some(c) => format!("ビルドが エラーで 止まりました（終わりの 番号 {c}）。"),
            None => "ビルドが 止まりました。".into(),
        });
    }
    Ok(())
}

/// 出てきた文を、1 行ずつ（改行 と \r で区切って）送る
fn read_lines<T: Read + Send + 'static>(mut src: T, tx: mpsc::Sender<String>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        let mut line: Vec<u8> = Vec::new();
        loop {
            let n = match src.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => n,
            };
            for &b in &buf[..n] {
                if b == b'\n' || b == b'\r' {
                    if !line.is_empty() {
                        let _ = tx.send(clean(&line));
                        line.clear();
                    }
                } else {
                    line.push(b);
                }
            }
        }
        if !line.is_empty() {
            let _ = tx.send(clean(&line));
        }
    })
}

/// 色の記号（ESC [ … m など）を取って、文字にする
pub fn clean(bytes: &[u8]) -> String {
    let s = String::from_utf8_lossy(bytes);
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\u{1b}' {
            if it.peek() == Some(&'[') {
                it.next();
                while let Some(&d) = it.peek() {
                    it.next();
                    if d.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            continue;
        }
        out.push(c);
    }
    out.trim_end().to_string()
}

// ───── 出てきた文から、進みぐあいを読む ─────

pub struct Parser {
    pub stage: String,
    done: u32,
    total: u32,
    name: String,
    started: Instant,
    tail: VecDeque<String>,
    errors: Vec<String>,
}

impl Parser {
    pub fn new(started: Instant) -> Self {
        Parser { stage: "prepare".into(), done: 0, total: 0, name: String::new(), started, tail: VecDeque::new(), errors: Vec::new() }
    }

    fn stage(&mut self, s: &str) {
        self.stage = s.into();
    }

    fn rank(s: &str) -> u8 {
        match s {
            "prepare" => 0,
            "install" => 1,
            "front" => 2,
            "compile" => 3,
            "link" => 4,
            "finished" => 5,
            _ => 6,
        }
    }

    /// 段階を進める（もどらない）
    fn advance(&mut self, s: &str) {
        if Self::rank(s) > Self::rank(&self.stage) {
            self.stage = s.into();
        }
    }

    pub fn feed(&mut self, line: &str) {
        let t = line.trim();
        if t.is_empty() {
            return;
        }
        // cargo の「Building [=====>   ] 599/601: tauri-app」
        if let Some(i) = t.find("Building [") {
            if let Some(j) = t[i..].find(']') {
                let rest = t[i + j + 1..].trim();
                let (nums, name) = match rest.find(':') {
                    Some(k) => (&rest[..k], rest[k + 1..].trim()),
                    None => (rest, ""),
                };
                if let Some((a, b)) = nums.trim().split_once('/') {
                    if let (Ok(a), Ok(b)) = (a.trim().parse::<u32>(), b.trim().parse::<u32>()) {
                        self.done = a;
                        self.total = b;
                        if !name.is_empty() {
                            self.name = name.chars().take(60).collect();
                        }
                        self.advance(if b > 0 && a + 1 >= b { "link" } else { "compile" });
                    }
                }
            }
            return;
        }
        self.tail.push_back(t.chars().take(300).collect());
        if self.tail.len() > 80 {
            self.tail.pop_front();
        }
        if let Some(rest) = t.strip_prefix("Compiling ") {
            self.name = rest.split_whitespace().next().unwrap_or("").into();
            self.advance("compile");
        } else if t.starts_with("Finished ") || t.starts_with("Built application at") {
            self.advance("finished");
        } else if t.contains("beforeBuildCommand") || t.starts_with("vite v") || t.contains("building for production") || t.contains("transforming") {
            self.advance("front");
        } else if t.starts_with("error") || t.contains("ERR!") || t.contains("failed to") {
            if self.errors.len() < 200 {
                self.errors.push(t.chars().take(300).collect());
            }
        }
    }

    pub fn progress(&self) -> Progress {
        Progress {
            stage: if self.stage == "finished" { "link".into() } else { self.stage.clone() },
            done: self.done,
            total: self.total,
            name: self.name.clone(),
            elapsed: self.started.elapsed().as_secs(),
            message: String::new(),
            tail: Vec::new(),
        }
    }

    /// エラーのときに見せる行（error の行があればそれを、無ければ最後の 12 行）
    pub fn tail_for_error(&self) -> Vec<String> {
        if !self.errors.is_empty() {
            return self.errors.iter().rev().take(12).rev().cloned().collect();
        }
        self.tail.iter().rev().take(12).rev().cloned().collect()
    }
}

// ───── 3. 入れかえる ─────

/// できた exe（src-tauri\target\release\〇〇.exe）を、今の exe の場所に置く
///   動いている exe は上書きできないが、名前を変えて動かすことはできる → 先に target の中へよける
fn swap(root: &Path, exe: &Path) -> Result<(), String> {
    let built = target_dir(root).join("release").join(format!("{}.exe", env!("CARGO_PKG_NAME")));
    if !built.is_file() {
        return Err(format!("できた exe が 見つかりません：{}", built.display()));
    }
    let stem = exe.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "app".into());
    let keep = target_dir(root);
    let mut old = keep.join(format!("{stem}（前の版）.exe"));
    if old.exists() && fs::remove_file(&old).is_err() {
        let t = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        old = keep.join(format!("{stem}（前の版）-{t}.exe"));
    }
    fs::rename(exe, &old).map_err(|e| format!("今の exe を よけられませんでした：{e}"))?;
    let mut last = None;
    for _ in 0..10 {
        match fs::copy(&built, exe) {
            Ok(_) => {
                last = None;
                break;
            }
            Err(e) => {
                last = Some(e);
                std::thread::sleep(Duration::from_millis(500));
            }
        }
    }
    if let Some(e) = last {
        let _ = fs::rename(&old, exe); // もとにもどす
        return Err(format!("新しい exe を 置けませんでした：{e}"));
    }
    Ok(())
}

pub fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    tauri::generate_handler![selfupdate_check, selfupdate_start, selfupdate_cancel]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_lines() {
        let mut p = Parser::new(Instant::now());
        p.feed("     Running beforeBuildCommand `npm run build`");
        assert_eq!(p.stage, "front");
        p.feed("   Compiling tao v0.37.2");
        assert_eq!(p.stage, "compile");
        assert_eq!(p.name, "tao");
        p.feed("    Building [=======>          ] 120/601: sqlx, tao, webview2-com");
        assert_eq!((p.done, p.total), (120, 601));
        p.feed("    Building [======================> ] 600/601: tauri-app(bin)");
        assert_eq!(p.stage, "link");
        p.feed("   Compiling late v1");
        assert_eq!(p.stage, "link");
        p.feed("error[E0425]: cannot find value `x` in this scope");
        p.feed("    Finished `release` profile [optimized] target(s) in 5m 02s");
        assert_eq!(p.progress().stage, "link");
        assert_eq!(p.tail_for_error(), vec!["error[E0425]: cannot find value `x` in this scope".to_string()]);
        assert_eq!(clean(b"\x1b[1m\x1b[32m   Compiling\x1b[0m foo v1\r"), "   Compiling foo v1");
    }

    #[test]
    fn scan() {
        let d = std::env::temp_dir().join(format!("upd-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("src/a/node_modules")).unwrap();
        fs::create_dir_all(d.join("src-tauri/src")).unwrap();
        fs::create_dir_all(d.join("src-tauri/target/release")).unwrap();
        fs::write(d.join("package.json"), "{}").unwrap();
        fs::write(d.join("src-tauri/Cargo.toml"), "").unwrap();
        let exe = d.join("app.exe");
        fs::write(&exe, "x").unwrap();
        assert!(is_project(&d));
        let c = check_at(&d, &exe);
        assert!(!c.available, "{c:?}");
        std::thread::sleep(Duration::from_millis(2300));
        fs::write(d.join("src/a/node_modules/x.js"), "").unwrap();
        fs::write(d.join("src-tauri/target/release/y.rs"), "").unwrap();
        assert!(!check_at(&d, &exe).available);
        fs::write(d.join("src/a/b.jsx"), "").unwrap();
        fs::write(d.join("src-tauri/src/lib.rs"), "").unwrap();
        let c = check_at(&d, &exe);
        assert!(c.available);
        assert_eq!(c.changed, 2);
        assert!(c.files.contains(&"src/a/b.jsx".to_string()), "{c:?}");
        let _ = fs::remove_dir_all(&d);
    }
}
