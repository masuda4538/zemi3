// ═══════════════════════════════════════════════════════════════
//  各アプリが PC の 中の SQLite を 使う しくみ ★ このファイルは本体の共通部分です（ふだんは触らなくて大丈夫です）
//  使い方の 説明書：docs/SQLiteの使い方.md
//
//  ① テーブルを 作る … 各アプリの フォルダーに rust/sqlite.sql を 置く（CREATE TABLE IF NOT EXISTS …）
//       build.rs が 見つけて アプリに 入れ、起動したときに ここ（setup）が 流す
//       テーブルの 名前の 頭は アプリの id（quiz なら quiz_〇〇）。ほかの アプリの テーブルは 作れない・さわれない
//       列を 足す ときは、ファイルの さいごに ALTER TABLE quiz_〇〇 ADD COLUMN … を 足す（2 回目からは とばす）
//       DROP（消す）は 書けない（テーブルを 消すのは 自分で 行う）
//  ② 読む・書く
//       JS … app.sql.query("SELECT …", [値]) ／ app.sql.run("INSERT …", [値]) ／ app.sql.batch([{ sql, params }, …]) ／ app.sql.tables()
//             （core/frame/bridge.js が 下の local_query・local_run・local_batch・local_tables を 呼ぶ。自分の アプリの テーブルだけ）
//       Rust … crate::local::pool() を 借りて sqlx で（memo：docs/SQLiteの使い方.md）
//  ③ MariaDB にも 送る … CREATE TABLE の すぐ 上の 行に「-- @sync」と 書いた テーブル（user_id の 列と 主キーが いる）
//       書きかえると 自動で（トリガー）送る 予定の 箱（sync_outbox）に 入り、つながったら 送る（src/sync.rs）
//       MariaDB にも 同じ 名前・同じ 列の テーブルが いる（docs/sql/03_create_app_tables.sql に 足して 流す）
//       ログインした とき などに、その人の 行を MariaDB から もらって 入れかえる
// ═══════════════════════════════════════════════════════════════
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sqlx::mysql::MySqlPool;
use sqlx::sqlite::{SqliteArguments, SqliteRow};
use sqlx::{Column, Row, Sqlite, SqlitePool, TypeInfo, ValueRef};
use std::collections::HashSet;
use std::sync::RwLock;

/// アプリの テーブル 1 つ
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppTable {
    pub app: String,            // アプリの id（テーブル名の 頭）
    pub name: String,
    pub columns: Vec<String>,
    pub pk: Vec<String>,        // 主キーの 列
    pub sync: bool,             // MariaDB にも 送る（-- @sync）
    pub core: bool,             // 本体が 作った テーブル（01_local_tables.sql。app.sql からは 読むだけ）
}

static TABLES: RwLock<Vec<AppTable>> = RwLock::new(Vec::new());
/// 起動したときに 見つかった まちがい（sqlite.sql の 書き方など。ターミナルにも 出す）
static NOTES: RwLock<Vec<String>> = RwLock::new(Vec::new());

fn note(text: String) {
    println!("[SQLite] {text}");
    NOTES.write().unwrap().push(text);
}

/// 名前に 使える 文字か（英字・数字・_）
pub fn is_ident(s: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && !s.chars().next().unwrap().is_ascii_digit()
}

/// 登録した テーブル（MariaDB へ 送る ものだけ）
pub fn sync_tables() -> Vec<AppTable> {
    TABLES.read().unwrap().iter().filter(|t| t.sync).cloned().collect()
}
fn find(name: &str) -> Option<AppTable> {
    TABLES.read().unwrap().iter().find(|t| t.name.eq_ignore_ascii_case(name)).cloned()
}

// ───────── ① 起動したとき：各アプリの rust/sqlite.sql を 流す ─────────

