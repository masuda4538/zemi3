use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// アプリフォルダ直下・プロジェクトルート・実行ディレクトリから .env を探して読み込む
fn load_env_map() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let mut candidates: Vec<PathBuf> = Vec::new();

    // 1. このソースファイル (rust/news.rs) から見たアプリフォルダ直下の .env
    if let Some(app_dir) = Path::new(file!()).parent().and_then(|p| p.parent()) {
        candidates.push(app_dir.join(".env"));
    }

    // 2. カレントディレクトリと親ディレクトリの .env
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join(".env"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join(".env"));
        }
        // src-tauri から見た場合に備えてアプリ相対パスも探索
        if let Some(app_rel) = Path::new(file!()).parent().and_then(|p| p.parent()) {
            candidates.push(cwd.join(app_rel).join(".env"));
            if let Some(parent) = cwd.parent() {
                candidates.push(parent.join(app_rel).join(".env"));
            }
        }
    }

    // 3. 実行ファイルの隣
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(".env"));
        }
    }

    for path in candidates {
        if let Ok(content) = fs::read_to_string(&path) {
            for line in content.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = trimmed.split_once('=') {
                    let key = k.trim().to_string();
                    let mut val = v.trim().to_string();
                    if (val.starts_with('"') && val.ends_with('"'))
                        || (val.starts_with('\'') && val.ends_with('\''))
                    {
                        if val.len() >= 2 {
                            val = val[1..val.len() - 1].to_string();
                        }
                    }
                    map.entry(key).or_insert(val);
                }
            }
            break;
        }
    }
    map
}

fn get_env_value(env_map: &HashMap<String, String>, key: &str) -> String {
    if let Ok(v) = std::env::var(key) {
        if !v.is_empty() {
            return v;
        }
    }
    env_map.get(key).cloned().unwrap_or_default()
}

pub fn fetch_gnews(region: &str) -> Result<String, String> {
    let env_map = load_env_map();
    let api_key = get_env_value(&env_map, "GNEWS_API_KEY");
    if api_key.is_empty() || api_key == "APIキーを入力" {
        return Err("GNEWS_API_KEY_NOT_SET".to_string());
    }

    let url = if region == "global" {
        format!(
            "https://gnews.io/api/v4/top-headlines?category=technology&lang=en&max=10&apikey={}",
            api_key
        )
    } else {
        format!(
            "https://gnews.io/api/v4/top-headlines?category=technology&lang=ja&country=jp&max=10&apikey={}",
            api_key
        )
    };

    let output = Command::new("curl")
        .args(["-sS", "--fail-with-body", &url])
        .output()
        .map_err(|e| format!("curl 実行エラー: {}", e))?;

    let body = String::from_utf8_lossy(&output.stdout).to_string();
    if !output.status.success() {
        let err_msg = String::from_utf8_lossy(&output.stderr);
        return Err(format!("GNews API エラー: {} {}", body, err_msg).trim().to_string());
    }

    Ok(body)
}

pub fn fetch_ai_summary(prompt: &str) -> Result<String, String> {
    let env_map = load_env_map();
    let ai_key = get_env_value(&env_map, "AI_API_KEY");
    if ai_key.is_empty() || ai_key == "APIキーを入力" {
        return Ok(r#"{"mode":"local_fallback"}"#.to_string());
    }

    let endpoint = {
        let ep = get_env_value(&env_map, "AI_ENDPOINT");
        if ep.is_empty() {
            "https://api.example.com/v1/chat/completions".to_string()
        } else {
            ep
        }
    };

    let escaped_prompt = prompt
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "");
    let json_body = format!(r#"{{"prompt":"{}"}}"#, escaped_prompt);

    let output = Command::new("curl")
        .args([
            "-sS",
            "-X",
            "POST",
            "-H",
            "Content-Type: application/json",
            "-H",
            &format!("Authorization: Bearer {}", ai_key),
            "-d",
            &json_body,
            &endpoint,
        ])
        .output()
        .map_err(|e| format!("AI API 実行エラー: {}", e))?;

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

pub fn open_url_in_browser(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("無効なURLです".to_string());
    }
    if trimmed.contains('"') || trimmed.contains('\n') || trimmed.contains('\r') {
        return Err("URLに不正な文字が含まれています".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|e| format!("ブラウザ起動エラー: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("ブラウザ起動エラー: {}", e))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("ブラウザ起動エラー: {}", e))?;
    }

    Ok(())
}
