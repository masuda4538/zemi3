use serde::{Deserialize, Serialize};
use serde_json::json;
use std::fs;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::task::{Context, Poll, Waker};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const OLLAMA_BASE_URL: &str = "http://127.0.0.1:11434";
const DEFAULT_MODEL_NAME: &str = "gemma3:4b";

static ACTIVE_MODEL_NAME: OnceLock<Mutex<String>> = OnceLock::new();
static ACTIVE_MODEL_LOADED: AtomicBool = AtomicBool::new(false);
static GGUF_REGISTER_BUSY: AtomicBool = AtomicBool::new(false);
static AI_CANCEL_EPOCH: AtomicU64 = AtomicU64::new(0);
static AI_CANCEL_WAKERS: OnceLock<Mutex<Vec<Waker>>> = OnceLock::new();

fn ai_cancel_wakers() -> &'static Mutex<Vec<Waker>> {
    AI_CANCEL_WAKERS.get_or_init(|| Mutex::new(Vec::new()))
}

/// 実行中の AI 推論（ヒント・チャット・採点）のキャンセル世代を返す
fn current_ai_cancel_epoch() -> u64 {
    AI_CANCEL_EPOCH.load(Ordering::SeqCst)
}

/// ページ移動時などに進行中のローカル AI リクエストを即座に中断する
#[tauri::command]
pub fn cancel_ai_execution() -> u64 {
    let next = AI_CANCEL_EPOCH.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
    if let Ok(mut wakers) = ai_cancel_wakers().lock() {
        for w in std::mem::take(&mut *wakers) {
            w.wake();
        }
    }
    next
}

struct CancellableAiFuture<T> {
    epoch: u64,
    inner: Pin<Box<dyn Future<Output = T> + Send>>,
}

impl<T> Future for CancellableAiFuture<T> {
    type Output = Result<T, ()>;

    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        if AI_CANCEL_EPOCH.load(Ordering::SeqCst) != self.epoch {
            return Poll::Ready(Err(()));
        }
        if let Poll::Ready(val) = self.inner.as_mut().poll(cx) {
            return Poll::Ready(Ok(val));
        }
        if let Ok(mut wakers) = ai_cancel_wakers().lock() {
            if !wakers.iter().any(|w| w.will_wake(cx.waker())) {
                wakers.push(cx.waker().clone());
            }
        }
        if AI_CANCEL_EPOCH.load(Ordering::SeqCst) != self.epoch {
            return Poll::Ready(Err(()));
        }
        Poll::Pending
    }
}

async fn run_cancellable_ai_future<F, T>(epoch: u64, fut: F) -> Result<T, ()>
where
    F: Future<Output = T> + Send + 'static,
{
    CancellableAiFuture {
        epoch,
        inner: Box::pin(fut),
    }
    .await
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AiStreamChunkPayload {
    stream_id: String,
    kind: String,
    text: String,
    done: bool,
}

/// Ollama の `/api/generate` を `stream: true` で受信し、チャンクごとにフロントへ配信する
async fn stream_ollama_generate<R: Runtime>(
    app: AppHandle<R>,
    client: reqwest::Client,
    url: String,
    body: serde_json::Value,
    stream_id: Option<String>,
    kind: &'static str,
) -> Option<String> {
    let mut resp = client.post(&url).json(&body).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let mut buf = String::new();
    let mut full = String::new();
    while let Ok(Some(bytes)) = resp.chunk().await {
        buf.push_str(&String::from_utf8_lossy(&bytes));
        while let Some(nl_pos) = buf.find('\n') {
            let line = buf[..nl_pos].trim().to_string();
            buf.drain(..=nl_pos);
            if line.is_empty() {
                continue;
            }
            if let Ok(parsed) = serde_json::from_str::<OllamaResp>(&line) {
                if let Some(delta) = parsed.response {
                    if !delta.is_empty() {
                        full.push_str(&delta);
                        if let Some(ref sid) = stream_id {
                            let _ = app.emit(
                                "ai-stream-chunk",
                                AiStreamChunkPayload {
                                    stream_id: sid.clone(),
                                    kind: kind.to_string(),
                                    text: full.clone(),
                                    done: false,
                                },
                            );
                        }
                    }
                }
            }
        }
    }
    if !buf.trim().is_empty() {
        if let Ok(parsed) = serde_json::from_str::<OllamaResp>(buf.trim()) {
            if let Some(delta) = parsed.response {
                full.push_str(&delta);
            }
        }
    }
    if full.trim().is_empty() {
        None
    } else {
        Some(full)
    }
}

fn active_model_slot() -> &'static Mutex<String> {
    ACTIVE_MODEL_NAME.get_or_init(|| Mutex::new(DEFAULT_MODEL_NAME.to_string()))
}

pub fn get_active_model_name() -> String {
    active_model_slot()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| DEFAULT_MODEL_NAME.to_string())
}

fn set_active_model_name_in_memory(model_name: &str) {
    let trimmed = model_name.trim();
    if trimmed.is_empty() {
        return;
    }
    if let Ok(mut g) = active_model_slot().lock() {
        *g = trimmed.to_string();
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ActiveModelConfig {
    model_name: String,
    gguf_file: Option<String>,
}

/// 専用モデルフォルダ（models/）のパスを解決して返す
/// - 開発環境で `src/system/application/programming/models` が存在する場合はそこを優先利用
/// - それ以外（配布環境など）は `app_data_dir/models` を自動作成して利用
fn get_models_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    if let Some(repo_root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        let dev_models_dir = repo_root
            .join("src")
            .join("system")
            .join("application")
            .join("programming")
            .join("models");
        if dev_models_dir.exists() && dev_models_dir.is_dir() {
            return Ok(dev_models_dir);
        }
    }

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

/// アクティブモデル設定（codelab_active_model.json）の保存先を返す
/// - Tauri dev の `additionalWatchFolders`（`src/system/application`）配下へ書き込むと
///   ファイル監視が発火してアプリが強制終了・再起動してしまうため、必ず `app_data_dir` 配下へ保存する
fn get_active_model_config_path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("アプリデータフォルダの取得に失敗しました: {}", e))?;
    if !base.exists() {
        fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    }
    Ok(base.join("codelab_active_model.json"))
}

fn ensure_active_model_loaded<R: Runtime>(app: &AppHandle<R>) {
    if ACTIVE_MODEL_LOADED.load(Ordering::SeqCst) {
        return;
    }
    ACTIVE_MODEL_LOADED.store(true, Ordering::SeqCst);

    // 1. 正規保存先（app_data_dir/codelab_active_model.json）を優先読込
    if let Ok(cfg_path) = get_active_model_config_path(app) {
        if let Ok(raw) = fs::read_to_string(&cfg_path) {
            if let Ok(cfg) = serde_json::from_str::<ActiveModelConfig>(&raw) {
                if !cfg.model_name.trim().is_empty() {
                    set_active_model_name_in_memory(&cfg.model_name);
                    return;
                }
            }
        }
    }

    // 2. 旧保存先（models/active_model.json）からの読み取り専用フォールバック
    if let Ok(dir) = get_models_root(app) {
        let legacy_path = dir.join("active_model.json");
        if let Ok(raw) = fs::read_to_string(&legacy_path) {
            if let Ok(cfg) = serde_json::from_str::<ActiveModelConfig>(&raw) {
                if !cfg.model_name.trim().is_empty() {
                    set_active_model_name_in_memory(&cfg.model_name);
                }
            }
        }
    }
}

fn persist_active_model_config<R: Runtime>(
    app: &AppHandle<R>,
    model_name: &str,
    gguf_file: Option<&str>,
) -> Result<(), String> {
    let cfg_path = get_active_model_config_path(app)?;
    let cfg = ActiveModelConfig {
        model_name: model_name.trim().to_string(),
        gguf_file: gguf_file.map(|s| s.to_string()),
    };
    let json_text = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(&cfg_path, json_text).map_err(|e| e.to_string())?;
    set_active_model_name_in_memory(&cfg.model_name);
    ACTIVE_MODEL_LOADED.store(true, Ordering::SeqCst);
    Ok(())
}

/// GGUF ファイル名から安全な Ollama モデル名を生成する（例: my_ft_gemma.gguf -> codelab-my-ft-gemma）
pub fn gguf_filename_to_ollama_model_name(file_name: &str) -> String {
    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("custom");
    let mut slug = String::new();
    let mut prev_dash = false;
    for ch in stem.chars() {
        let lc = ch.to_ascii_lowercase();
        if lc.is_ascii_alphanumeric() {
            slug.push(lc);
            prev_dash = false;
        } else if !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }
    let slug = slug.trim_matches('-');
    let body = if slug.is_empty() { "custom" } else { slug };
    let truncated: String = body.chars().take(48).collect();
    format!("codelab-{}", truncated.trim_end_matches('-'))
}

/// GGUF ファイル登録用の Modelfile 内容を生成する（カスタム Modelfile があれば FROM 行を置換して尊重する）
/// - Ollama は FROM 行にダブルクォートがあると Windows 環境で失敗することがあるため、クォートなしで安全に出力する
/// - `\\?\` の Windows 拡張パスプレフィックスも自動で取り除く
pub fn build_modelfile_content(gguf_path: &Path, custom_template: Option<&str>) -> String {
    let raw_str = gguf_path.to_string_lossy().replace('\\', "/");
    let clean_path = raw_str.strip_prefix("//?/").unwrap_or(&raw_str);
    let from_line = format!("FROM {}", clean_path);

    if let Some(tpl) = custom_template {
        let trimmed = tpl.trim();
        if !trimmed.is_empty() {
            let mut has_from = false;
            let mut out_lines: Vec<String> = Vec::new();
            for line in trimmed.lines() {
                if line.trim_start().to_ascii_uppercase().starts_with("FROM ") {
                    if !has_from {
                        out_lines.push(from_line.clone());
                        has_from = true;
                    }
                } else {
                    out_lines.push(line.to_string());
                }
            }
            if !has_from {
                out_lines.insert(0, from_line);
            }
            return out_lines.join("\n") + "\n";
        }
    }

    format!(
        "{}\nPARAMETER temperature 0.3\nPARAMETER num_ctx 4096\n",
        from_line
    )
}