/// SQL を 1 文ずつに 分ける（' " の 中・-- /* */ の 説明・CREATE TRIGGER の BEGIN … END の 中の ; では 切らない）
pub fn split_statements(sql: &str) -> Vec<String> {
    let mut out = vec![];
    let mut cur = String::new();
    let mut word = String::new();
    let mut depth = 0i32;   // BEGIN … END の 深さ
    let chars: Vec<char> = sql.chars().collect();
    let mut i = 0;
    let flush_word = |word: &mut String, depth: &mut i32| {
        match word.to_uppercase().as_str() {
            "BEGIN" => *depth += 1,
            "END" if *depth > 0 => *depth -= 1,
            _ => {}
        }
        word.clear();
    };
    while i < chars.len() {
        let c = chars[i];
        // 説明（-- …）
        if c == '-' && chars.get(i + 1) == Some(&'-') {
            flush_word(&mut word, &mut depth);
            while i < chars.len() && chars[i] != '\n' { cur.push(chars[i]); i += 1; }
            continue;
        }
        if c == '/' && chars.get(i + 1) == Some(&'*') {
            flush_word(&mut word, &mut depth);
            while i < chars.len() && !(chars[i] == '*' && chars.get(i + 1) == Some(&'/')) { cur.push(chars[i]); i += 1; }
            cur.push_str("*/");
            i += 2;
            continue;
        }
        // 文字（' … '）・名前（" … "  ` … `  [ … ]）
        if matches!(c, '\'' | '"' | '`' | '[') {
            flush_word(&mut word, &mut depth);
            let close = if c == '[' { ']' } else { c };
            cur.push(c);
            i += 1;
            while i < chars.len() {
                cur.push(chars[i]);
                if chars[i] == close {
                    if close != ']' && chars.get(i + 1) == Some(&close) { cur.push(close); i += 2; continue; }
                    break;
                }
                i += 1;
            }
            i += 1;
            continue;
        }
        if c.is_ascii_alphanumeric() || c == '_' { word.push(c); } else { flush_word(&mut word, &mut depth); }
        if c == ';' && depth == 0 {
            let s = cur.trim().to_owned();
            if !code_only(&s).trim().is_empty() { out.push(s); }
            cur.clear();
        } else {
            cur.push(c);
        }
        i += 1;
    }
    let s = cur.trim().to_owned();
    if !code_only(&s).trim().is_empty() { out.push(s); }
    out
}

/// 説明（-- と /* */）を ぬいて、'文字' を '' に した もの（表の 名前を さがす ため）
pub fn code_only(sql: &str) -> String {
    let chars: Vec<char> = sql.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == '-' && chars.get(i + 1) == Some(&'-') {
            while i < chars.len() && chars[i] != '\n' { i += 1; }
            out.push(' ');
            continue;
        }
        if c == '/' && chars.get(i + 1) == Some(&'*') {
            while i < chars.len() && !(chars[i] == '*' && chars.get(i + 1) == Some(&'/')) { i += 1; }
            i += 2;
            out.push(' ');
            continue;
        }
        if c == '\'' {
            i += 1;
            while i < chars.len() {
                if chars[i] == '\'' {
                    if chars.get(i + 1) == Some(&'\'') { i += 2; continue; }
                    break;
                }
                i += 1;
            }
            i += 1;
            out.push_str("''");
            continue;
        }
        out.push(c);
        i += 1;
    }
    out
}

/// 言葉に 分ける（名前・記号。" ` [ ] で かこんだ 名前は 中身を 1 つの 名前に）
fn tokens(code: &str) -> Vec<String> {
    let chars: Vec<char> = code.chars().collect();
    let mut out = vec![];
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() { i += 1; continue; }
        if c.is_ascii_alphanumeric() || c == '_' {
            let s = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') { i += 1; }
            out.push(chars[s..i].iter().collect());
            continue;
        }
        if matches!(c, '"' | '`' | '[') {
            let close = if c == '[' { ']' } else { c };
            let s = i + 1;
            i += 1;
            while i < chars.len() && chars[i] != close { i += 1; }
            out.push(chars[s..i.min(chars.len())].iter().collect());
            i += 1;
            continue;
        }
        if c == '\'' {   // code_only の あとは '' だけ
            out.push("''".into());
            i += 2;
            continue;
        }
        out.push(c.to_string());
        i += 1;
    }
    out
}

const STOP: &[&str] = &[
    "WHERE", "GROUP", "ORDER", "LIMIT", "JOIN", "INNER", "LEFT", "RIGHT", "CROSS", "NATURAL", "ON", "USING", "UNION", "EXCEPT",
    "INTERSECT", "SET", "VALUES", "SELECT", "HAVING", "WINDOW", "RETURNING", "DEFAULT", "OUTER", "FULL", "AS", "INDEXED", "NOT", "DO",
];

