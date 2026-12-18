// ═══════════════════════════════════════════════════════════════
//  ホーム：スタッピーとの会話（ローカル AI）★ 自由に書きかえてよい
//  rust/main.rs（窓口）から呼ばれます。AI は PC の中で動く Ollama（http://127.0.0.1:11434）の gemma3:4b
//  （プログラム学習のアプリと 同じ AI。インターネットや クラウドには 送らない）
//
//  しくみ（返事を 1 文字ずつ 出すため）
//    1. JS が stappy_send を呼ぶ → ここの open() で「受け取り箱」を作り、裏で stream_chat() を動かす。箱の番号を JS に返す
//    2. stream_chat() は Ollama から 返事を 少しずつ 受け取って、箱に ためていく（push）
//    3. JS は stappy_poll で 何度も 箱を のぞいて（poll）、たまった文を 画面に 出す
//    4. 返事が 終わったら finish() で「おわり」の しるしを付ける。JS が それを 受け取ったら 箱を 片づける
//
//  予定（スケジュール）を 足す・消す・終わったことにする とき
//    AI には「返事の さいごに [[予定追加|2026-12-20|15:00|数学のテスト]] のような 命令を 書いてね」と 頼んでいる（build_messages）
//    split_plans() が その命令を 返事から 取り出して「提案（Plan）」にする（命令の 文は 画面に 出さない）
//    本当に DB に 入れるのは、画面で ユーザが「追加する」などを 押したとき（AI の まちがいで 勝手に 変わらないように）
// ═══════════════════════════════════════════════════════════════
use chrono::{Datelike, Duration as Days, NaiveDate, NaiveDateTime, NaiveTime};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use super::stappy_db::Schedule;

/// Ollama の 場所（PC の中）と、使う AI の 名前（プログラム学習の rust/ai.rs と 同じ）
pub const OLLAMA_URL: &str = "http://127.0.0.1:11434";
pub const MODEL: &str = "gemma3:4b";

/// AI に 送る 会話の 数（前の やりとり。多いほど 話の つながりが わかるが、返事が おそくなる）
pub const HISTORY_TURNS: usize = 10;
/// 1 回に 送れる 文字の 数
pub const MAX_INPUT: usize = 2000;

const WEEK: [&str; 7] = ["月", "火", "水", "木", "金", "土", "日"];

// ───────── JS から 受け取る もの ─────────

/// 今の ようす（JS の main.js が 持っている 数を そのまま もらう）。ゲストなら guest = true
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Context {
    pub name: String,        // ニックネーム
    pub guest: bool,         // ログインしていない
    pub today_sec: i64,      // 今日 学んだ 秒
    pub week_sec: i64,       // 今週（月曜日から）
    pub all_sec: i64,        // これまで
    pub login_total: i64,    // ログインした 日の 合計
    pub login_streak: i64,   // 連続ログイン
    pub login_best: i64,     // 連続の 最高
}

/// 前の やりとり 1 つ（role は "user" ＝ 自分 ／ "stappy" ＝ スタッピー）
#[derive(Deserialize, Clone)]
pub struct Turn {
    pub role: String,
    pub text: String,
}

// ───────── JS に 返す もの ─────────

/// 予定の 提案（AI が 返事の さいごに 書いた 命令から 作る。kind：add 追加 ／ delete 消す ／ done 終わった）
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub kind: String,
    pub schedule_id: Option<String>,   // 消す・終わった の 予定の ID
    pub title: String,
    pub date: String,                  // 2026-12-20
    pub time: Option<String>,          // 15:00（決めていなければ null）
}

/// stappy_poll で JS に 返す（今まで たまった 返事 と、終わったか）
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Poll {
    pub text: String,                 // 今まで 届いた 返事（命令の 文も まざっている。画面では JS が かくす）
    pub done: bool,                   // 返事が 終わった
    pub final_text: Option<String>,   // 終わったときの 返事（命令の 文を ぬいた もの。DB に 入れたのも これ）
    pub plans: Vec<Plan>,             // 予定の 提案
    pub error_code: Option<String>,   // offline（Ollama が 動いていない）／ no_model（gemma3:4b が 入っていない）／ timeout ／ other
    pub error: Option<String>,        // エラーの 文
    pub save_error: Option<String>,   // 返事を DB に 入れられなかった わけ
}