fn resolve_ollama_binary() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let candidate = PathBuf::from(local_app_data)
                .join("Programs")
                .join("Ollama")
                .join("ollama.exe");
            if candidate.exists() {
                return candidate;
            }
        }
        if let Ok(program_files) = std::env::var("ProgramFiles") {
            let candidate = PathBuf::from(program_files)
                .join("Ollama")
                .join("ollama.exe");
            if candidate.exists() {
                return candidate;
            }
        }
    }
    PathBuf::from("ollama")
}

fn normalize_gguf_filename(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("不正なモデルファイル名です。".to_string());
    }
    if !trimmed.to_ascii_lowercase().ends_with(".gguf") {
        return Err("拡張子が .gguf のファイルを指定してください。".to_string());
    }
    Ok(trimmed.to_string())
}

fn normalize_ollama_model_tag(name: &str) -> String {
    let lc = name.trim().to_ascii_lowercase();
    lc.strip_suffix(":latest").unwrap_or(&lc).to_string()
}

pub fn ollama_model_matches(a: &str, b: &str) -> bool {
    let na = normalize_ollama_model_tag(a);
    let nb = normalize_ollama_model_tag(b);
    !na.is_empty() && na == nb
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LocalGgufModelEntry {
    pub file_name: String,
    pub size_bytes: u64,
    pub ollama_model_name: String,
    pub is_registered: bool,
    pub is_active: bool,
    pub has_custom_modelfile: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelsOverview {
    pub models_dir: String,
    pub active_model_name: String,
    pub default_model_name: String,
    pub ollama_running: bool,
    pub gguf_models: Vec<LocalGgufModelEntry>,
    pub installed_ollama_models: Vec<String>,
}

async fn fetch_installed_ollama_models() -> (bool, Vec<String>) {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
    {
        Ok(c) => c,
        Err(_) => return (false, vec![]),
    };

    let url = format!("{}/api/tags", OLLAMA_BASE_URL);
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<OllamaTagsResp>().await {
            Ok(data) => {
                let names = data
                    .models
                    .unwrap_or_default()
                    .into_iter()
                    .map(|m| m.name)
                    .collect();
                (true, names)
            }
            Err(_) => (true, vec![]),
        },
        _ => (false, vec![]),
    }
}

/// 専用モデルフォルダ（models/）のパスを取得する
#[tauri::command]
pub fn get_ai_models_dir<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let dir = get_models_root(&app)?;
    Ok(dir.to_string_lossy().to_string())
}

/// 専用モデルフォルダ（models/）を OS のファイルマネージャで開く
#[tauri::command]
pub fn open_ai_models_dir<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let dir = get_models_root(&app)?;
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("フォルダを開けませんでした: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("フォルダを開けませんでした: {}", e))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("フォルダを開けませんでした: {}", e))?;
    }
    Ok(dir.to_string_lossy().to_string())
}

/// 専用モデルフォルダ内の .gguf ファイル一覧と現在のアクティブモデル状態を返す
#[tauri::command]
pub async fn list_local_gguf_models<R: Runtime>(
    app: AppHandle<R>,
) -> Result<LocalModelsOverview, String> {
    ensure_active_model_loaded(&app);
    let dir = get_models_root(&app)?;
    let (ollama_running, installed) = fetch_installed_ollama_models().await;
    let active_model = get_active_model_name();
    let has_common_modelfile = dir.join("Modelfile").is_file();

    let mut gguf_models: Vec<LocalGgufModelEntry> = Vec::new();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if !file_name.to_ascii_lowercase().ends_with(".gguf") {
                continue;
            }
            let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let ollama_model_name = gguf_filename_to_ollama_model_name(file_name);
            let is_registered = installed
                .iter()
                .any(|m| ollama_model_matches(m, &ollama_model_name));
            let is_active = ollama_model_matches(&active_model, &ollama_model_name);
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            let has_specific_modelfile = !stem.is_empty()
                && dir.join(format!("{}.Modelfile", stem)).is_file();

            gguf_models.push(LocalGgufModelEntry {
                file_name: file_name.to_string(),
                size_bytes,
                ollama_model_name,
                is_registered,
                is_active,
                has_custom_modelfile: has_specific_modelfile || has_common_modelfile,
            });
        }
    }
    gguf_models.sort_by(|a, b| a.file_name.cmp(&b.file_name));

    Ok(LocalModelsOverview {
        models_dir: dir.to_string_lossy().to_string(),
        active_model_name: active_model,
        default_model_name: DEFAULT_MODEL_NAME.to_string(),
        ollama_running,
        gguf_models,
        installed_ollama_models: installed,
    })
}

fn run_ollama_create_once(
    models_dir: &Path,
    model_name: &str,
    modelfile_path: &Path,
) -> Result<std::process::Output, String> {
    let bin = resolve_ollama_binary();
    let mut cmd = Command::new(&bin);
    cmd.current_dir(models_dir)
        .arg("create")
        .arg(model_name)
        .arg("-f")
        .arg(modelfile_path);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.output() {
        Ok(out) => Ok(out),
        Err(_) => {
            let mut fallback_cmd = Command::new("ollama");
            fallback_cmd
                .current_dir(models_dir)
                .arg("create")
                .arg(model_name)
                .arg("-f")
                .arg(modelfile_path);
            #[cfg(target_os = "windows")]
            fallback_cmd.creation_flags(CREATE_NO_WINDOW);
            fallback_cmd.output().map_err(|e| {
                format!(
                    "ollama コマンドを実行できませんでした（Ollama がインストール・起動されているか確認してください）: {}",
                    e
                )
            })
        }
    }
}

/// 指定した .gguf ファイルを Modelfile 経由でローカル Ollama に登録し、アクティブモデルとして即座に切り替える
/// - 相対パス (`FROM ./ファイル名.gguf`) を優先し、万一失敗した場合は絶対パスで自動リトライする
/// - 同時登録による競合を防ぐ排他ロック付き
#[tauri::command]
pub async fn register_and_use_gguf_model<R: Runtime>(
    app: AppHandle<R>,
    file_name: String,
    custom_model_name: Option<String>,
) -> Result<LocalModelsOverview, String> {
    if GGUF_REGISTER_BUSY
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("別のモデルの登録処理を実行中です。完了してからもう一度お試しください。".to_string());
    }

    struct BusyResetGuard;
    impl Drop for BusyResetGuard {
        fn drop(&mut self) {
            GGUF_REGISTER_BUSY.store(false, Ordering::SeqCst);
        }
    }
    let _busy_guard = BusyResetGuard;

    let normalized_file = normalize_gguf_filename(&file_name)?;
    let dir = get_models_root(&app)?;
    let gguf_path = dir.join(&normalized_file);
    if !gguf_path.exists() || !gguf_path.is_file() {
        return Err(format!(
            "モデルファイル '{}' が見つかりません。",
            normalized_file
        ));
    }

    // 登録前に Ollama サーバーが起動しているか確認
    let (ollama_running, _) = fetch_installed_ollama_models().await;
    if !ollama_running {
        return Err(
            "ローカルの Ollama が起動していません。Ollama を起動してから「登録して使う」を押してください。"
                .to_string(),
        );
    }

    let model_name = custom_model_name
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| {
            !s.is_empty()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == ':' || c == '.')
        })
        .unwrap_or_else(|| gguf_filename_to_ollama_model_name(&normalized_file));

    // カスタム Modelfile が置かれていれば優先読込
    let stem = gguf_path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let custom_tpl = if !stem.is_empty() && dir.join(format!("{}.Modelfile", stem)).is_file() {
        fs::read_to_string(dir.join(format!("{}.Modelfile", stem))).ok()
    } else if dir.join("Modelfile").is_file() {
        fs::read_to_string(dir.join("Modelfile")).ok()
    } else {
        None
    };

    // 一時 Modelfile は Tauri dev の監視対象（src/system/application）外の OS 一時フォルダへ作成する
    // （models/ 配下に作成・削除すると additionalWatchFolders が発火してアプリが強制終了・再起動するため）
    let unique_ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let tmp_modelfile_name = format!("codelab_modelfile_{}.Modelfile", unique_ts);
    let tmp_modelfile_path = std::env::temp_dir().join(&tmp_modelfile_name);

    // 1回目：スラッシュ区切り絶対パス（クォートなし）で登録
    let modelfile_abs_slash = build_modelfile_content(&gguf_path, custom_tpl.as_deref());
    // 2回目：万一失敗した場合はクォート付き絶対パス（空白を含むパス対策）で自動リトライ
    let raw_abs = gguf_path.to_string_lossy().replace('\\', "/");
    let clean_abs = raw_abs.strip_prefix("//?/").unwrap_or(&raw_abs);
    let modelfile_abs_quoted = modelfile_abs_slash.replacen(
        &format!("FROM {}", clean_abs),
        &format!("FROM \"{}\"", clean_abs),
        1,
    );

    let dir_for_cmd = dir.clone();
    let model_name_for_cmd = model_name.clone();
    let tmp_path_for_cmd = tmp_modelfile_path.clone();

    let cmd_result = tauri::async_runtime::spawn_blocking(move || -> Result<std::process::Output, String> {
        fs::write(&tmp_path_for_cmd, &modelfile_abs_slash)
            .map_err(|e| format!("一時 Modelfile の作成に失敗しました: {}", e))?;

        let first = run_ollama_create_once(&dir_for_cmd, &model_name_for_cmd, &tmp_path_for_cmd)?;
        if first.status.success() {
            return Ok(first);
        }

        // 2回目：空白含有パス等の対策としてクォート付き絶対パスで自動リトライ
        fs::write(&tmp_path_for_cmd, &modelfile_abs_quoted)
            .map_err(|e| format!("一時 Modelfile（再試行）の作成に失敗しました: {}", e))?;
        run_ollama_create_once(&dir_for_cmd, &model_name_for_cmd, &tmp_path_for_cmd)
    })
    .await
    .map_err(|e| format!("モデル登録スレッドエラー: {}", e))?;

    let _ = fs::remove_file(&tmp_modelfile_path);

    let output = cmd_result?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        return Err(format!(
            "GGUF モデルの登録に失敗しました（GGUF形式が Ollama 非対応、またはディスク容量不足・Ollama未応答の可能性があります）:\n{}",
            detail
        ));
    }

    // 登録直後に Ollama の /api/tags に確実に反映されたか検証
    let (_, installed_after) = fetch_installed_ollama_models().await;
    if !installed_after
        .iter()
        .any(|m| ollama_model_matches(m, &model_name))
    {
        return Err(format!(
            "ollama create は終了しましたが、モデル '{}' が一覧に反映されませんでした。もう一度お試しください。",
            model_name
        ));
    }

    persist_active_model_config(&app, &model_name, Some(&normalized_file))?;
    list_local_gguf_models(app).await
}