/// SQL の 中で 使っている テーブルの 名前（FROM・JOIN・INTO・UPDATE の うしろ）と、WITH で 作った 名前
fn table_refs(toks: &[String]) -> (Vec<String>, HashSet<String>) {
    let up: Vec<String> = toks.iter().map(|t| t.to_uppercase()).collect();
    let mut ctes = HashSet::new();
    // WITH [RECURSIVE] 名前 [(列…)] AS ( … ) , 名前 AS ( … )
    if up.first().map(|t| t == "WITH").unwrap_or(false) {
        let mut i = 1;
        if up.get(i).map(|t| t == "RECURSIVE").unwrap_or(false) { i += 1; }
        loop {
            let Some(name) = toks.get(i) else { break };
            ctes.insert(name.to_lowercase());
            // AS ( … ) を とばす
            let mut j = i + 1;
            while j < toks.len() && toks[j] != "(" { j += 1; }
            if up.get(j.saturating_sub(1)).map(|t| t != "AS").unwrap_or(true) {
                // 名前(列…) AS ( … ) の 形：列の かっこを とばす
                let mut d = 0;
                while j < toks.len() { if toks[j] == "(" { d += 1; } if toks[j] == ")" { d -= 1; if d == 0 { break; } } j += 1; }
                j += 1;
                while j < toks.len() && toks[j] != "(" { j += 1; }
            }
            let mut d = 0;
            while j < toks.len() { if toks[j] == "(" { d += 1; } if toks[j] == ")" { d -= 1; if d == 0 { break; } } j += 1; }
            j += 1;
            if toks.get(j).map(|t| t == ",").unwrap_or(false) { i = j + 1; continue; }
            break;
        }
    }
    let mut refs = vec![];
    let mut i = 0;
    while i < toks.len() {
        let w = up[i].as_str();
        if matches!(w, "FROM" | "JOIN" | "INTO" | "UPDATE") {
            let mut j = i + 1;
            if w == "UPDATE" && up.get(j).map(|t| t == "OR").unwrap_or(false) { j += 2; }   // UPDATE OR REPLACE t
            loop {
                let Some(name) = toks.get(j) else { break };
                if name == "(" { break; }   // ( SELECT … )
                let mut name = name.clone();
                if toks.get(j + 1).map(|t| t == ".").unwrap_or(false) {   // main.t
                    if let Some(n2) = toks.get(j + 2) { refs.push(format!("{name}.{n2}")); }
                    j += 3;
                } else if matches!(w, "FROM" | "JOIN") && toks.get(j + 1).map(|t| t == "(").unwrap_or(false) {
                    j += 1;   // json_each(…) などの 関数（INTO quiz_a (列…) は テーブル）
                    name.clear();
                } else {
                    j += 1;
                }
                if !name.is_empty() { refs.push(name); }
                if w != "FROM" { break; }
                // 別名（AS x ／ x）を とばして、, なら 次の テーブル
                if up.get(j).map(|t| t == "AS").unwrap_or(false) { j += 2; }
                else if let Some(t) = up.get(j) { if is_ident(t) && !STOP.contains(&t.as_str()) { j += 1; } }
                if toks.get(j).map(|t| t == ",").unwrap_or(false) { j += 1; continue; }
                break;
            }
            i = j;
            continue;
        }
        i += 1;
    }
    (refs, ctes)
}

/// sqlite.sql の 1 文が 作る・変える テーブル（CREATE TABLE ・CREATE INDEX … ON ・ALTER TABLE ・CREATE TRIGGER … ON）
fn ddl_targets(stmt: &str) -> Vec<String> {
    let toks = tokens(&code_only(stmt));
    let up: Vec<String> = toks.iter().map(|t| t.to_uppercase()).collect();
    let mut out = vec![];
    let skip_ine = |mut j: usize| { if up.get(j).map(|t| t == "IF").unwrap_or(false) { j += 3; } j };
    match (up.first().map(String::as_str), up.get(1).map(String::as_str)) {
        (Some("CREATE"), _) => {
            let mut j = 1;
            while j < up.len() && matches!(up[j].as_str(), "TEMP" | "TEMPORARY" | "UNIQUE" | "VIRTUAL") { j += 1; }
            match up.get(j).map(String::as_str) {
                Some("TABLE") => { j = skip_ine(j + 1); if let Some(n) = toks.get(j) { out.push(n.clone()); } }
                Some("INDEX") | Some("TRIGGER") => {
                    if let Some(k) = up.iter().position(|t| t == "ON") { if let Some(n) = toks.get(k + 1) { out.push(n.clone()); } }
                    j = skip_ine(j + 1);
                    if let Some(n) = toks.get(j) { out.push(n.clone()); }   // 目じるし・トリガーの 名前も 頭を そろえる
                }
                Some("VIEW") => { j = skip_ine(j + 1); if let Some(n) = toks.get(j) { out.push(n.clone()); } }
                _ => out.push(String::new()),
            }
        }
        (Some("ALTER"), Some("TABLE")) => { if let Some(n) = toks.get(2) { out.push(n.clone()); } }
        _ => out.push(String::new()),   // ほかの 文（INSERT など）は sqlite.sql には 書けない
    }
    out
}

