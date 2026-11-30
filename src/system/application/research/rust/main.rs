// ファイルをつなぐ（このフォルダーに .rs を作ったら、ここに  mod ファイル名;  を足す）
mod news;

/// 動くかどうか 確かめる用（いらなくなったら 消してよい。消したら 下の commands! からも 消す）
///   JS：await app.invoke("ping")   →  "情報収集の Rust が動いています"
#[tauri::command]
fn ping() -> String {
    "情報収集の Rust が動いています".into()
}

/// GNews API からニュースを取得する
///   JS：await app.invoke("fetch_news", { region: "jp" })
#[tauri::command]
fn fetch_news(region: String) -> Result<String, String> {
    news::fetch_gnews(&region)
}

/// AI要約用エンドポイントへリクエストを送る（未設定時はローカルフォールバック）
///   JS：await app.invoke("fetch_ai_summary", { prompt: "..." })
#[tauri::command]
fn fetch_ai_summary(prompt: String) -> Result<String, String> {
    news::fetch_ai_summary(&prompt)
}

/// 外部ブラウザで元記事URLを開く
///   JS：await app.invoke("open_external_url", { url: "https://..." })
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    news::open_url_in_browser(&url)
}

// ★ JS から呼べるようにする関数を、ここに並べる（カンマで区切る）
crate::commands![ping, fetch_news, fetch_ai_summary, open_external_url];