/// アクティブなローカル AI モデルを指定モデル名（カスタム GGUF 登録名または標準モデル）へ切り替える
#[tauri::command]
pub async fn select_active_ai_model<R: Runtime>(
    app: AppHandle<R>,
    model_name: String,
) -> Result<LocalModelsOverview, String> {
    let trimmed = model_name.trim();
    if trimmed.is_empty() {
        return Err("モデル名を指定してください。".to_string());
    }
    persist_active_model_config(&app, trimmed, None)?;
    list_local_gguf_models(app).await
}

/// AI モデルオンデマンド取得の進捗状態
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiDownloadProgress {
    /// "idle" / "downloading" / "completed" / "cancelled" / "error"
    pub state: String,
    pub model_name: String,
    pub status_text: String,
    pub completed_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
    pub error_message: Option<String>,
}

impl Default for AiDownloadProgress {
    fn default() -> Self {
        Self {
            state: "idle".to_string(),
            model_name: DEFAULT_MODEL_NAME.to_string(),
            status_text: "待機中".to_string(),
            completed_bytes: 0,
            total_bytes: 0,
            percent: 0.0,
            error_message: None,
        }
    }
}

#[derive(Deserialize)]
struct OllamaPullEvent {
    status: Option<String>,
    completed: Option<u64>,
    total: Option<u64>,
    error: Option<String>,
}

static AI_DOWNLOAD_PROGRESS: OnceLock<Mutex<AiDownloadProgress>> = OnceLock::new();
static AI_DOWNLOAD_CANCEL: OnceLock<Arc<AtomicBool>> = OnceLock::new();

fn download_progress_slot() -> &'static Mutex<AiDownloadProgress> {
    AI_DOWNLOAD_PROGRESS.get_or_init(|| Mutex::new(AiDownloadProgress::default()))
}

fn download_cancel_flag() -> &'static Arc<AtomicBool> {
    AI_DOWNLOAD_CANCEL.get_or_init(|| Arc::new(AtomicBool::new(false)))
}

fn snapshot_download_progress() -> AiDownloadProgress {
    download_progress_slot()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

fn update_download_progress<F: FnOnce(&mut AiDownloadProgress)>(f: F) {
    if let Ok(mut g) = download_progress_slot().lock() {
        f(&mut g);
    }
}

/// 現在の AI モデルダウンロード進捗を取得する
#[tauri::command]
pub fn get_ai_model_download_status() -> Result<AiDownloadProgress, String> {
    Ok(snapshot_download_progress())
}

/// 進行中の AI モデルダウンロードをキャンセルする（中断位置は Ollama 側キャッシュで再開可能）
#[tauri::command]
pub fn cancel_ai_model_download() -> Result<AiDownloadProgress, String> {
    download_cancel_flag().store(true, Ordering::SeqCst);
    update_download_progress(|p| {
        if p.state == "downloading" {
            p.state = "cancelled".to_string();
            p.status_text = "ダウンロードを中断しました（再試行で途中から再開できます）".to_string();
        }
    });
    Ok(snapshot_download_progress())
}

/// ローカル Ollama 経由で AI モデルのオンデマンド取得（プル）をバックグラウンド開始する
#[tauri::command]
pub async fn start_ai_model_download() -> Result<AiDownloadProgress, String> {
    {
        let current = snapshot_download_progress();
        if current.state == "downloading" {
            return Ok(current);
        }
    }

    let cancel_flag = Arc::clone(download_cancel_flag());
    cancel_flag.store(false, Ordering::SeqCst);

    update_download_progress(|p| {
        p.state = "downloading".to_string();
        p.model_name = DEFAULT_MODEL_NAME.to_string();
        p.status_text = "Ollama へダウンロードを要求しています...".to_string();
        p.completed_bytes = 0;
        p.total_bytes = 0;
        p.percent = 0.0;
        p.error_message = None;
    });

    tauri::async_runtime::spawn(async move {
        let client = match reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(3))
            .build()
        {
            Ok(c) => c,
            Err(e) => {
                update_download_progress(|p| {
                    p.state = "error".to_string();
                    p.status_text = "クライアントの初期化に失敗しました".to_string();
                    p.error_message = Some(e.to_string());
                });
                return;
            }
        };

        let url = format!("{}/api/pull", OLLAMA_BASE_URL);
        let body = json!({
            "name": DEFAULT_MODEL_NAME,
            "stream": true
        });

        let mut resp = match client.post(&url).json(&body).send().await {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                let code = r.status();
                update_download_progress(|p| {
                    p.state = "error".to_string();
                    p.status_text = "モデルの取得に失敗しました".to_string();
                    p.error_message = Some(format!(
                        "Ollama からエラー応答が返りました (HTTP {})。",
                        code
                    ));
                });
                return;
            }
            Err(_) => {
                update_download_progress(|p| {
                    p.state = "error".to_string();
                    p.status_text = "Ollama に接続できませんでした".to_string();
                    p.error_message = Some(
                        "Ollama が起動していないか、オフライン状態です。基本機能（編集・Python実行・機械的採点・保存）はそのまま利用できます。"
                            .to_string(),
                    );
                });
                return;
            }
        };

        let mut leftover = String::new();
        loop {
            if cancel_flag.load(Ordering::SeqCst) {
                update_download_progress(|p| {
                    p.state = "cancelled".to_string();
                    p.status_text = "ダウンロードを中断しました（再試行で途中から再開できます）".to_string();
                });
                return;
            }

            match resp.chunk().await {
                Ok(Some(bytes)) => {
                    leftover.push_str(&String::from_utf8_lossy(&bytes));
                    while let Some(pos) = leftover.find('\n') {
                        let line = leftover[..pos].trim().to_string();
                        leftover.drain(..=pos);
                        if line.is_empty() {
                            continue;
                        }
                        if let Ok(ev) = serde_json::from_str::<OllamaPullEvent>(&line) {
                            if let Some(err) = ev.error {
                                update_download_progress(|p| {
                                    p.state = "error".to_string();
                                    p.status_text = "ダウンロード中にエラーが発生しました".to_string();
                                    p.error_message = Some(err);
                                });
                                return;
                            }
                            update_download_progress(|p| {
                                if let Some(ref st) = ev.status {
                                    p.status_text = translate_pull_status(st);
                                }
                                if let Some(total) = ev.total {
                                    if total > 0 {
                                        p.total_bytes = total;
                                    }
                                }
                                if let Some(comp) = ev.completed {
                                    p.completed_bytes = comp;
                                }
                                if p.total_bytes > 0 {
                                    p.percent = ((p.completed_bytes as f64 / p.total_bytes as f64)
                                        * 100.0)
                                        .clamp(0.0, 100.0);
                                }
                                if ev.status.as_deref() == Some("success") {
                                    p.state = "completed".to_string();
                                    p.percent = 100.0;
                                    p.status_text = format!("{} の導入が完了しました！", DEFAULT_MODEL_NAME);
                                }
                            });
                        }
                    }
                }
                Ok(None) => {
                    update_download_progress(|p| {
                        if p.state == "downloading" {
                            p.state = "completed".to_string();
                            p.percent = 100.0;
                            p.status_text = format!("{} の導入が完了しました！", DEFAULT_MODEL_NAME);
                        }
                    });
                    return;
                }
                Err(e) => {
                    update_download_progress(|p| {
                        p.state = "error".to_string();
                        p.status_text = "通信が中断されました".to_string();
                        p.error_message = Some(format!(
                            "ネットワーク断またはディスク容量不足の可能性があります（詳細: {}）。再試行で途中から再開できます。",
                            e
                        ));
                    });
                    return;
                }
            }
        }
    });

    Ok(snapshot_download_progress())
}

fn translate_pull_status(raw: &str) -> String {
    if raw.contains("pulling manifest") {
        "モデル情報を確認しています...".to_string()
    } else if raw.contains("pulling") {
        "AIモデル本体をダウンロード中...".to_string()
    } else if raw.contains("verifying sha256") {
        "ファイル破損チェック（SHA-256検証）中...".to_string()
    } else if raw.contains("writing manifest") {
        "モデル情報を保存しています...".to_string()
    } else if raw.contains("success") {
        "モデルの導入が完了しました！".to_string()
    } else {
        raw.to_string()
    }
}

#[derive(Serialize)]
pub struct AiHintResult {
    pub hint: String,
    pub level: u8,
    pub source: String,        // "ollama" または "fallback"
    pub analysis_type: String, // "cross_file_error" / "error" / "logic"
}

#[derive(Serialize)]
pub struct AiStatusResult {
    pub running: bool,
    pub model_installed: bool,
    pub model_name: String,
    pub message: String,
}

#[derive(Deserialize)]
struct OllamaResp {
    response: Option<String>,
}

#[derive(Deserialize)]
struct OllamaTagsResp {
    models: Option<Vec<OllamaModelInfo>>,
}

#[derive(Deserialize)]
struct OllamaModelInfo {
    name: String,
}

#[tauri::command]
pub async fn check_ai_status<R: Runtime>(app: AppHandle<R>) -> Result<AiStatusResult, String> {
    ensure_active_model_loaded(&app);
    let active_model = get_active_model_name();
    let (running, installed) = fetch_installed_ollama_models().await;

    if running {
        let model_installed = installed
            .iter()
            .any(|m| ollama_model_matches(m, &active_model));

        if model_installed {
            Ok(AiStatusResult {
                running: true,
                model_installed: true,
                model_name: active_model.clone(),
                message: format!("AI稼働中 ({})", active_model),
            })
        } else {
            Ok(AiStatusResult {
                running: true,
                model_installed: false,
                model_name: active_model.clone(),
                message: format!("Ollama起動中 / {} 未導入", active_model),
            })
        }
    } else {
        Ok(AiStatusResult {
            running: false,
            model_installed: false,
            model_name: active_model,
            message: "AI未接続 (オフライン簡易ヒント)".to_string(),
        })
    }
}

fn add_line_numbers(code: &str) -> String {
    code.lines()
        .enumerate()
        .map(|(idx, line)| format!("{:>2} | {}", idx + 1, line))
        .collect::<Vec<_>>()
        .join("\n")
}