/// 起動したときに 1 回（src/local.rs の open_at から）：各アプリの sqlite.sql を 流して、テーブルを 登録する
///   apps … [(アプリの id, sqlite.sql の 中身)]（build.rs が 作る APP_SQL）
pub async fn setup(pool: &SqlitePool, apps: &[(&str, &str)]) {
    NOTES.write().unwrap().clear();
    // 本体の テーブル（docs/sql/sqlite/01_local_tables.sql で 作る もの）
    let core: HashSet<String> = split_statements(crate::local::SCHEMA)
        .iter()
        .filter(|s| code_only(s).trim_start().to_uppercase().starts_with("CREATE TABLE"))
        .filter_map(|s| ddl_targets(s).into_iter().next())
        .map(|n| n.to_lowercase())
        .collect();
    let mut sync_names: HashSet<String> = HashSet::new();

    for (app, sql) in apps {
        let prefix = format!("{app}_");
        let stmts = split_statements(sql);
        // 先に ぜんぶ 確かめる（1 つでも まちがいが あれば、この アプリの ファイルは 流さない）
        let mut bad = vec![];
        for s in &stmts {
            for t in ddl_targets(s) {
                if t.is_empty() {
                    bad.push(format!("「{}」は 書けません（CREATE TABLE・CREATE INDEX・ALTER TABLE だけ）", first_line(s)));
                } else if !t.to_lowercase().starts_with(&prefix) || !is_ident(&t) {
                    bad.push(format!("名前「{t}」は「{prefix}」で はじめてください（英字・数字・_）"));
                } else if core.contains(&t.to_lowercase()) {
                    bad.push(format!("「{t}」は 本体が 作る テーブルです（docs/sql/sqlite/01_local_tables.sql。sqlite.sql からは 変えられません）"));
                }
            }
        }
        bad.dedup();
        if !bad.is_empty() {
            note(format!("{app}/rust/sqlite.sql を 流しませんでした：{}", bad.join("／")));
            continue;
        }
        for s in &stmts {
            if let Err(e) = sqlx::raw_sql(s).execute(pool).await {
                let t = e.to_string();
                if t.contains("duplicate column name") || t.contains("already exists") { continue; }   // 前に 足した 列
                note(format!("{app}/rust/sqlite.sql の「{}」で エラー：{t}", first_line(s)));
                continue;
            }
            // -- @sync を つけた CREATE TABLE
            let up = code_only(s).trim_start().to_uppercase();
            if up.starts_with("CREATE TABLE") && s.lines().take_while(|l| l.trim_start().starts_with("--") || l.trim().is_empty()).any(|l| l.contains("@sync")) {
                if let Some(t) = ddl_targets(s).into_iter().next() { sync_names.insert(t.to_lowercase()); }
            }
        }
    }

    // 登録する：アプリの id で はじまる テーブル ぜんぶ（本体の home_ の テーブルも「本体」として）
    let names = sqlx::query_scalar::<_, String>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .fetch_all(pool).await.unwrap_or_default();
    let mut list = vec![];
    for name in names {
        let Some((app, _)) = apps.iter().find(|(a, _)| name.to_lowercase().starts_with(&format!("{a}_"))) else {
            if !core.contains(&name.to_lowercase()) { continue; }
            let prefix = name.split('_').next().unwrap_or("").to_owned();
            list.push(AppTable { app: prefix, columns: columns_of(pool, &name).await.0, pk: vec![], sync: false, core: true, name });
            continue;
        };
        let (columns, pk) = columns_of(pool, &name).await;
        let is_core = core.contains(&name.to_lowercase());
        let mut sync = !is_core && sync_names.contains(&name.to_lowercase());
        if sync && (!columns.iter().any(|c| c == "user_id") || pk.is_empty() || !columns.iter().all(|c| is_ident(c))) {
            note(format!("{name} は MariaDB に 送れません（user_id の 列と 主キーが いります）。PC の 中だけで 使います"));
            sync = false;
        }
        if !is_core { set_triggers(pool, &name, &columns, &pk, sync).await; }
        list.push(AppTable { app: app.to_string(), name, columns, pk, sync, core: is_core });
    }
    *TABLES.write().unwrap() = list;
}

fn first_line(s: &str) -> String {
    let c = code_only(s);
    let t = c.split_whitespace().take(6).collect::<Vec<_>>().join(" ");
    t.chars().take(60).collect()
}

/// 列の 名前と 主キーの 列（主キーの 順）
async fn columns_of(pool: &SqlitePool, table: &str) -> (Vec<String>, Vec<String>) {
    let rows = sqlx::query(&format!("PRAGMA table_info(\"{}\")", table.replace('"', ""))).fetch_all(pool).await.unwrap_or_default();
    let cols = rows.iter().map(|r| r.get::<String, _>("name")).collect();
    let mut pk: Vec<(i64, String)> = rows.iter().filter(|r| r.get::<i64, _>("pk") > 0).map(|r| (r.get("pk"), r.get("name"))).collect();
    pk.sort();
    (cols, pk.into_iter().map(|(_, n)| n).collect())
}