/// stappy_status で 返す（AI が 起きているか）
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub running: bool,     // Ollama が 動いている
    pub has_model: bool,   // gemma3:4b が 入っている
    pub model: String,
}

// ───────── 受け取り箱（返事を ためておく ところ。番号ごとに 1 つ） ─────────

struct Slot {
    poll: Poll,
    stop: bool,     // JS が「止める」を 押した
    at: Instant,    // 作った 時刻（10 分 たっても 取りに 来なければ 片づける）
}

fn boxes() -> &'static Mutex<HashMap<String, Slot>> {
    static BOXES: OnceLock<Mutex<HashMap<String, Slot>>> = OnceLock::new();
    BOXES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 箱を 作る（古い 箱は ついでに 片づける）
pub fn open(id: &str) {
    let mut map = boxes().lock().unwrap_or_else(|e| e.into_inner());
    map.retain(|_, s| s.at.elapsed() < Duration::from_secs(600));
    map.insert(id.to_owned(), Slot { poll: Poll::default(), stop: false, at: Instant::now() });
}

/// 返事の 続きを 箱に 足す。「止める」が 押されていたら false
fn push(id: &str, piece: &str) -> bool {
    let mut map = boxes().lock().unwrap_or_else(|e| e.into_inner());
    match map.get_mut(id) {
        Some(s) if !s.stop => { s.poll.text.push_str(piece); true }
        _ => false,
    }
}

/// 返事が 終わった（f で 中身を 決める）
pub fn finish(id: &str, f: impl FnOnce(&mut Poll)) {
    let mut map = boxes().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(s) = map.get_mut(id) {
        f(&mut s.poll);
        s.poll.done = true;
    }
}

/// 箱を のぞく（終わっていたら、のぞいたあとに 片づける）。無い番号なら None
pub fn poll(id: &str) -> Option<Poll> {
    let mut map = boxes().lock().unwrap_or_else(|e| e.into_inner());
    let p = map.get(id)?.poll.clone();
    if p.done { map.remove(id); }
    Some(p)
}

/// 「止める」の しるしを 付ける（stream_chat が 次の 文を 受け取ったときに やめる）
pub fn stop(id: &str) {
    if let Some(s) = boxes().lock().unwrap_or_else(|e| e.into_inner()).get_mut(id) { s.stop = true; }
}

// ───────── AI が 起きているか ─────────

/// Ollama に「入っている AI の 一覧」（/api/tags）を 聞く。2 秒で 返ってこなければ 起きていない
pub async fn status() -> Status {
    let mut st = Status { running: false, has_model: false, model: MODEL.into() };
    let Ok(client) = reqwest::Client::builder().timeout(Duration::from_secs(2)).build() else { return st };
    let Ok(res) = client.get(format!("{OLLAMA_URL}/api/tags")).send().await else { return st };
    st.running = true;
    if let Ok(v) = res.json::<Value>().await {
        st.has_model = v["models"].as_array().is_some_and(|list| {
            list.iter().any(|m| m["name"].as_str().is_some_and(|n| n == MODEL || n.starts_with(&format!("{MODEL}-"))))
        });
    }
    st
}

// ───────── AI に たずねる（返事を 少しずつ 受け取る） ─────────

/// うまくいかなかったときの (コード, 文)
pub type AiError = (String, String);

fn offline() -> AiError {
    ("offline".into(), "AI（Ollama）が 起きていないみたい。Ollama を 起動してから、もう一度 話しかけてね。".into())
}
fn no_model() -> AiError {
    ("no_model".into(), format!("AI の データ（{MODEL}）が まだ 入っていないみたい。コマンドで「ollama pull {MODEL}」を 実行してから、もう一度 話しかけてね。"))
}
/// reqwest の エラーを、わかる 文に する
fn classify(e: reqwest::Error) -> AiError {
    if e.is_connect() { return offline(); }
    if e.is_timeout() { return ("timeout".into(), "AI の 返事が 来なかったよ（時間切れ）。もう一度 話しかけてね。".into()); }
    ("other".into(), format!("AI と うまく 話せなかったよ：{e}"))
}