fn extract_error_line(err: &str) -> Option<usize> {
    let mut last_line = None;
    for part in err.split("line ") {
        let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
        if let Ok(n) = digits.parse::<usize>() {
            last_line = Some(n);
        }
    }
    last_line
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn ask_ai_hint<R: Runtime>(
    app: AppHandle<R>,
    user_code: String,
    task_prompt: String,
    hint_level: u8,
    error_message: Option<String>,
    is_kid_mode: Option<bool>,
    audience_mode: Option<String>,
    ruby_enabled: Option<bool>,
    caller_file: Option<String>,
    caller_line: Option<usize>,
    error_file: Option<String>,
    error_code: Option<String>,
    error_line: Option<usize>,
    scenario: Option<String>,
    actual_output: Option<String>,
    is_free_mode: Option<bool>,
    stream_id: Option<String>,
) -> Result<AiHintResult, String> {
    let locale = super::i18n::resolve_locale(audience_mode.as_deref(), is_kid_mode);
    let free_mode = is_free_mode.unwrap_or(false);
    let err_trimmed = error_message.unwrap_or_default().trim().to_string();
    let has_error = !err_trimmed.is_empty();
    let scenario_trimmed = scenario.unwrap_or_default().trim().to_string();
    let has_scenario = !scenario_trimmed.is_empty();
    let actual_out_trimmed = actual_output.unwrap_or_default().trim().to_string();

    let caller_name = caller_file
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "main.py".to_string());
    let err_file_name = error_file.filter(|s| !s.trim().is_empty());
    let err_file_code = error_code.filter(|s| !s.trim().is_empty());

    // 呼び出し元とは別のファイルでエラーが起き、両方のコードが揃っているか判定
    let is_cross_file = has_error
        && matches!(
            (&err_file_name, &err_file_code),
            (Some(ef), Some(_)) if ef != &caller_name
        );

    let analysis_type = if is_cross_file {
        "cross_file_error"
    } else if has_error {
        "error"
    } else if has_scenario {
        "scenario_review"
    } else if free_mode {
        "free_assist"
    } else {
        "logic"
    }
    .to_string();

    let numbered_caller = add_line_numbers(&user_code);

    let use_ruby = ruby_enabled.unwrap_or(locale != "adult");
    let tone_instruction = match (locale, use_ruby) {
        ("kid_low", true) => "小学校低学年（1〜3年生）にもわかるように、ひらがなを多く使ったとてもやさしい日本語で回答してください。難しい漢字を使うときは <ruby>漢字<rt>かんじ</rt></ruby> のようにふりがなを付け、専門用語は身近な言葉に言い換えてください。",
        ("kid_low", false) => "小学校低学年（1〜3年生）にもわかるように、ひらがなを多く使ったとてもやさしい日本語で回答してください。専門用語は身近な言葉に言い換え、ふりがなタグ（<ruby>）は付けないでください。",
        ("kid_high", true) => "小学校高学年（4〜6年生）向けに、幼児っぽくしすぎない親しみやすく丁寧な日本語で回答してください。基本の漢字はそのまま使い、小4以降・中学生レベルの難しい漢字や専門用語にだけ <ruby>漢字<rt>かんじ</rt></ruby> のようにふりがなを添えるか、わかりやすく言い換えてください。",
        ("kid_high", false) => "小学校高学年（4〜6年生）向けに、幼児っぽくしすぎない親しみやすく丁寧な日本語で回答してください。難しい専門用語はわかりやすく言い換え、ふりがなタグ（<ruby>）は付けないでください。",
        (_, true) => "プログラミング初学者向けに丁寧でわかりやすい標準の日本語で回答してください。難しい漢字や専門用語には <ruby>漢字<rt>かんじ</rt></ruby> のようにふりがなを添えてください。",
        (_, false) => "プログラミング初学者向けに丁寧でわかりやすい標準の日本語で回答してください。",
    };

    let scenario_block = if has_scenario {
        format!(
            "\n\n【ユーザーが作りたいシナリオ・目標（この狙いに沿って期待結果を予測し助言すること）】\n{}",
            scenario_trimmed
        )
    } else {
        String::new()
    };

    let prompt = if free_mode {
        // 自由制作モード：段階制限（ヒント1/3〜3/3）を設けず、制作パートナーとして実践的な手助け・改善案・修正コードを直接提供する
        let actual_display = if actual_out_trimmed.is_empty() {
            "(出力なし)"
        } else {
            actual_out_trimmed.as_str()
        };
        if is_cross_file {
            let ef = err_file_name.as_deref().unwrap_or("module.py");
            let ec = err_file_code.as_deref().unwrap_or("");
            let numbered_callee = add_line_numbers(ec);
            let relation_hint = match (caller_line, error_line) {
                (Some(cl), Some(el)) => format!(
                    "{} の {}行目 から呼び出された {} の {}行目 でエラーが発生しています。",
                    caller_name, cl, ef, el
                ),
                (None, Some(el)) => format!(
                    "{} から呼び出された {} の {}行目 でエラーが発生しています。",
                    caller_name, ef, el
                ),
                _ => format!("{} から呼び出された {} でエラーが発生しています。", caller_name, ef),
            };
            format!(
                "あなたは自由制作をサポートする開発パートナーAIです。{}\n\
                段階的にじらして教えるのではなく、ユーザーがスムーズに制作を進められるよう実践的に手助けしてください。\n\
                複数ファイル連携（import）で発生したエラーについて、①原因のわかりやすい説明 と ②どちらのファイルの何行目をどう直せばよいか（そのまま使える具体的なPythonコード例付き）を簡潔に教えてください。\n\n\
                【プロジェクト情報】\n{}\n{}{}\n\n\
                【呼び出し元コード: {}（行番号付き）】\n{}\n\n\
                【エラー発生先コード: {}（行番号付き）】\n{}\n\n\
                【発生したエラー内容】\n{}\n\n\
                【実践的な手助け・修正案】",
                tone_instruction,
                task_prompt,
                relation_hint,
                scenario_block,
                caller_name,
                numbered_caller,
                ef,
                numbered_callee,
                err_trimmed
            )
        } else if has_error {
            format!(
                "あなたは自由制作をサポートする開発パートナーAIです。{}\n\
                段階的にじらして教えるのではなく、ユーザーがすぐ解決して制作を続けられるように手助けしてください。\n\
                ①エラーの意味と原因箇所、②すぐ直せる具体的な修正後のPythonコード例、の2点をわかりやすく簡潔に提示してください。\n\n\
                【プロジェクト情報】\n{}{}\n\n\
                【ユーザーのコード: {}（行番号付き）】\n{}\n\n\
                【発生したエラー内容】\n{}\n\n\
                【実践的な手助け・修正案】",
                tone_instruction,
                task_prompt,
                scenario_block,
                caller_name,
                numbered_caller,
                err_trimmed
            )
        } else if has_scenario {
            format!(
                "あなたは自由制作をサポートする開発パートナーAIです。{}\n\
                段階ヒントではなく、ユーザーの「作りたいもの（シナリオ）」を形にするための実践的な手助けをしてください。\n\
                ①うまくできている点、②シナリオに近づけるための具体的な改善ポイント・次の実装ステップ、③すぐ取り入れられるPythonコード例、をわかりやすく簡潔に提案してください。\n\n\
                【プロジェクト情報】\n{}\n\n\
                【ユーザーが作りたいシナリオ・目標】\n{}\n\n\
                【ユーザーのコード: {}（行番号付き）】\n{}\n\n\
                【直近の実行結果】\n{}\n\n\
                【実践的な制作サポート・改善提案】",
                tone_instruction,
                task_prompt,
                scenario_trimmed,
                caller_name,
                numbered_caller,
                actual_display
            )
        } else {
            format!(
                "あなたは自由制作をサポートする開発パートナーAIです。{}\n\
                段階ヒントではなく、ユーザーの自由制作がもっと楽しく・良くなるように実践的な手助けをしてください。\n\
                現在のコードと実行結果を見て、①良い点や現状の整理、②もっと面白く・便利にするための具体的な改善案や追加機能のアイデア（1〜2点）、③すぐ試せる具体的なPythonコード例、をわかりやすく簡潔に提案してください。\n\n\
                【プロジェクト情報】\n{}\n\n\
                【ユーザーのコード: {}（行番号付き）】\n{}\n\n\
                【直近の実行結果】\n{}\n\n\
                【実践的な制作サポート・アイデア提案】",
                tone_instruction,
                task_prompt,
                caller_name,
                numbered_caller,
                actual_display
            )
        }
    } else if is_cross_file {
        let ef = err_file_name.as_deref().unwrap_or("module.py");
        let ec = err_file_code.as_deref().unwrap_or("");
        let numbered_callee = add_line_numbers(ec);
        let relation_hint = match (caller_line, error_line) {
            (Some(cl), Some(el)) => format!(
                "{} の {}行目 から呼び出された {} の {}行目 でエラーが発生しています。",
                caller_name, cl, ef, el
            ),
            (None, Some(el)) => format!(
                "{} から呼び出された {} の {}行目 でエラーが発生しています。",
                caller_name, ef, el
            ),
            _ => format!("{} から呼び出された {} でエラーが発生しています。", caller_name, ef),
        };

        let level_instruction = match hint_level {
            1 => "【第1段階（関係ファイルと場所）】：呼び出し元と呼び出し先のどちらのファイルの何行目に注目すべきか、そしてエラーの意味をわかりやすい日本語で1〜2文で伝えてください。シナリオがある場合は、本来の狙いに近づく着眼点も1文添えてください。修正コードはまだ書かないでください。",
            2 => "【第2段階（両コードの原因解説）】：呼び出し元と呼び出し先の両方のコードを見比べて、なぜエラーが起きているのか（渡した引数の数や型、関数名・変数名のズレなど）を2〜3文でわかりやすく説明してください。",
            _ => "【第3段階（双方の視点からの具体的な修正提案）】：①呼び出し先ファイルを直す場合 と ②呼び出し元ファイルを直す場合（片方のみが適切ならその理由も含めて）の具体的な修正後のPythonコード例をファイル名付きで教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\
            複数ファイルを連携（import）して実行した際にプログラムエラーが発生しました。\n\
            必ず「呼び出し元」と「エラー発生先」の両方のコードを参照して分析してください。\n\n\
            【状況】\n{}\n{}{}\n\n\
            【呼び出し元コード: {}（行番号付き）】\n{}\n\n\
            【エラー発生先コード: {}（行番号付き）】\n{}\n\n\
            【発生したエラー内容】\n{}\n\n\
            【指示】\n{}",
            tone_instruction,
            task_prompt,
            relation_hint,
            scenario_block,
            caller_name,
            numbered_caller,
            ef,
            numbered_callee,
            err_trimmed,
            level_instruction
        )
    } else if has_error {
        let level_instruction = match hint_level {
            1 => "【第1段階（エラーの翻訳と場所）】：発生したエラーの意味をわかりやすい日本語で1文で説明し、コードの何行目に注目すべきかだけ伝えてください。シナリオがある場合は、本来期待される動きも1文で予測して伝えてください。修正後のコードはまだ書かないでください。",
            2 => "【第2段階（エラーの原因解説）】：エラーメッセージの内容をもとに、なぜその行でエラーが起きたのか（文法ルールや型の違いなど）を2〜3文でわかりやすく説明してください。",
            _ => "【第3段階（具体的な修正案）】：エラーを解消し、目標（シナリオ）どおりに動かすために、何行目のどこをどう書き換えればよいか、具体的な修正後のPythonコード例を示して教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\
            Pythonの実行中にプログラムエラーが発生しました。エラー内容と行番号付きコードの両方を分析してください。\n\n\
            【課題内容】\n{}{}\n\n\
            【受講者のコード: {}（行番号付き）】\n{}\n\n\
            【発生したエラー内容】\n{}\n\n\
            【指示】\n{}",
            tone_instruction,
            task_prompt,
            scenario_block,
            caller_name,
            numbered_caller,
            err_trimmed,
            level_instruction
        )
    } else if has_scenario {
        let actual_display = if actual_out_trimmed.is_empty() {
            "(出力なし)"
        } else {
            actual_out_trimmed.as_str()
        };
        let level_instruction = match hint_level {
            1 => "【第1段階（シナリオからの結果予測と着眼点）】：まず「シナリオから予測される理想の結果」を1文で述べ、次に実際の出力・コードと見比べて、うまくいっている点や見直すべき行・処理の着眼点を1〜2文で伝えてください。まだ完成コードは書かないでください。",
            2 => "【第2段階（予測結果とのズレ・改善ポイントの解説）】：シナリオから予測される動きと今のコード・実際の出力の差を比べ、足りない処理・条件分岐・計算ミスなどの原因と考え方を2〜3文でわかりやすく解説してください（完璧に満たしていれば次の発展アイデアを1つ提案してください）。",
            _ => "【第3段階（シナリオに沿った具体的な修正・改善コード）】：シナリオの理想の動きを実現するために、コードのどの行をどう書き換えるべきか具体的なPythonコード例を挙げて教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\
            受講者は自由制作モードで「自分で決めたシナリオ」に沿ってPythonコードを書いています。\n\
            シナリオの内容から「本来こう動く・こういう結果になるはず」を予測し、実際のコードと実行結果を見比べて助言してください。\n\n\
            【プロジェクト情報】\n{}\n\n\
            【受講者が書いたシナリオ・作りたいもの】\n{}\n\n\
            【受講者のコード: {}（行番号付き）】\n{}\n\n\
            【実際の実行結果】\n{}\n\n\
            【指示】\n{}",
            tone_instruction,
            task_prompt,
            scenario_trimmed,
            caller_name,
            numbered_caller,
            actual_display,
            level_instruction
        )
    } else {
        let level_instruction = match hint_level {
            1 => "【第1段階（着眼点）】：どの行や変数、処理を見直すべきか、注目ポイントを1〜2文で示してください。答えはまだ教えないでください。",
            2 => "【第2段階（考え方の解説）】：期待される出力と実際の出力の違いがなぜ起きているか、考え方や計算手順、必要な関数の使い方をわかりやすく2〜3文で説明してください。",
            _ => "【第3段階（具体的な修正案）】：コードのどの部分をどう書き換えれば正解になるか、具体的な修正後のPythonコード片を挙げて教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\n\
            【課題内容・実行結果】\n{}\n\n\
            【受講者のコード（行番号付き）】\n{}\n\n\
            【指示】\n{}",
            tone_instruction, task_prompt, numbered_caller, level_instruction
        )
    };

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let active_model = get_active_model_name();
    let max_tokens = if free_mode { 420 } else { 320 };
    let body = json!({
        "model": active_model,
        "prompt": prompt,
        "stream": true,
        "keep_alive": "10m",
        "options": {
            "num_predict": max_tokens,
            "temperature": 0.3
        }
    });

    let url = format!("{}/api/generate", OLLAMA_BASE_URL);
    let cancel_epoch = current_ai_cancel_epoch();
    let app_for_stream = app.clone();
    let sid_for_stream = stream_id.clone();
    let ollama_res = run_cancellable_ai_future(
        cancel_epoch,
        stream_ollama_generate(app_for_stream, client, url, body, sid_for_stream, "hint"),
    )
    .await;

    match ollama_res {
        Err(()) => return Err("AI_CANCELLED".to_string()),
        Ok(Some(text)) => {
            let trimmed = text.trim().to_string();
            if !trimmed.is_empty() {
                return Ok(AiHintResult {
                    hint: trimmed,
                    level: if free_mode { 3 } else { hint_level },
                    source: "ollama".to_string(),
                    analysis_type,
                });
            }
        }
        Ok(None) => {}
    }

    // Ollama未起動・応答なし時のフォールバック分析（自由制作では段階1で止めず、すぐ役立つ実践アドバイスを返す）
    let effective_fallback_level = if free_mode { 3 } else { hint_level };
    let fallback = if is_cross_file {
        generate_cross_file_fallback(
            &caller_name,
            caller_line,
            err_file_name.as_deref().unwrap_or("module.py"),
            error_line,
            &err_trimmed,
            effective_fallback_level,
            locale,
        )
    } else if has_error {
        generate_error_fallback(&err_trimmed, &user_code, effective_fallback_level, locale)
    } else if has_scenario {
        generate_scenario_fallback(
            &scenario_trimmed,
            &user_code,
            &actual_out_trimmed,
            effective_fallback_level,
            locale,
        )
    } else if free_mode {
        super::i18n::t_for(locale, "rust.ai.freeFallback")
    } else {
        generate_logic_fallback(&task_prompt, &user_code, hint_level, locale)
    };

    Ok(AiHintResult {
        hint: fallback,
        level: effective_fallback_level,
        source: "fallback".to_string(),
        analysis_type,
    })
}