/// MariaDB へ 送る ための トリガー（書きかえたら 自動で sync_outbox に 入れる）。送らない テーブルは トリガーを 外す
///   MariaDB から もらって 入れかえている あいだ（sync_state に pulling が ある あいだ）は 入れない
async fn set_triggers(pool: &SqlitePool, t: &str, cols: &[String], pk: &[String], sync: bool) {
    for kind in ["ins", "upd", "del"] {
        let _ = sqlx::raw_sql(&format!("DROP TRIGGER IF EXISTS zsync_{t}_{kind}")).execute(pool).await;   // トリガーだけ（テーブルは 消さない）
    }
    if !sync { return; }
    let obj = |who: &str, list: &[String]| list.iter().map(|c| format!("'{c}', {who}.\"{c}\"")).collect::<Vec<_>>().join(", ");
    let now = "strftime('%Y-%m-%d %H:%M:%S', 'now', 'localtime')";
    let when = "WHEN NOT EXISTS (SELECT 1 FROM sync_state WHERE state_key = 'pulling')";
    let upsert = |who: &str| format!(
        "INSERT INTO sync_outbox (user_id, op, payload, created_at) VALUES (COALESCE({who}.user_id, ''), 'row_upsert', json_object('table', '{t}', 'row', json_object({})), {now});",
        obj(who, cols)
    );
    let delete = |who: &str| format!(
        "INSERT INTO sync_outbox (user_id, op, payload, created_at) VALUES (COALESCE({who}.user_id, ''), 'row_delete', json_object('table', '{t}', 'key', json_object({})), {now});",
        obj(who, pk)
    );
    let pk_changed = pk.iter().map(|c| format!("OLD.\"{c}\" IS NOT NEW.\"{c}\"")).collect::<Vec<_>>().join(" OR ");
    let sqls = [
        format!("CREATE TRIGGER zsync_{t}_ins AFTER INSERT ON \"{t}\" {when} BEGIN {} END", upsert("NEW")),
        format!(
            "CREATE TRIGGER zsync_{t}_upd AFTER UPDATE ON \"{t}\" {when} BEGIN \
             INSERT INTO sync_outbox (user_id, op, payload, created_at) SELECT COALESCE(OLD.user_id, ''), 'row_delete', json_object('table', '{t}', 'key', json_object({})), {now} WHERE {pk_changed}; \
             {} END",
            obj("OLD", pk), upsert("NEW")
        ),
        format!("CREATE TRIGGER zsync_{t}_del AFTER DELETE ON \"{t}\" {when} BEGIN {} END", delete("OLD")),
    ];
    for s in sqls {
        if let Err(e) = sqlx::raw_sql(&s).execute(pool).await { note(format!("{t} の 送る しくみを 作れませんでした：{e}")); }
    }
}

// ───────── ② JS から 読む・書く（app.sql） ─────────

/// 読む SQL か 書く SQL か
#[derive(PartialEq, Clone, Copy)]
pub enum Kind { Read, Write }

/// app.sql で 流して よい SQL か 確かめる。よければ さわる テーブル（送る ものが あるか も）
///   ・1 回に 1 つの 文 ・読む：SELECT ／ WITH … SELECT ・書く：INSERT ／ UPDATE ／ DELETE ／ REPLACE（WITH から でも よい）
///   ・自分の アプリの テーブルだけ（名前の 頭が アプリの id）。本体の テーブルは 読むだけ
pub fn check_sql(app: &str, sql: &str, kind: Kind) -> Result<bool, String> {
    let code = code_only(sql);
    let body = code.trim().trim_end_matches(';').trim();
    if body.is_empty() { return Err("SQL が 空です。".into()); }
    if body.contains(';') { return Err("1 回に 1 つの SQL だけ 流せます（いくつも 流すときは app.sql.batch）。".into()); }
    let toks = tokens(body);
    let up: Vec<String> = toks.iter().map(|t| t.to_uppercase()).collect();
    let first = up.first().cloned().unwrap_or_default();
    let writes = ["INSERT", "UPDATE", "DELETE", "REPLACE"];
    let has_write = up.iter().any(|t| writes.contains(&t.as_str()));
    match kind {
        Kind::Read => {
            if !(first == "SELECT" || first == "WITH" || first == "VALUES") || (first == "WITH" && has_write && !up.contains(&"SELECT".into())) {
                return Err("app.sql.query で 流せるのは SELECT だけです（書くときは app.sql.run）。".into());
            }
            if has_write && up.iter().any(|t| t == "INTO" || t == "SET") { return Err("app.sql.query では 書けません（app.sql.run を 使ってください）。".into()); }
        }
        Kind::Write => {
            if !(writes.contains(&first.as_str()) || (first == "WITH" && has_write)) {
                let why = if ["CREATE", "DROP", "ALTER"].contains(&first.as_str()) {
                    "テーブルを 作る・変えるのは rust/sqlite.sql に 書きます（消すのは 自分で 行います）。"
                } else {
                    "app.sql.run で 流せるのは INSERT・UPDATE・DELETE だけです（読むときは app.sql.query）。"
                };
                return Err(why.into());
            }
        }
    }
    let (refs, ctes) = table_refs(&toks);
    let prefix = format!("{}_", app.to_lowercase());
    let mut synced = false;
    for r in refs {
        let l = r.to_lowercase();
        if ctes.contains(&l) { continue; }
        if l.contains('.') { return Err(format!("「{r}」は 使えません（ほかの データベースは さわれません）。")); }
        if !l.starts_with(&prefix) {
            return Err(format!("「{r}」は さわれません。{app} の アプリが 使えるのは「{prefix}」で はじまる テーブルだけです。"));
        }
        if let Some(t) = find(&r) {
            if t.core && kind == Kind::Write && is_target(&toks, &r) {
                return Err(format!("「{r}」は 本体が 管理する テーブルなので、app.sql からは 読むだけです。"));
            }
            synced |= t.sync;
        }
    }
    Ok(synced)
}