/// Ollama から 届く 1 行（{"message":{"content":"…"},"done":false} の 形）を 読む
#[derive(Debug, PartialEq)]
pub enum Line {
    Piece(String),   // 返事の 続き
    Done,            // おわり
    Error(String),   // Ollama からの エラー
    Skip,            // 読めない 行（とばす）
}
pub fn parse_line(line: &[u8]) -> Line {
    let Ok(v) = serde_json::from_slice::<Value>(line) else { return Line::Skip };
    if let Some(e) = v["error"].as_str() { return Line::Error(e.to_owned()); }
    if v["done"].as_bool() == Some(true) { return Line::Done; }
    match v["message"]["content"].as_str() {
        Some(s) if !s.is_empty() => Line::Piece(s.to_owned()),
        _ => Line::Skip,
    }
}

/// AI に 会話を 送って、返事を 箱（id）に ためていく。返事 ぜんぶを 返す（止めたときは そこまで）
pub async fn stream_chat(id: &str, messages: Vec<Value>) -> Result<String, AiError> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(3))
        .read_timeout(Duration::from_secs(180))   // はじめは AI の 読みこみで 時間が かかることがある
        .build()
        .map_err(classify)?;
    let body = json!({
        "model": MODEL,
        "messages": messages,
        "stream": true,                                    // 少しずつ 返してもらう
        "keep_alive": "15m",                               // 15 分は AI を 起こしたままに（次の 返事が 早い）
        "options": { "temperature": 0.7, "num_ctx": 4096 },
    });
    let mut res = client.post(format!("{OLLAMA_URL}/api/chat")).json(&body).send().await.map_err(classify)?;
    if !res.status().is_success() {
        let code = res.status();
        let text = res.text().await.unwrap_or_default();
        if code.as_u16() == 404 || text.contains("not found") { return Err(no_model()); }
        return Err(("other".into(), format!("AI から エラーが 返ってきたよ（{code}）：{text}")));
    }

    let mut buf: Vec<u8> = Vec::new();   // まだ 1 行に なっていない ぶん
    let mut all = String::new();
    loop {
        let chunk = res.chunk().await.map_err(classify)?;
        let end = chunk.is_none();
        if let Some(c) = chunk { buf.extend_from_slice(&c); } else { buf.push(b'\n'); }
        // 改行ごとに 1 行ずつ 読む（文字の とちゅうで 切れないように、行に なってから 読む）
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            match parse_line(&line) {
                Line::Piece(s) => {
                    all.push_str(&s);
                    if !push(id, &s) { return Ok(all); }   // 止めた
                }
                Line::Done => return Ok(all),
                Line::Error(e) if e.contains("not found") => return Err(no_model()),
                Line::Error(e) => return Err(("other".into(), format!("AI の エラー：{e}"))),
                Line::Skip => {}
            }
        }
        if end { return Ok(all); }
    }
}

// ───────── AI への 頼みかた（はじめに わたす 説明） ─────────

/// 秒を「1時間23分」の 形に（JS の timeText と 同じ）
fn time_text(sec: i64) -> String {
    if sec < 60 { return format!("{sec}秒"); }
    let (h, m) = (sec / 3600, sec % 3600 / 60);
    if h > 0 { if m > 0 { format!("{h}時間{m}分") } else { format!("{h}時間") } } else { format!("{m}分") }
}

/// 2026-12-14 → 「12月14日（月）」
pub fn day_text(d: NaiveDate) -> String {
    format!("{}月{}日（{}）", d.month(), d.day(), WEEK[d.weekday().num_days_from_monday() as usize])
}