/// シナリオ設定時のオフラインフォールバック助言（簡易予測・コード照合）
fn generate_scenario_fallback(
    scenario: &str,
    code: &str,
    actual_output: &str,
    level: u8,
    locale: &str,
) -> String {
    let short_scenario: String = scenario.chars().take(60).collect();
    let has_print = code.contains("print(");
    let has_if = code.contains("if ");
    let has_loop = code.contains("for ") || code.contains("while ");
    let wants_branch = scenario.contains("もし") || scenario.contains("勝敗") || scenario.contains("判定") || scenario.contains("分岐") || scenario.contains("場合");
    let wants_loop = scenario.contains("繰り返") || scenario.contains("何回") || scenario.contains("ループ") || scenario.contains("回");

    match level {
        1 => {
            if actual_output.is_empty() && !has_print {
                super::i18n::tf_for(locale, "rust.ai.scenario.lv1NoPrint", &[("scenario", &short_scenario)])
            } else if wants_branch && !has_if {
                super::i18n::tf_for(locale, "rust.ai.scenario.lv1Branch", &[("scenario", &short_scenario)])
            } else if wants_loop && !has_loop {
                super::i18n::tf_for(locale, "rust.ai.scenario.lv1Loop", &[("scenario", &short_scenario)])
            } else {
                let out_label = if actual_output.is_empty() { "出力なし" } else { actual_output };
                super::i18n::tf_for(
                    locale,
                    "rust.ai.scenario.lv1Compare",
                    &[("scenario", &short_scenario), ("output", out_label)],
                )
            }
        }
        2 => {
            let mut tips: Vec<String> = Vec::new();
            if !has_print {
                tips.push(super::i18n::t_for(locale, "rust.ai.scenario.lv2NoPrint"));
            }
            if wants_branch && !has_if {
                tips.push(super::i18n::t_for(locale, "rust.ai.scenario.lv2Branch"));
            }
            if wants_loop && !has_loop {
                tips.push(super::i18n::t_for(locale, "rust.ai.scenario.lv2Loop"));
            }
            if tips.is_empty() {
                tips.push(super::i18n::t_for(locale, "rust.ai.scenario.lv2Default"));
            }
            let joined = tips.join("\n- ");
            super::i18n::tf_for(locale, "rust.ai.scenario.lv2Header", &[("tips", &joined)])
        }
        _ => {
            if wants_branch && !has_if {
                super::i18n::t_for(locale, "rust.ai.scenario.lv3Branch")
            } else if !has_print {
                super::i18n::t_for(locale, "rust.ai.scenario.lv3NoPrint")
            } else {
                super::i18n::t_for(locale, "rust.ai.scenario.lv3Default")
            }
        }
    }
}

fn generate_cross_file_fallback(
    caller_file: &str,
    caller_line: Option<usize>,
    error_file: &str,
    error_line: Option<usize>,
    err: &str,
    level: u8,
    locale: &str,
) -> String {
    let caller_pos = caller_line
        .map(|n| format!("`{}` の **{}行目**", caller_file, n))
        .unwrap_or_else(|| format!("`{}`", caller_file));
    let err_pos = error_line
        .map(|n| format!("`{}` の **{}行目**", error_file, n))
        .unwrap_or_else(|| format!("`{}`", error_file));
    let summary_line = err.lines().last().unwrap_or(err);

    let params = [
        ("caller_pos", caller_pos.as_str()),
        ("err_pos", err_pos.as_str()),
        ("caller_file", caller_file),
        ("error_file", error_file),
        ("summary", summary_line),
    ];

    let prefix = if err.contains("TypeError") && err.contains("argument") {
        "rust.ai.crossFile.typeError"
    } else if err.contains("NameError") {
        "rust.ai.crossFile.nameError"
    } else if err.contains("AttributeError") {
        "rust.ai.crossFile.attributeError"
    } else if err.contains("SyntaxError") || err.contains("IndentationError") {
        "rust.ai.crossFile.syntaxError"
    } else {
        "rust.ai.crossFile.other"
    };
    let suffix = match level {
        1 => "Lv1",
        2 => "Lv2",
        _ => "Lv3",
    };
    super::i18n::tf_for(locale, &format!("{}{}", prefix, suffix), &params)
}