/// 書く 先（INTO・UPDATE・DELETE FROM の うしろ）か
fn is_target(toks: &[String], name: &str) -> bool {
    toks.windows(2).any(|w| matches!(w[0].to_uppercase().as_str(), "INTO" | "UPDATE" | "FROM") && w[1].eq_ignore_ascii_case(name))
}

/// JS の 値を ? に 入れる
fn bind_value<'q>(q: sqlx::query::Query<'q, Sqlite, SqliteArguments<'q>>, v: &Value) -> sqlx::query::Query<'q, Sqlite, SqliteArguments<'q>> {
    match v {
        Value::Null => q.bind(None::<String>),
        Value::Bool(b) => q.bind(*b as i64),
        Value::Number(n) => match n.as_i64() { Some(i) => q.bind(i), None => q.bind(n.as_f64().unwrap_or(0.0)) },
        Value::String(s) => q.bind(s.clone()),
        other => q.bind(other.to_string()),   // 配列・オブジェクトは JSON の 文字に して 入れる
    }
}

/// 1 行 → { 列名: 値 }
fn row_json(r: &SqliteRow) -> Map<String, Value> {
    let mut m = Map::new();
    for (i, c) in r.columns().iter().enumerate() {
        let v = match r.try_get_raw(i) {
            Ok(raw) if raw.is_null() => Value::Null,
            Ok(raw) => match raw.type_info().name() {
                "INTEGER" | "BOOLEAN" => r.try_get::<i64, _>(i).map(Value::from).unwrap_or(Value::Null),
                "REAL" | "NUMERIC" => r.try_get::<f64, _>(i).map(Value::from).unwrap_or(Value::Null),
                "BLOB" => Value::String("（バイナリ）".into()),
                _ => r.try_get::<String, _>(i).map(Value::from).unwrap_or(Value::Null),
            },
            Err(_) => Value::Null,
        };
        m.insert(c.name().to_owned(), v);
    }
    m
}

fn lite_err(e: sqlx::Error) -> String {
    format!("SQLite の エラー：{e}")
}

/// 書いた 結果
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunResult {
    changes: u64,   // 変わった 行の 数
    last_id: i64,   // INSERT で 入った 行の 番号（rowid）
}

/// 1 つの 手順（app.sql.batch）
#[derive(Deserialize)]
pub struct Step {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

/// 読む：app.sql.query(sql, [値]) → [{ 列名: 値 }, …]
#[tauri::command]
pub async fn local_query(app_id: String, sql: String, params: Option<Vec<Value>>) -> Result<Vec<Map<String, Value>>, String> {
    check_sql(&app_id, &sql, Kind::Read)?;
    let mut q = sqlx::query(&sql);
    for v in params.iter().flatten() { q = bind_value(q, v); }
    let rows = q.fetch_all(crate::local::pool()?).await.map_err(lite_err)?;
    Ok(rows.iter().map(row_json).collect())
}

/// 書く：app.sql.run(sql, [値]) → { changes, lastId }
#[tauri::command]
pub async fn local_run(app_id: String, sql: String, params: Option<Vec<Value>>) -> Result<RunResult, String> {
    let synced = check_sql(&app_id, &sql, Kind::Write)?;
    let mut q = sqlx::query(&sql);
    for v in params.iter().flatten() { q = bind_value(q, v); }
    let r = q.execute(crate::local::pool()?).await.map_err(lite_err)?;
    if synced { crate::sync::kick(); }   // MariaDB へ 送る
    Ok(RunResult { changes: r.rows_affected(), last_id: r.last_insert_rowid() })
}

/// まとめて 書く：app.sql.batch([{ sql, params }, …])（ぜんぶ 成功するか、ぜんぶ やめるか）
#[tauri::command]
pub async fn local_batch(app_id: String, steps: Vec<Step>) -> Result<Vec<RunResult>, String> {
    let mut synced = false;
    for (n, s) in steps.iter().enumerate() {
        synced |= check_sql(&app_id, &s.sql, Kind::Write).map_err(|e| format!("{} 番目：{e}", n + 1))?;
    }
    let mut tx = crate::local::pool()?.begin().await.map_err(lite_err)?;
    let mut out = vec![];
    for (n, s) in steps.iter().enumerate() {
        let mut q = sqlx::query(&s.sql);
        for v in &s.params { q = bind_value(q, v); }
        let r = q.execute(&mut *tx).await.map_err(|e| format!("{} 番目：{}", n + 1, lite_err(e)))?;
        out.push(RunResult { changes: r.rows_affected(), last_id: r.last_insert_rowid() });
    }
    tx.commit().await.map_err(lite_err)?;
    if synced { crate::sync::kick(); }
    Ok(out)
}

/// この アプリの テーブルの 一覧：app.sql.tables() → [{ name, columns, pk, sync, core }]、notes（sqlite.sql の まちがい）
#[tauri::command]
pub async fn local_tables(app_id: String) -> Result<Value, String> {
    let prefix = format!("{}_", app_id.to_lowercase());
    let tables: Vec<AppTable> = TABLES.read().unwrap().iter().filter(|t| t.name.to_lowercase().starts_with(&prefix)).cloned().collect();
    let notes: Vec<String> = NOTES.read().unwrap().iter().filter(|n| n.starts_with(&format!("{app_id}/")) || n.starts_with(&prefix)).cloned().collect();
    Ok(json!({ "tables": tables, "notes": notes }))
}

/// lib.rs から使う：local_query・local_run・local_batch・local_tables を ここへ わたす
pub const COMMANDS: [&str; 4] = ["local_query", "local_run", "local_batch", "local_tables"];
pub fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    tauri::generate_handler![local_query, local_run, local_batch, local_tables]
}