/// AI に 送る 会話を 作る（はじめの 説明 ＋ 前の やりとり ＋ 今の ことば）
///   schedules … その人の 予定（None なら 予定は 使えない：ゲスト・DB に つながっていない）
pub fn build_messages(ctx: &Context, schedules: Option<&[Schedule]>, history: &[Turn], message: &str, now: NaiveDateTime) -> Vec<Value> {
    let today = now.date();
    let mut s = String::new();
    s += "あなたは 学習支援アプリ「zemi3」の マスコット、フクロウの「スタッピー」です。\n";
    s += "【話しかた】\n";
    s += "- 自分のことは「ぼく」と言う。やさしく 明るい 口調（です・ます は 使わず「〜だよ」「〜だね」）。\n";
    s += "- 日本語で、ふだんは 2〜5 文くらいで 短く 答える。説明が 必要なときは 箇条書き（「・」）を 使ってよい。\n";
    s += "- 絵文字・顔文字・見出し（#）は 使わない。\n";
    s += "- 勉強の 質問には、まず 考えかたや ヒントを 教えて、自分で 考えられるように 手伝う。それでも わからないと 言われたら、ていねいに 答えを 説明する。\n";
    s += "- 自信が ないことは「たぶん」と 言い、うそを つかない。\n";
    s += "- 落ちこんでいたら はげまし、がんばったら たくさん ほめる。\n\n";

    s += &format!("【今】{} {}\n", day_text(today), now.format("%H:%M"));
    s += "【これから 1 週間の 日付】（日付の 計算は これを 使う）\n";
    for i in 0..8 {
        let d = today + Days::days(i);
        let word = match i { 0 => "今日", 1 => "あした", 2 => "あさって", _ => "" };
        s += &format!("- {} = {}{}\n", d.format("%Y-%m-%d"), day_text(d), if word.is_empty() { String::new() } else { format!("（{word}）") });
    }
    s += "\n";

    if ctx.guest {
        s += "【話している人】ゲスト（ログインしていない）。記録や 予定は 使えない。ログインすると 記録や 予定を おぼえておける と 伝えてよい。\n\n";
    } else {
        s += &format!("【話している人】{} さん（名前で 呼んでよい）\n", ctx.name);
        s += &format!(
            "【この人の 学習の 記録】今日 {}、今週（月曜日から）{}、これまで {}。ログインした日 合計 {} 日、今 {} 日 連続（最高 {} 日）。\n",
            time_text(ctx.today_sec), time_text(ctx.week_sec), time_text(ctx.all_sec), ctx.login_total, ctx.login_streak, ctx.login_best
        );
        s += "記録を 聞かれたら この 数を 使って 答える。ほかの 数は 作らない。\n\n";
    }

    match schedules {
        Some(list) => {
            s += "【この人の 予定】（ID｜日付｜時刻｜内容｜状態）\n";
            if list.is_empty() { s += "- （予定は まだ ない）\n"; }
            for p in list {
                let date = NaiveDate::parse_from_str(&p.date, "%Y-%m-%d").map(day_text).unwrap_or_else(|_| p.date.clone());
                s += &format!("- {}｜{}｜{}｜{}｜{}\n", p.schedule_id, date, p.time.as_deref().unwrap_or("時刻なし"), p.title, if p.done { "終わった" } else { "まだ" });
            }
            s += "\n【予定の 管理】あなたは この人の 予定を 管理できる。\n";
            s += "予定を 足して・消して・終わったことにして と 頼まれたときだけ、返事の いちばん さいごに、次の 命令を 1 つ 1 行で 書く（命令は 画面に 出ない。この人が ボタンで 決める）。\n";
            s += "[[予定追加|YYYY-MM-DD|HH:MM|内容]]　時刻が わからなければ HH:MM の ところを「なし」にする\n";
            s += "[[予定削除|ID]]\n";
            s += "[[予定完了|ID]]\n";
            s += "例：「あしたの 15時に 数学の テスト」→ 返事のあとに [[予定追加|あしたの日付|15:00|数学のテスト]]\n";
            s += "命令を 書いたら、返事では「下の ボタンで 決めてね」と 伝える。頼まれていないときは 命令を 書かない。\n";
            s += "予定を 聞かれたら 上の 一覧から 答える。今日や あしたの 予定が あれば、ときどき 声を かけてあげる。\n";
        }
        None => {
            s += "【予定】今は 予定を 使えない（ログインしていないか、データベースに つながっていない）。予定の ことを 頼まれたら、そう 伝える。\n";
        }
    }

    let mut msgs = vec![json!({ "role": "system", "content": s })];
    let start = history.len().saturating_sub(HISTORY_TURNS);
    for t in &history[start..] {
        let role = if t.role == "user" { "user" } else { "assistant" };
        msgs.push(json!({ "role": role, "content": t.text }));
    }
    msgs.push(json!({ "role": "user", "content": message }));
    msgs
}