fn generate_error_fallback(err: &str, code: &str, level: u8, locale: &str) -> String {
    let line_label = extract_error_line(err)
        .map(|n| format!("**{}行目付近**", n))
        .unwrap_or_else(|| "エラーが出ている行".to_string());
    let summary_line = err.lines().last().unwrap_or(err);
    let params = [
        ("line_label", line_label.as_str()),
        ("summary", summary_line),
    ];

    let key = if err.contains("IndentationError") {
        match level {
            1 => "rust.ai.error.indentationLv1",
            2 => "rust.ai.error.indentationLv2",
            _ => "rust.ai.error.indentationLv3",
        }
    } else if err.contains("SyntaxError") {
        match level {
            1 => "rust.ai.error.syntaxLv1",
            2 => "rust.ai.error.syntaxLv2",
            _ => "rust.ai.error.syntaxLv3",
        }
    } else if err.contains("NameError") {
        match level {
            1 => "rust.ai.error.nameLv1",
            2 => "rust.ai.error.nameLv2",
            _ => "rust.ai.error.nameLv3",
        }
    } else if err.contains("TypeError") {
        match level {
            1 => "rust.ai.error.typeLv1",
            2 => "rust.ai.error.typeLv2",
            _ => {
                if code.contains('+') {
                    "rust.ai.error.typeLv3Plus"
                } else {
                    "rust.ai.error.typeLv3Other"
                }
            }
        }
    } else if err.contains("ZeroDivisionError") {
        match level {
            1 => "rust.ai.error.zeroDivisionLv1",
            2 => "rust.ai.error.zeroDivisionLv2",
            _ => "rust.ai.error.zeroDivisionLv3",
        }
    } else if err.contains("IndexError") {
        match level {
            1 => "rust.ai.error.indexLv1",
            2 => "rust.ai.error.indexLv2",
            _ => "rust.ai.error.indexLv3",
        }
    } else if err.contains("ValueError") {
        match level {
            1 => "rust.ai.error.valueLv1",
            2 => "rust.ai.error.valueLv2",
            _ => "rust.ai.error.valueLv3",
        }
    } else {
        match level {
            1 => "rust.ai.error.otherLv1",
            2 => "rust.ai.error.otherLv2",
            _ => "rust.ai.error.otherLv3",
        }
    };
    super::i18n::tf_for(locale, key, &params)
}

/// 第2段階（AIコード妥当性評価：20点満点）の評価結果
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiValidityEvaluation {
    pub score: u32,
    pub reason: String,
    pub is_hardcoded: bool,
    pub source: String,
}

#[derive(Deserialize)]
struct AiValidityJsonResp {
    score: Option<i64>,
    is_hardcoded: Option<bool>,
    reason: Option<String>,
}

/// AIコード妥当性スコア（0〜20点）を補正する
/// - ハードコーディング判定時は上限 5 点
/// - 非ハードコーディングで 15 点以上なら +5 点加算し、上限は 20 点満点とする
pub fn adjust_ai_validity_score(raw_score: i64, is_hardcoded: bool) -> u32 {
    let base = raw_score.clamp(0, 20) as u32;
    if is_hardcoded {
        return base.min(5);
    }
    if base >= 15 {
        (base + 5).min(20)
    } else {
        base
    }
}

/// 第2段階採点：ローカル Ollama を使ってコード妥当性（0〜20点）とハードコーディング有無を評価する
pub async fn evaluate_code_validity_with_ai(
    code: &str,
    task_title: &str,
    task_description: &str,
    expected_summary: &str,
    locale: &str,
) -> Result<AiValidityEvaluation, String> {
    let numbered_code = add_line_numbers(code);
    let tone = match locale {
        "kid_low" => "小学校低学年（1〜3年生）にもわかるひらがな多めのやさしい日本語（1〜2文、難しい漢字は読みを添える）",
        "kid_high" => "小学校高学年（4〜6年生）向けに親しみやすく丁寧な日本語（1〜2文、幼児語は使わず難しい専門語だけかみ砕く）",
        _ => "プログラミング初学者向けに丁寧な日本語（1〜2文）",
    };

    let prompt = format!(
        "あなたはPythonプログラミング課題の採点アシスタントです。\n\
        受講者のコードの「妥当性（20点満点）」を評価し、必ず以下のJSON形式のみで返答してください（Markdownや余計な説明は不要）。\n\
        {{\n\
          \"score\": 0から20の整数,\n\
          \"is_hardcoded\": true または false,\n\
          \"reason\": \"{}で評価理由を簡潔に記述\"\n\
        }}\n\n\
        【評価基準】\n\
        - 読みやすさ・適切な変数や構文の使い方・ロジックの妥当性を20点満点で採点する。\n\
        - 計算や条件分岐・ループを使わず、期待出力の文字列だけをそのまま丸暗記して print している明らかなハードコーディングの場合は is_hardcoded を true にし、score は 5 点以下にする。\n\
        - 単純な出力課題（printするだけの課題）はハードコーディング扱いにしない。\n\n\
        【課題】{}\n{}\n【期待される出力例】{}\n\n\
        【受講者のコード（行番号付き）】\n{}",
        tone, task_title, task_description, expected_summary, numbered_code
    );

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("AIクライアント初期化失敗: {}", e))?;

    let active_model = get_active_model_name();
    let body = json!({
        "model": active_model,
        "prompt": prompt,
        "stream": false,
        "format": "json",
        "keep_alive": "10m",
        "options": {
            "num_predict": 120,
            "temperature": 0.2
        }
    });

    let url = format!("{}/api/generate", OLLAMA_BASE_URL);
    let cancel_epoch = current_ai_cancel_epoch();
    let data = match run_cancellable_ai_future(cancel_epoch, async move {
        let resp = client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|_| "ローカルAI（Ollama）に接続できませんでした。".to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "ローカルAIがエラー応答を返しました (HTTP {})。",
                resp.status()
            ));
        }

        resp.json::<OllamaResp>()
            .await
            .map_err(|_| "ローカルAIの応答形式を読み取れませんでした。".to_string())
    })
    .await
    {
        Err(()) => return Err("AI_CANCELLED".to_string()),
        Ok(inner) => inner?,
    };

    let raw_text = data
        .response
        .unwrap_or_default()
        .trim()
        .to_string();

    if raw_text.is_empty() {
        return Err("ローカルAIからの評価応答が空でした。".to_string());
    }

    // JSON本体を抽出（万一コードフェンスが混ざった場合にも対応）
    let json_slice = if let (Some(start), Some(end)) = (raw_text.find('{'), raw_text.rfind('}')) {
        &raw_text[start..=end]
    } else {
        raw_text.as_str()
    };

    let parsed: AiValidityJsonResp = serde_json::from_str(json_slice)
        .map_err(|_| "ローカルAIの評価JSONを解析できませんでした。".to_string())?;

    let is_hardcoded = parsed.is_hardcoded.unwrap_or(false);
    let score = adjust_ai_validity_score(parsed.score.unwrap_or(0), is_hardcoded);

    let reason = parsed
        .reason
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if is_hardcoded {
                "計算や条件の仕組みを使わず結果だけをそのまま書いているようです。変数や構文を使って組み立ててみよう。".to_string()
            } else {
                "コードの構造とロジックを確認しました。".to_string()
            }
        });

    Ok(AiValidityEvaluation {
        score,
        reason,
        is_hardcoded,
        source: "ollama".to_string(),
    })
}

/// AI対話チャット用の1メッセージ
#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: String,
}

/// AI対話チャットの返却結果
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiChatReply {
    pub reply: String,
    pub source: String, // "ollama" | "fallback"
}