// ───────── ③ MariaDB へ 送る・もらう（src/sync.rs から） ─────────

/// JSON の 値を MariaDB の ? に 入れる
fn bind_maria<'q>(q: sqlx::query::Query<'q, sqlx::MySql, sqlx::mysql::MySqlArguments>, v: &Value) -> sqlx::query::Query<'q, sqlx::MySql, sqlx::mysql::MySqlArguments> {
    match v {
        Value::Null => q.bind(None::<String>),
        Value::Bool(b) => q.bind(*b as i64),
        Value::Number(n) => match n.as_i64() { Some(i) => q.bind(i), None => q.bind(n.as_f64().unwrap_or(0.0)) },
        Value::String(s) => q.bind(s.clone()),
        other => q.bind(other.to_string()),
    }
}

/// 送る：row_upsert（行を 入れる・変える）／ row_delete（行を 消す）
pub async fn push(maria: &MySqlPool, op: &str, p: &Value) -> Result<(), Result<sqlx::Error, String>> {
    let name = p["table"].as_str().unwrap_or("");
    let Some(t) = find(name).filter(|t| t.sync) else {
        return Err(Err(format!("「{name}」は MariaDB へ 送る テーブルでは ありません（sqlite.sql の -- @sync を 確かめてください）")));
    };
    match op {
        "row_upsert" => {
            let row = p["row"].as_object().ok_or_else(|| Err("row が ありません".to_string()))?;
            let cols: Vec<&String> = t.columns.iter().filter(|c| row.contains_key(*c)).collect();
            let list = cols.iter().map(|c| format!("`{c}`")).collect::<Vec<_>>().join(", ");
            let marks = vec!["?"; cols.len()].join(", ");
            let upd = cols.iter().map(|c| format!("`{c}` = VALUES(`{c}`)")).collect::<Vec<_>>().join(", ");
            let sql = format!("INSERT INTO `{}` ({list}) VALUES ({marks}) ON DUPLICATE KEY UPDATE {upd}", t.name);
            let mut q = sqlx::query(&sql);
            for c in &cols { q = bind_maria(q, &row[c.as_str()]); }
            q.execute(maria).await.map_err(Ok)?;
        }
        "row_delete" => {
            let key = p["key"].as_object().ok_or_else(|| Err("key が ありません".to_string()))?;
            let cond = t.pk.iter().map(|c| format!("`{c}` = ?")).collect::<Vec<_>>().join(" AND ");
            let sql = format!("DELETE FROM `{}` WHERE {cond}", t.name);
            let mut q = sqlx::query(&sql);
            for c in &t.pk { q = bind_maria(q, key.get(c).unwrap_or(&Value::Null)); }
            q.execute(maria).await.map_err(Ok)?;
        }
        _ => return Err(Err(format!("知らない 変更です：{op}"))),
    }
    Ok(())
}

/// もらう ①：MariaDB から その人の 行を 読む（送る テーブル ぜんぶ）。MariaDB に テーブルが ない ものは とばす
pub type Pulled = Vec<(AppTable, Vec<Vec<Option<String>>>)>;
pub async fn fetch(maria: &MySqlPool, user_id: &str) -> Result<Pulled, sqlx::Error> {
    let mut out = vec![];
    for t in sync_tables() {
        let cols = t.columns.iter().map(|c| format!("CAST(`{c}` AS CHAR) AS `{c}`")).collect::<Vec<_>>().join(", ");
        let r = sqlx::query(&format!("SELECT {cols} FROM `{}` WHERE user_id = ?", t.name)).bind(user_id).fetch_all(maria).await;
        match r {
            Ok(rows) => {
                let data = rows.iter().map(|r| (0..t.columns.len()).map(|i| r.try_get::<Option<String>, _>(i).ok().flatten()).collect()).collect();
                out.push((t, data));
            }
            Err(e) if crate::sync::is_conn_err(&e) => return Err(e),
            Err(e) => println!("[同期] {} を MariaDB から もらえませんでした（MariaDB に 同じ テーブルが ありますか？）：{e}", t.name),
        }
    }
    Ok(out)
}