// ───────── 返事から 予定の 命令を 取り出す ─────────

/// 「15:00」「15時」「9:5」→ 15:00 の 形に（わからなければ None）
fn norm_time(t: &str) -> Option<String> {
    let t = t.trim().replace('：', ":").replace('時', ":").replace('分', "");
    let t = t.trim_end_matches(':');
    let (h, m) = t.split_once(':').unwrap_or((t, "0"));
    let time = NaiveTime::from_hms_opt(h.trim().parse().ok()?, m.trim().parse().ok()?, 0)?;
    Some(time.format("%H:%M").to_string())
}

/// 「2026-12-20」「2026/12/20」→ 日付（わからなければ None）
fn norm_date(d: &str) -> Option<NaiveDate> {
    let d = d.trim().replace('/', "-");
    NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok()
}

/// 返事から [[…]] の 命令を ぬいて、(画面に 出す 文, 予定の 提案) にする
///   schedules … 今の 予定（消す・終わった の ID が 本当に あるかを 確かめる）。None なら 予定は 使えない（提案は 出さない）
pub fn split_plans(raw: &str, schedules: Option<&[Schedule]>) -> (String, Vec<Plan>) {
    let mut text = String::new();
    let mut plans: Vec<Plan> = Vec::new();
    let mut rest = raw;
    while let Some(a) = rest.find("[[") {
        text.push_str(&rest[..a]);
        let after = &rest[a + 2..];
        let Some(b) = after.find("]]") else { rest = ""; break };   // 閉じていない（とちゅうで 止めた）→ そこから うしろは 出さない
        let parts: Vec<&str> = after[..b].split(['|', '｜']).map(str::trim).collect();
        if let Some(plan) = schedules.and_then(|list| read_plan(&parts, list)) {
            if !plans.contains(&plan) { plans.push(plan); }   // 同じ 提案は 1 つに
        }
        rest = &after[b + 2..];
    }
    text.push_str(rest);
    // 命令を ぬいたあとの 空いた 行を つめる
    let mut out = String::new();
    let mut blank = 0;
    for line in text.trim().lines() {
        if line.trim().is_empty() { blank += 1; if blank > 1 { continue; } } else { blank = 0; }
        out.push_str(line.trim_end());
        out.push('\n');
    }
    (out.trim_end().to_owned(), plans)
}

/// 命令 1 つを 読む（["予定追加", "2026-12-20", "15:00", "数学のテスト"] など）
fn read_plan(parts: &[&str], schedules: &[Schedule]) -> Option<Plan> {
    let kind = parts.first()?.trim_start_matches("予定");
    match kind {
        "追加" => {
            let date = norm_date(parts.get(1)?)?;
            let time = parts.get(2).and_then(|t| norm_time(t));
            let title: String = parts.get(3..)?.join(" ").trim().chars().take(100).collect();
            if title.is_empty() { return None; }
            Some(Plan { kind: "add".into(), schedule_id: None, title, date: date.format("%Y-%m-%d").to_string(), time })
        }
        "削除" | "完了" => {
            let id = parts.get(1)?.trim();
            let p = schedules.iter().find(|s| s.schedule_id.eq_ignore_ascii_case(id))?;   // 本当に ある 予定だけ
            if kind == "完了" && p.done { return None; }
            Some(Plan {
                kind: if kind == "削除" { "delete".into() } else { "done".into() },
                schedule_id: Some(p.schedule_id.clone()), title: p.title.clone(), date: p.date.clone(), time: p.time.clone(),
            })
        }
        _ => None,
    }
}

