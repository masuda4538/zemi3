# IT情報収集アプリ（Tauri + rust/main.rs 構成）

## 構成ルール対応済み
- `rust/main.rs`: `#[tauri::command]` と `crate::commands![fetch_news, fetch_ai_summary]` を登録する窓口
- `rust/news.rs`: `.env` 読み込みと GNews API / AI API 呼び出し（標準ライブラリ＋OS標準 `curl` のみ使用、追加クレート不要）
- `src-tauri` / `tauri.conf.json` / `Cargo.toml` / `tauri::Builder` / `window.__TAURI__` は一切使用していません
- JS からは `await app.invoke("fetch_news", { region })` で呼び出します

## 使い方
1. アプリフォルダ直下の `.env` に `GNEWS_API_KEY=あなたのAPIキー` を記入します。
2. `npm run tauri dev` で起動します（自動で `rust/main.rs` が組み込まれます）。