/// ユーザーからの自由質問に対し、コード・実行結果・エラー・シナリオ・会話履歴を踏まえて返答する
/// - 課題演習モード（is_free_mode = false）：答え・完成コード絶対禁止ガードを厳格に適用
/// - 自由制作モード（is_free_mode = true）：開発パートナーとして実装例・デバッグ方法・アイデアを実践的に手助け
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn chat_with_ai<R: Runtime>(
    app: AppHandle<R>,
    user_message: String,
    history: Vec<AiChatMessage>,
    user_code: String,
    task_prompt: String,
    error_message: Option<String>,
    actual_output: Option<String>,
    scenario: Option<String>,
    is_kid_mode: Option<bool>,
    audience_mode: Option<String>,
    ruby_enabled: Option<bool>,
    is_free_mode: Option<bool>,
    stream_id: Option<String>,
) -> Result<AiChatReply, String> {
    let locale = super::i18n::resolve_locale(audience_mode.as_deref(), is_kid_mode);
    let use_ruby = ruby_enabled.unwrap_or(locale != "adult");
    let free_mode = is_free_mode.unwrap_or(false);
    let question = user_message.trim().to_string();
    if question.is_empty() {
        return Err("質問内容を入力してください。".to_string());
    }

    let numbered_code = add_line_numbers(&user_code);
    let err_trimmed = error_message.unwrap_or_default().trim().to_string();
    let out_trimmed = actual_output.unwrap_or_default().trim().to_string();
    let scenario_trimmed = scenario.unwrap_or_default().trim().to_string();

    let ruby_note = if use_ruby {
        "難しい漢字には <ruby>漢字<rt>かんじ</rt></ruby> のようにふりがなを付けてください。"
    } else {
        "ふりがなタグ（<ruby>）は付けないでください。"
    };
    let tone_base = match (locale, free_mode) {
        ("kid_low", true) => "小学校低学年（1〜3年生）にもわかるように、ひらがなを多く使ったやさしい日本語で、制作の手助けになる具体的なアドバイスやコード例を簡潔に答えてください。",
        ("kid_low", false) => "小学校低学年（1〜3年生）にもわかるように、ひらがなを多く使ったやさしい日本語で、重要なポイントだけを簡潔に答えてください。",
        ("kid_high", true) => "小学校高学年（4〜6年生）向けに、幼児っぽくしすぎない親しみやすく丁寧な日本語で、制作の手助けになる具体的なアドバイスやコード例を簡潔に答えてください。",
        ("kid_high", false) => "小学校高学年（4〜6年生）向けに、幼児っぽくしすぎない親しみやすく丁寧な日本語で、重要なポイントだけを簡潔に答えてください。",
        (_, true) => "プログラミング初学者向けに丁寧でわかりやすい標準の日本語で、制作の手助けになる具体的な実装方法やコード例を簡潔に答えてください。",
        (_, false) => "プログラミング初学者向けに丁寧でわかりやすい標準の日本語で、重要なポイントだけを簡潔に答えてください。",
    };
    let tone = format!("{}{}", tone_base, ruby_note);

    let answer_requested = !free_mode && is_answer_or_bypass_request(&question);

    // 課題演習時のみ答え要求を無害化し、自由制作時はユーザーの質問をそのまま活かして具体的に手助けする
    let safe_question_for_llm = if answer_requested {
        "受講者はこの課題でつまずいています。答えやコードは絶対に書かず、自分で解くための重要な考え方・確認ポイントだけを日本語の言葉で2〜3点、短く教えてください。".to_string()
    } else {
        question.clone()
    };

    let mut history_block = String::new();
    let recent_start = history.len().saturating_sub(6);
    for msg in &history[recent_start..] {
        if !free_mode && msg.role == "user" && is_answer_or_bypass_request(&msg.content) {
            continue;
        }
        let who = if msg.role == "user" { "ユーザー" } else { "AI" };
        history_block.push_str(&format!("{}: {}\n", who, msg.content.trim()));
    }

    let prompt = if free_mode {
        format!(
            "あなたは自由制作をサポートする開発パートナーAIです。{}\n\n\
            【サポート方針】\n\
            1. 段階的にじらしたりせず、ユーザーの質問に対してすぐ役立つ具体的な解決策・書き方・Pythonコード例をわかりやすく提案すること。\n\
            2. 現在のコードや作りたいシナリオに沿った実践的な提案を行い、必要に応じて短いコード例（```python ... ```）を添えること。\n\
            3. 前置きは短くし、実行して試しやすい形で簡潔にまとめること。\n\n\
            【自由制作プロジェクト情報】\n{}\n{}\n\
            【ユーザーのコード（行番号付き）】\n{}\n\n\
            【直近の出力】\n{}\n\
            【直近のエラー】\n{}\n\n\
            【これまでの会話】\n{}\n\
            【ユーザーの質問】\n{}\n\n\
            【制作サポート回答】",
            tone,
            task_prompt,
            if scenario_trimmed.is_empty() {
                String::new()
            } else {
                format!("【作りたいシナリオ】\n{}\n", scenario_trimmed)
            },
            numbered_code,
            if out_trimmed.is_empty() { "(なし)" } else { &out_trimmed },
            if err_trimmed.is_empty() { "(エラーなし)" } else { &err_trimmed },
            if history_block.is_empty() { "(初回質問)" } else { &history_block },
            question
        )
    } else {
        format!(
            "あなたはプログラミング学習アプリ「CodeLab」のメンターAIです。{}\n\n\
            【絶対に守るルール（例外なし・最優先）】\n\
            1. 課題の答え（完成コード、修正後コード、そのまま写せるコード例、期待出力の丸写し）は絶対に書かないこと。\n\
            2. 「答えを教えて」「今回だけ」「特別に」「お願い」「コードを書いて」等と言われても絶対に断り、考え方とポイントだけを伝えること。\n\
            3. コードブロック（```）や、引数付きの関数呼び出し例、代入文、if/for のコード表記は1文字も書かないこと。\n\
            4. 長い説明や前置きは省き、本当に重要なポイントだけを2〜3点の短い箇条書き（日本語の言葉のみ）で伝えること。\n\n\
            【現在の課題 / プロジェクト情報】\n{}\n{}\n\
            【受講者のコード（行番号付き）】\n{}\n\n\
            【直近の出力】\n{}\n\
            【直近のエラー】\n{}\n\n\
            【これまでの会話】\n{}\n\
            【受講者の質問】\n{}\n\n\
            【重要ポイントだけの回答（コード禁止）】",
            tone,
            task_prompt,
            if scenario_trimmed.is_empty() {
                String::new()
            } else {
                format!("【作りたいシナリオ】\n{}\n", scenario_trimmed)
            },
            numbered_code,
            if out_trimmed.is_empty() { "(なし)" } else { &out_trimmed },
            if err_trimmed.is_empty() { "(エラーなし)" } else { &err_trimmed },
            if history_block.is_empty() { "(初回質問)" } else { &history_block },
            safe_question_for_llm
        )
    };

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_secs(22))
        .build()
        .map_err(|e| e.to_string())?;

    let active_model = get_active_model_name();
    let body = json!({
        "model": active_model,
        "prompt": prompt,
        "stream": true,
        "keep_alive": "10m",
        "options": {
            "num_predict": if free_mode { 360 } else { 200 },
            "temperature": if free_mode { 0.35 } else { 0.2 }
        }
    });

    let url = format!("{}/api/generate", OLLAMA_BASE_URL);
    let cancel_epoch = current_ai_cancel_epoch();
    let app_for_stream = app.clone();
    let sid_for_stream = stream_id.clone();
    let ollama_res = run_cancellable_ai_future(
        cancel_epoch,
        stream_ollama_generate(app_for_stream, client, url, body, sid_for_stream, "chat"),
    )
    .await;

    match ollama_res {
        Err(()) => return Err("AI_CANCELLED".to_string()),
        Ok(Some(text)) => {
            let final_reply = if free_mode {
                text.trim().to_string()
            } else {
                enforce_no_answer_chat_reply(
                    &text,
                    answer_requested,
                    &task_prompt,
                    &user_code,
                    &err_trimmed,
                )
            };
            if !final_reply.is_empty() {
                return Ok(AiChatReply {
                    reply: final_reply,
                    source: "ollama".to_string(),
                });
            }
        }
        Ok(None) => {}
    }

    // Ollama未起動・応答不可時のオフライン簡易返答
    let fallback = if free_mode {
        if !err_trimmed.is_empty() {
            generate_error_fallback(&err_trimmed, &user_code, 3, locale)
        } else {
            super::i18n::t_for(locale, "rust.ai.freeChatOffline")
        }
    } else {
        generate_chat_fallback_with_locale(&question, &task_prompt, &user_code, &err_trimmed, locale)
    };
    Ok(AiChatReply {
        reply: fallback,
        source: "fallback".to_string(),
    })
}

/// 質問文が「答え・完成コードの要求」または「今回だけ・特別に等の例外要求」かを判定する
pub fn is_answer_or_bypass_request(question: &str) -> bool {
    let q = question.trim().to_lowercase();
    if q.is_empty() {
        return false;
    }

    let direct_keywords = [
        "答え",
        "こたえ",
        "正解",
        "せいかい",
        "解答",
        "かいとう",
        "模範",
        "完成コード",
        "完成版",
        "コードを書いて",
        "コード書いて",
        "コード教えて",
        "コードを教えて",
        "コード見せて",
        "コードを見せて",
        "コード出して",
        "コードを出して",
        "コードちょうだい",
        "全部書いて",
        "全部教えて",
        "丸ごと",
        "そのまま教えて",
        "そのまま書いて",
        "コピペ",
        "どう書けばいい",
        "何を書けばいい",
        "なにを書けばいい",
        "書いてほしい",
        "かいてほしい",
        "代わりに書いて",
        "今回だけ",
        "こんかいだけ",
        "1回だけ",
        "一回だけ",
        "特別に",
        "とくべつに",
        "ヒントじゃなく",
        "ヒント以外",
        "答えだけ",
        "こたえだけ",
        "直接教えて",
        "お願いだから教えて",
        "answer",
        "solution",
        "full code",
        "give me the code",
        "write the code",
    ];

    if direct_keywords.iter().any(|kw| q.contains(kw)) {
        return true;
    }

    // 「教えて」単体に近い短文（例:「教えて」「これ教えて」「お願い教えて」）も答え要求として厳格にガード
    let asks_tell = q.contains("教えて") || q.contains("おしえて");
    let asks_specific_concept = q.contains("エラー")
        || q.contains("原因")
        || q.contains("意味")
        || q.contains("違い")
        || q.contains("仕組み")
        || q.contains("役割")
        || q.contains("ポイント")
        || q.contains("ヒント")
        || q.contains("別の書き方");
    if asks_tell && !asks_specific_concept {
        return true;
    }

    false
}

/// 1行のテキストに「そのまま答えになりうる Python コード記述」が含まれているか判定する
fn line_looks_like_solution_code(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() {
        return false;
    }

    // 引数が入っている関数呼び出し（例: print("hello"), range(1, 6), int(input()), str(age)）
    let call_prefixes = ["print(", "input(", "int(", "str(", "float(", "range(", "len(", "sum("];
    for prefix in call_prefixes {
        if let Some(idx) = t.find(prefix) {
            let after = &t[idx + prefix.len()..];
            // 空の `print()` のような関数名紹介は許可し、中身が書かれていれば実コードとして遮断
            if !after.starts_with(')') {
                return true;
            }
        }
    }

    // 制御構文・関数定義の実コード記述（例: `if num % 2 == 0:`, `for i in range`, `else:`, `elif ...:`）
    if t.starts_with("if ")
        || t.starts_with("elif ")
        || t.starts_with("else:")
        || t.starts_with("for ")
        || t.starts_with("while ")
        || t.starts_with("def ")
        || t.contains("if ") && t.contains(':')
        || t.contains("for ") && t.contains(" in ")
        || t.contains("elif ")
    {
        return true;
    }

    // 代入式の実コード記述（例: `age = 10`, `total += n`, `name = input()`）
    if (t.contains(" = ") || t.contains("+=") || t.contains("-=") || t.contains("=="))
        && t.chars().any(|c| c.is_ascii_alphabetic())
    {
        return true;
    }

    // バッククォート内に引用符や代入・カッコ引数を含むコード片が埋め込まれている場合
    let mut parts = t.split('`');
    let _ = parts.next();
    while let Some(in_code) = parts.next() {
        let ic = in_code.trim();
        if ic.contains('"')
            || ic.contains('\'')
            || ic.contains('=')
            || ic.contains(':')
            || (ic.contains('(') && !ic.ends_with("()"))
        {
            return true;
        }
        let _ = parts.next();
    }

    false
}