/// もらう ②：SQLite の その人の 行を 入れかえる（sync.rs の pull_user の トランザクションの 中。pulling の あいだなので トリガーは 動かない）
pub async fn replace(tx: &mut sqlx::SqliteConnection, user_id: &str, data: &Pulled) -> Result<(), sqlx::Error> {
    for (t, rows) in data {
        sqlx::query(&format!("DELETE FROM \"{}\" WHERE user_id = ?", t.name)).bind(user_id).execute(&mut *tx).await?;
        let list = t.columns.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
        let marks = vec!["?"; t.columns.len()].join(", ");
        let sql = format!("INSERT OR REPLACE INTO \"{}\" ({list}) VALUES ({marks})", t.name);
        for r in rows {
            let mut q = sqlx::query(&sql);
            for v in r { q = q.bind(v.clone()); }
            q.execute(&mut *tx).await?;
        }
    }
    Ok(())
}

// ───────── テスト（cargo test。アプリには 入らない） ─────────
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split() {
        let s = "-- @sync\nCREATE TABLE IF NOT EXISTS quiz_a (id TEXT, note TEXT DEFAULT 'a;b'); -- x;y\n\
                 CREATE TRIGGER quiz_t AFTER INSERT ON quiz_a BEGIN UPDATE quiz_a SET note = 'z'; END;\nALTER TABLE quiz_a ADD COLUMN n INTEGER;";
        let v = split_statements(s);
        assert_eq!(v.len(), 3, "{v:?}");
        assert!(v[0].starts_with("-- @sync"));
        assert!(v[1].contains("END"));
        assert_eq!(ddl_targets(&v[0]), vec!["quiz_a"]);
        assert_eq!(ddl_targets(&v[1]), vec!["quiz_a", "quiz_t"]);
        assert_eq!(ddl_targets(&v[2]), vec!["quiz_a"]);
        assert_eq!(ddl_targets("DROP TABLE quiz_a"), vec![""]);
    }

    #[test]
    fn guard() {
        let r = |s: &str| check_sql("quiz", s, Kind::Read);
        let w = |s: &str| check_sql("quiz", s, Kind::Write);
        assert!(r("SELECT * FROM quiz_score WHERE user_id = ?").is_ok());
        assert!(r("select a.x from quiz_a a join quiz_b b on a.id = b.id, quiz_c c").is_ok());
        assert!(r("WITH t AS (SELECT * FROM quiz_a) SELECT * FROM t").is_ok());
        assert!(r("SELECT * FROM quiz_a, json_each(quiz_a.tags)").is_ok());
        assert!(r("SELECT * FROM (SELECT * FROM quiz_a) x").is_ok());
        assert!(r("SELECT 'FROM core_user' AS x FROM quiz_a").is_ok());   // 文字の 中は 見ない
        assert!(r("SELECT * FROM core_user").unwrap_err().contains("quiz_"));
        assert!(r("SELECT * FROM quiz_a JOIN zukan_b ON 1").unwrap_err().contains("zukan_b"));
        assert!(r("SELECT * FROM quiz_a, core_user u").unwrap_err().contains("core_user"));
        assert!(r("SELECT * FROM \"core_user\"").is_err());
        assert!(r("SELECT * FROM main.quiz_a").is_err());
        assert!(r("DELETE FROM quiz_a").is_err());
        assert!(r("SELECT 1; DELETE FROM quiz_a").unwrap_err().contains("1 つ"));
        assert!(w("INSERT INTO quiz_a (x) VALUES (?)").is_ok());
        assert!(w("INSERT OR REPLACE INTO quiz_a (x) VALUES (?)").is_ok());
        assert!(w("UPDATE quiz_a SET x = 1 WHERE id IN (SELECT id FROM quiz_b)").is_ok());
        assert!(w("UPDATE OR IGNORE quiz_a SET x = 1").is_ok());
        assert!(w("DELETE FROM quiz_a WHERE id = ?;").is_ok());
        assert!(w("INSERT INTO records_usage_time VALUES (1)").is_err());
        assert!(w("DROP TABLE quiz_a").unwrap_err().contains("消す"));
        assert!(w("CREATE TABLE quiz_x (a)").unwrap_err().contains("sqlite.sql"));
        assert!(w("SELECT 1").is_err());
        assert!(w("PRAGMA writable_schema = 1").is_err());
        assert!(w("ATTACH 'x.db' AS y").is_err());
    }
}