// ───────── テスト（cargo test で 動く。アプリには 入らない） ─────────
#[cfg(test)]
mod tests {
    use super::*;

    fn sch(id: &str, title: &str, done: bool) -> Schedule {
        Schedule { schedule_id: id.into(), title: title.into(), date: "2026-12-15".into(), time: Some("15:00".into()), done }
    }

    #[test]
    fn line() {
        assert_eq!(parse_line(r#"{"message":{"role":"assistant","content":"ホー"},"done":false}"#.as_bytes()), Line::Piece("ホー".into()));
        assert_eq!(parse_line(br#"{"message":{"role":"assistant","content":""},"done":true}"#), Line::Done);
        assert_eq!(parse_line(br#"{"error":"model 'gemma3:4b' not found"}"#), Line::Error("model 'gemma3:4b' not found".into()));
        assert_eq!(parse_line(b"\n"), Line::Skip);
    }

    #[test]
    fn plans() {
        let list = vec![sch("AB12CD34", "数学のテスト", false), sch("ZZ99YY88", "英語", true)];
        let raw = "いいよ！下の ボタンで 決めてね。\n\n[[予定追加|2026-12-20|15時|数学の テスト]]\n[[予定完了|ab12cd34]]\n[[予定完了|ZZ99YY88]]\n[[予定削除|NOPE0000]]\n[[予定追加|2026/12/21|なし|図書館]]";
        let (text, p) = split_plans(raw, Some(&list));
        assert_eq!(text, "いいよ！下の ボタンで 決めてね。");
        assert_eq!(p.len(), 3);
        assert_eq!(p[0], Plan { kind: "add".into(), schedule_id: None, title: "数学の テスト".into(), date: "2026-12-20".into(), time: Some("15:00".into()) });
        assert_eq!(p[1].kind, "done");
        assert_eq!(p[1].schedule_id.as_deref(), Some("AB12CD34"));
        assert_eq!(p[2].time, None);
        assert_eq!(p[2].date, "2026-12-21");
        // 予定が 使えないときは 提案を 出さない（命令の 文は かくす）
        let (text, p) = split_plans(raw, None);
        assert_eq!(text, "いいよ！下の ボタンで 決めてね。");
        assert!(p.is_empty());
        // とちゅうで 止めた（閉じていない）
        let (text, _) = split_plans("わかった [[予定追", Some(&list));
        assert_eq!(text, "わかった");
    }

    #[test]
    fn prompt() {
        let now = NaiveDate::from_ymd_opt(2026, 12, 14).unwrap().and_hms_opt(19, 5, 0).unwrap();
        let ctx = Context { name: "なかがわ".into(), today_sec: 3720, week_sec: 7200, ..Default::default() };
        let hist = vec![Turn { role: "user".into(), text: "こんにちは".into() }, Turn { role: "stappy".into(), text: "ホー！".into() }];
        let m = build_messages(&ctx, Some(&[]), &hist, "あしたの予定は？", now);
        let sys = m[0]["content"].as_str().unwrap();
        assert!(sys.contains("12月14日（月） 19:05"));
        assert!(sys.contains("2026-12-15 = 12月15日（火）（あした）"));
        assert!(sys.contains("今日 1時間2分、今週（月曜日から）2時間"));
        assert_eq!(m[2]["role"], "assistant");
        assert_eq!(m.last().unwrap()["content"], "あしたの予定は？");
    }

    #[test]
    fn times() {
        assert_eq!(norm_time("9:5").as_deref(), Some("09:05"));
        assert_eq!(norm_time("15時").as_deref(), Some("15:00"));
        assert_eq!(norm_time("15時30分").as_deref(), Some("15:30"));
        assert_eq!(norm_time("なし"), None);
        assert_eq!(norm_time("25:00"), None);
    }
}