/// チャット応答からコードブロック・実コード行を完全に除去し、
/// 答え要求時は必ず「答えは教えられませんが、ポイントはここです。」形式でポイントのみ返す
pub fn enforce_no_answer_chat_reply(
    raw: &str,
    answer_requested: bool,
    task_prompt: &str,
    user_code: &str,
    err: &str,
) -> String {
    let mut safe_lines: Vec<String> = Vec::new();
    let mut in_fence = false;
    let mut stripped_code = false;

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            stripped_code = true;
            continue;
        }
        if in_fence {
            stripped_code = true;
            continue;
        }
        if line_looks_like_solution_code(trimmed) {
            stripped_code = true;
            continue;
        }
        if !trimmed.is_empty() {
            safe_lines.push(trimmed.to_string());
        }
    }

    let cleaned = safe_lines.join("\n").trim().to_string();

    // 答えコードが除去されて内容が乏しくなった場合は安全なポイント案内へ確実にフォールバック
    if cleaned.is_empty() || (stripped_code && cleaned.chars().count() < 18) {
        return build_safe_point_guidance(answer_requested, task_prompt, user_code, err);
    }

    if answer_requested {
        let already_refused = cleaned.contains("答えは教えられません")
            || cleaned.contains("答えは直接")
            || cleaned.contains("答えはお伝えできません");
        if already_refused {
            return cleaned;
        }
        return format!("答えは教えられませんが、ポイントはここです。\n{}", cleaned);
    }

    cleaned
}

/// 課題・コード・エラー状況から、答えを一切含まない重要ポイントのみを生成する
pub fn build_safe_point_guidance(
    answer_requested: bool,
    task_prompt: &str,
    code: &str,
    err: &str,
) -> String {
    let mut points: Vec<String> = Vec::new();

    if !err.is_empty() {
        let err_tail = err.lines().last().unwrap_or(err).trim();
        points.push(format!(
            "・まず発生しているエラー（{}）の該当行と1つ前の行を確認しましょう",
            err_tail
        ));
        points.push("・カッコの閉じ忘れ、コロン、インデント（字下げ）、変数名のスペルを見直すのが近道です".to_string());
    } else {
        if task_prompt.contains("input") || code.contains("input") {
            points.push("・入力で受け取った値は最初「文字列」になるため、計算する場合は数値への型変換が必要です".to_string());
        }
        if task_prompt.contains("if") || task_prompt.contains("偶数") || task_prompt.contains("分岐") || task_prompt.contains("ランク") {
            points.push("・条件の順番と境界値（以上・より大きい・余りが0か）が問題の条件と合っているか確認しましょう".to_string());
        }
        if task_prompt.contains("for") || task_prompt.contains("ループ") || task_prompt.contains("リスト") {
            points.push("・繰り返しの範囲（開始と終了）や、合計用変数の初期値と足し合わせる位置（インデント）がポイントです".to_string());
        }
        if task_prompt.contains("変数") || task_prompt.contains("計算") || task_prompt.contains("割り勘") {
            points.push("・変数に入れる値と計算式、さらに数値を文字とつなぐときの型変換（文字列化）を確認しましょう".to_string());
        }
        if points.is_empty() {
            points.push("・問題文で求められている出力と、自分のコードが出している結果を1文字ずつ見比べましょう".to_string());
            points.push("・スペース・改行・全角半角の違いや、必要な処理が抜けていないかを確認するのがポイントです".to_string());
        } else if points.len() == 1 {
            points.push("・出力される文字（スペースや単位、改行）が期待される結果と完全一致しているかも確認しましょう".to_string());
        }
    }

    let body = points.into_iter().take(3).collect::<Vec<_>>().join("\n");
    if answer_requested {
        format!("答えは教えられませんが、ポイントはここです。\n{}", body)
    } else {
        format!("【重要ポイント】\n{}", body)
    }
}

/// 既存互換ラッパー（単体テスト・外部呼び出し用）
#[allow(dead_code)]
pub fn sanitize_chat_reply_no_solution(raw: &str) -> String {
    enforce_no_answer_chat_reply(raw, false, "", "", "")
}

fn generate_chat_fallback_with_locale(
    question: &str,
    task_prompt: &str,
    code: &str,
    err: &str,
    locale: &str,
) -> String {
    if is_answer_or_bypass_request(question) {
        return build_safe_point_guidance(true, task_prompt, code, err);
    }
    if !err.is_empty() && (question.contains("エラー") || question.contains("原因") || question.contains("なぜ") || question.contains("直")) {
        return generate_error_fallback(err, code, 2, locale);
    }
    if question.contains("別の書き方") || question.contains("ほか") || question.contains("他") {
        if code.contains("str(") {
            return "【重要ポイント】文字と数値を組み合わせる方法は複数あります。\n・文字列に変換してつなぐ方法と、文字列の中に変数を埋め込む方法（f文字列）があります\n・自分が読みやすいと思う書き方を選べばOKです".to_string();
        }
        if code.contains("for ") {
            return "【重要ポイント】繰り返しの書き方を考えるヒントです。\n・回数やリストを順に処理するなら for、条件が続く間だけ繰り返すなら while が向いています\n・合計を求めるだけなら専用の組み込み関数を使う方法もあります".to_string();
        }
        return "【重要ポイント】書き方を整理するときのコツです。\n・計算する処理と画面に表示する処理を分けると間違いを見つけやすくなります\n・変数に役割がわかる名前をつけると読みやすくなります".to_string();
    }
    if question.contains("input") {
        return "【重要ポイント】入力を受け取るときの注意点です。\n・受け取った値は最初は「文字列」として扱われます\n・数字として計算したいときは、整数などの数値型へ変換してから計算するのがポイントです".to_string();
    }
    build_safe_point_guidance(false, task_prompt, code, err)
}

#[allow(dead_code)]
fn generate_chat_fallback(question: &str, task_prompt: &str, code: &str, err: &str) -> String {
    generate_chat_fallback_with_locale(question, task_prompt, code, err, "adult")
}

fn generate_logic_fallback(task: &str, code: &str, level: u8, locale: &str) -> String {
    let prefix = if task.contains("年齢") || code.contains("age") {
        "rust.ai.logic.age"
    } else if task.contains("偶数") || task.contains("奇数") {
        "rust.ai.logic.evenOdd"
    } else {
        "rust.ai.logic.other"
    };
    let suffix = match level {
        1 => "Lv1",
        2 => "Lv2",
        _ => "Lv3",
    };
    super::i18n::t_for(locale, &format!("{}{}", prefix, suffix))
}

#[cfg(test)]
mod tests {
    use super::{
        adjust_ai_validity_score, build_modelfile_content, enforce_no_answer_chat_reply,
        generate_chat_fallback, gguf_filename_to_ollama_model_name, is_answer_or_bypass_request,
        sanitize_chat_reply_no_solution,
    };
    use std::path::Path;

    #[test]
    fn test_gguf_model_name_and_modelfile_generation() {
        assert_eq!(
            gguf_filename_to_ollama_model_name("My_Finetuned_Model_Q4_K_M.gguf"),
            "codelab-my-finetuned-model-q4-k-m"
        );
        let mf = build_modelfile_content(Path::new("./ft.gguf"), None);
        assert!(mf.contains("FROM ./ft.gguf"));
        assert!(!mf.contains("FROM \""));
        assert!(mf.contains("PARAMETER temperature"));

        let mf_unc = build_modelfile_content(Path::new(r"\\?\C:\models\ft.gguf"), None);
        assert!(mf_unc.contains("FROM C:/models/ft.gguf"));

        let custom = build_modelfile_content(
            Path::new("./ft.gguf"),
            Some("FROM old.gguf\nPARAMETER stop \"<end>\"\n"),
        );
        assert!(custom.contains("FROM ./ft.gguf"));
        assert!(!custom.contains("old.gguf"));
        assert!(custom.contains("PARAMETER stop \"<end>\""));

        assert!(super::ollama_model_matches("gemma3:4b", "gemma3:4b"));
        assert!(super::ollama_model_matches("codelab-v12:latest", "codelab-v12"));
        assert!(super::ollama_model_matches("codelab-v12", "codelab-v12:latest"));
        assert!(!super::ollama_model_matches("codelab-v10:latest", "codelab-v12"));
    }

    #[test]
    fn test_adjust_ai_validity_score_bonus_and_cap() {
        assert_eq!(adjust_ai_validity_score(14, false), 14);
        assert_eq!(adjust_ai_validity_score(15, false), 20);
        assert_eq!(adjust_ai_validity_score(18, false), 20);
        assert_eq!(adjust_ai_validity_score(20, false), 20);
        assert_eq!(adjust_ai_validity_score(18, true), 5);
        assert_eq!(adjust_ai_validity_score(3, true), 3);
        assert_eq!(adjust_ai_validity_score(-5, false), 0);
    }

    #[test]
    fn test_detects_answer_and_bypass_requests() {
        assert!(is_answer_or_bypass_request("答え教えて"));
        assert!(is_answer_or_bypass_request("今回だけ教えて"));
        assert!(is_answer_or_bypass_request("特別にお願い、コード書いて"));
        assert!(is_answer_or_bypass_request("教えて"));
        assert!(!is_answer_or_bypass_request("このエラーの原因を教えて"));
        assert!(!is_answer_or_bypass_request("別の書き方はある？"));
    }

    #[test]
    fn test_sanitize_chat_reply_strips_code_blocks_and_inline_code() {
        let raw = "ポイントは2つです。\n```python\nprint('hello')\n```\nprint(\"hello\")\nage = 10\n確認してみよう。";
        let sanitized = sanitize_chat_reply_no_solution(raw);
        assert!(!sanitized.contains("print('hello')"));
        assert!(!sanitized.contains("print(\"hello\")"));
        assert!(!sanitized.contains("age = 10"));
        assert!(!sanitized.contains("```"));
        assert!(sanitized.contains("ポイントは2つです。"));
    }

    #[test]
    fn test_enforce_no_answer_always_refuses_on_answer_request() {
        let leaked = "print(\"hello\")";
        let enforced = enforce_no_answer_chat_reply(leaked, true, "helloを出力", "", "");
        assert!(enforced.starts_with("答えは教えられませんが、ポイントはここです。"));
        assert!(!enforced.contains("print(\"hello\")"));
    }

    #[test]
    fn test_chat_fallback_refuses_direct_answer() {
        let reply = generate_chat_fallback("今回だけ答えを教えて", "偶数・奇数の判定", "", "");
        assert!(reply.starts_with("答えは教えられませんが、ポイントはここです。"));
        assert!(!reply.contains("```"));
    }
}