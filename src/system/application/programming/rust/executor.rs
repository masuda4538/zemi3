use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::process::{ChildStdin, Command as StdCommand, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 既定の実行タイムアウト（5秒）
pub const DEFAULT_TIMEOUT_MS: u64 = 5_000;
/// 既定の出力サイズ上限（標準出力 + 標準エラー合計 1 MiB）
pub const DEFAULT_MAX_OUTPUT_BYTES: usize = 1_048_576;

/// 現在実行中のユーザープロセス情報（手動停止用）
struct ActiveProcess {
    pid: u32,
    cancelled: Arc<AtomicBool>,
}

static ACTIVE_PROCESS: OnceLock<Mutex<Option<ActiveProcess>>> = OnceLock::new();
/// 解決済み Python コマンドキャッシュ（毎回の探索・起動失敗コストを削減）
static PYTHON_CMD_CACHE: OnceLock<Option<String>> = OnceLock::new();

fn active_process_slot() -> &'static Mutex<Option<ActiveProcess>> {
    ACTIVE_PROCESS.get_or_init(|| Mutex::new(None))
}

/// 実際に起動可能な Python コマンド（python / py）を初回のみ探索してキャッシュする
fn resolve_python_command() -> Option<&'static str> {
    PYTHON_CMD_CACHE
        .get_or_init(|| {
            for cmd in ["python", "py"] {
                let mut probe = StdCommand::new(cmd);
                probe
                    .args(["-V"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                #[cfg(target_os = "windows")]
                {
                    probe.creation_flags(CREATE_NO_WINDOW);
                }
                if let Ok(status) = probe.status() {
                    if status.success() {
                        return Some(cmd.to_string());
                    }
                }
            }
            None
        })
        .as_deref()
}

/// 実行結果（フロントエンド互換フィールド + 拡張ステータス）
#[derive(Serialize)]
pub struct RunResult {
    pub output: String,
    pub error: String,
    pub success: bool,
    pub execution_status: String,
    pub error_type: Option<String>,
    pub output_truncated: bool,
}

/// 従来の簡易採点結果（後方互換維持）
#[derive(Serialize)]
pub struct TaskGradeResult {
    pub passed: bool,
    pub score: u32,
    pub output: String,
    pub error: String,
    pub execution_status: String,
    pub error_type: Option<String>,
    pub output_truncated: bool,
}

/// 構文チェック結果
#[derive(Serialize)]
pub struct SyntaxCheckResult {
    pub has_error: bool,
    pub error_message: String,
}

/// 制御付き Python 実行の内部結果
#[derive(Debug, Clone)]
pub struct ControlledExecResult {
    pub output: String,
    pub error: String,
    pub success: bool,
    pub execution_status: String,
    pub error_type: Option<String>,
    pub output_truncated: bool,
}

/// 課題の要件定義（合計50点）
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TaskRequirementSpec {
    pub req_id: String,
    pub description: String,
    pub points: u32,
    /// チェック種別: "contains_identifier" / "contains_call" / "contains_keyword" / "contains_any" / "non_empty"
    pub check_type: String,
    /// 検証対象トークン（配列内のいずれかまたはすべて）
    #[serde(default)]
    pub tokens: Vec<String>,
}

/// 課題のテストケース定義（合計30点）
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TaskTestCaseSpec {
    pub case_id: String,
    #[serde(default)]
    pub input: String,
    pub expected_output: String,
    pub points: u32,
    #[serde(default)]
    pub is_hidden: bool,
}

/// 実行制限設定
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TaskLimitsSpec {
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default = "default_max_output_bytes")]
    pub max_output_bytes: usize,
}

fn default_timeout_ms() -> u64 {
    DEFAULT_TIMEOUT_MS
}

fn default_max_output_bytes() -> usize {
    DEFAULT_MAX_OUTPUT_BYTES
}

/// プロセスツリーごと強制終了する（子プロセス残留防止・呼び出し元をブロックしない）
pub fn kill_process_tree(pid: u32) {
    std::thread::spawn(move || {
        #[cfg(target_os = "windows")]
        {
            let mut killer = StdCommand::new("taskkill");
            killer
                .args(["/F", "/T", "/PID", &pid.to_string()])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW);
            if let Ok(mut child) = killer.spawn() {
                let start = Instant::now();
                while start.elapsed() < Duration::from_secs(2) {
                    if matches!(child.try_wait(), Ok(Some(_))) {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = StdCommand::new("kill")
                .args(["-9", &pid.to_string()])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    });
}

/// 発生したエラー内容から内部 errorType（6種固定）を判定する
pub fn classify_python_error(execution_status: &str, stderr: &str, success: bool) -> Option<String> {
    match execution_status {
        "timeout" => return Some("Timeout".to_string()),
        "environment_error" => return Some("EnvironmentError".to_string()),
        "stopped" => return None,
        "output_limit" => return Some("RuntimeError".to_string()),
        _ => {}
    }

    if success {
        return None;
    }

    if stderr.contains("SyntaxError")
        || stderr.contains("IndentationError")
        || stderr.contains("TabError")
    {
        Some("SyntaxError".to_string())
    } else {
        Some("RuntimeError".to_string())
    }
}

/// ストリームをチャンク読み取りし、合計バイト数が上限に達したら即座にフラグを立てて読み取りを打ち切る
fn spawn_limited_reader<R: Read + Send + 'static>(
    mut reader: R,
    total_bytes: Arc<AtomicUsize>,
    max_bytes: usize,
    limit_hit: Arc<AtomicBool>,
    buffer: Arc<Mutex<Vec<u8>>>,
    done: Arc<AtomicBool>,
) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];

        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let prev = total_bytes.fetch_add(n, Ordering::SeqCst);
                    if prev >= max_bytes {
                        limit_hit.store(true, Ordering::SeqCst);
                        break;
                    }

                    let remain = max_bytes.saturating_sub(prev);
                    let take = n.min(remain);
                    if let Ok(mut guard) = buffer.lock() {
                        guard.extend_from_slice(&buf[..take]);
                    }

                    if n > remain || prev + n >= max_bytes {
                        limit_hit.store(true, Ordering::SeqCst);
                        break;
                    }
                }
                Err(_) => break,
            }
        }

        done.store(true, Ordering::SeqCst);
    });
}

/// 同期実行コア：タイムアウト・手動停止・1MiB出力打ち切り・プロセスツリー強制停止を統合制御する
pub fn exec_python_blocking(
    args: Vec<String>,
    cwd: Option<String>,
    stdin_input: Option<String>,
    timeout_ms: u64,
    max_output_bytes: usize,
    track_as_active: bool,
) -> ControlledExecResult {
    let effective_timeout = Duration::from_millis(timeout_ms.clamp(500, 30_000));
    let effective_max_bytes = max_output_bytes.clamp(1024, 16 * 1024 * 1024);

    // キャッシュ済みコマンドを優先（万一未解決時のみ python / py を順に試行）
    let candidates: Vec<&str> = match resolve_python_command() {
        Some(cached) => vec![cached],
        None => vec!["python", "py"],
    };

    for cmd in candidates {
        let mut command = StdCommand::new(cmd);
        // -B: .pyc 書き込み抑制による高速化 / -u: 標準出力のバッファリング無効化で即時取得
        command
            .args(["-B", "-u"])
            .args(&args)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .stdin(if stdin_input.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            command.creation_flags(CREATE_NO_WINDOW);
        }

        if let Some(ref dir) = cwd {
            command.current_dir(dir);
        }

        let mut child = match command.spawn() {
            Ok(c) => c,
            Err(_) => continue,
        };

        // OS レベル隔離（Windows Job Object: メモリ上限・子プロセス数上限・終了時全子プロセス強制掃除）
        let job_guard = super::sandbox::ProcessSandboxGuard::attach(&child);

        let pid = child.id();
        let cancelled = Arc::new(AtomicBool::new(false));
        let limit_hit = Arc::new(AtomicBool::new(false));
        let total_bytes = Arc::new(AtomicUsize::new(0));

        let stdout_buf = Arc::new(Mutex::new(Vec::new()));
        let stderr_buf = Arc::new(Mutex::new(Vec::new()));
        let stdout_done = Arc::new(AtomicBool::new(false));
        let stderr_done = Arc::new(AtomicBool::new(false));

        if track_as_active {
            if let Ok(mut guard) = active_process_slot().lock() {
                *guard = Some(ActiveProcess {
                    pid,
                    cancelled: Arc::clone(&cancelled),
                });
            }
        }

        // テスト入力がある場合は別スレッドで stdin へ書き込んで閉じる
        if let Some(mut stdin) = child.stdin.take() {
            let input_data = stdin_input.clone().unwrap_or_default();
            std::thread::spawn(move || {
                let _ = stdin.write_all(input_data.as_bytes());
                let _ = stdin.flush();
            });
        }

        if let Some(out) = child.stdout.take() {
            spawn_limited_reader(
                out,
                Arc::clone(&total_bytes),
                effective_max_bytes,
                Arc::clone(&limit_hit),
                Arc::clone(&stdout_buf),
                Arc::clone(&stdout_done),
            );
        } else {
            stdout_done.store(true, Ordering::SeqCst);
        }

        if let Some(err) = child.stderr.take() {
            spawn_limited_reader(
                err,
                Arc::clone(&total_bytes),
                effective_max_bytes,
                Arc::clone(&limit_hit),
                Arc::clone(&stderr_buf),
                Arc::clone(&stderr_done),
            );
        } else {
            stderr_done.store(true, Ordering::SeqCst);
        }

        let start = Instant::now();
        let mut timed_out = false;
        let mut exit_success = false;
        let mut forced_stop = false;

        loop {
            if cancelled.load(Ordering::SeqCst) {
                forced_stop = true;
                job_guard.terminate_all();
                let _ = child.kill();
                kill_process_tree(pid);
                let _ = child.wait();
                break;
            }

            if limit_hit.load(Ordering::SeqCst) {
                forced_stop = true;
                job_guard.terminate_all();
                let _ = child.kill();
                kill_process_tree(pid);
                let _ = child.wait();
                break;
            }

            if start.elapsed() >= effective_timeout {
                timed_out = true;
                forced_stop = true;
                job_guard.terminate_all();
                let _ = child.kill();
                kill_process_tree(pid);
                let _ = child.wait();
                break;
            }

            match child.try_wait() {
                Ok(Some(status)) => {
                    exit_success = status.success();
                    break;
                }
                Ok(None) => {
                    // 短時間実行の応答性を高めるアダプティブ待機（最初の150msは2ms間隔、以降は10ms間隔）
                    let wait_ms = if start.elapsed() < Duration::from_millis(150) {
                        2
                    } else {
                        10
                    };
                    std::thread::sleep(Duration::from_millis(wait_ms));
                }
                Err(_) => {
                    forced_stop = true;
                    job_guard.terminate_all();
                    let _ = child.kill();
                    kill_process_tree(pid);
                    let _ = child.wait();
                    break;
                }
            }
        }
        // スコープ終了時に job_guard が Drop され、残留子プロセスを OS レベルで確実に掃除する
        drop(job_guard);

        if track_as_active {
            if let Ok(mut guard) = active_process_slot().lock() {
                if guard.as_ref().map(|p| p.pid) == Some(pid) {
                    *guard = None;
                }
            }
        }

        // パイプ読み取りスレッドの完了を短間隔で待機（強制終了時のパイプ残留ハングを防止）
        let drain_limit = if forced_stop {
            Duration::from_millis(80)
        } else {
            Duration::from_millis(400)
        };
        let drain_start = Instant::now();
        while (!stdout_done.load(Ordering::SeqCst) || !stderr_done.load(Ordering::SeqCst))
            && drain_start.elapsed() < drain_limit
        {
            std::thread::sleep(Duration::from_millis(2));
        }

        let stdout_bytes = stdout_buf.lock().map(|g| g.clone()).unwrap_or_default();
        let stderr_bytes = stderr_buf.lock().map(|g| g.clone()).unwrap_or_default();

        let stdout = String::from_utf8_lossy(&stdout_bytes).to_string();
        let mut stderr = String::from_utf8_lossy(&stderr_bytes).to_string();

        let was_cancelled = cancelled.load(Ordering::SeqCst);
        let was_limit_hit = limit_hit.load(Ordering::SeqCst);

        let (execution_status, success) = if was_cancelled {
            if stderr.trim().is_empty() {
                stderr = super::i18n::t("rust.executor.manualStopShort");
            }
            ("stopped".to_string(), false)
        } else if was_limit_hit {
            let limit_mib = (effective_max_bytes / 1_048_576).to_string();
            let limit_msg = super::i18n::tf(
                "rust.executor.outputLimitExceeded",
                &[("limit_mib", &limit_mib)],
            );
            if stderr.trim().is_empty() {
                stderr = limit_msg;
            } else {
                stderr = format!("{}\n{}", stderr.trim_end(), limit_msg);
            }
            ("output_limit".to_string(), false)
        } else if timed_out {
            let timeout_sec = effective_timeout.as_secs().to_string();
            stderr = super::i18n::tf(
                "rust.executor.timeoutExceeded",
                &[("timeout_sec", &timeout_sec)],
            );
            ("timeout".to_string(), false)
        } else {
            ("completed".to_string(), exit_success)
        };

        let error_type = classify_python_error(&execution_status, &stderr, success);

        return ControlledExecResult {
            output: stdout,
            error: stderr,
            success,
            execution_status,
            error_type,
            output_truncated: was_limit_hit,
        };
    }

    ControlledExecResult {
        output: String::new(),
        error: "Pythonが見つかりません（python / py コマンドがPATHに通っているか確認してください）。".to_string(),
        success: false,
        execution_status: "environment_error".to_string(),
        error_type: Some("EnvironmentError".to_string()),
        output_truncated: false,
    }
}

/// 非同期ラッパー（Tokio ワーカースレッドをブロックしないようにスレッドで実行）
pub async fn exec_python_async(
    args: Vec<String>,
    cwd: Option<String>,
    stdin_input: Option<String>,
    timeout_ms: u64,
    max_output_bytes: usize,
    track_as_active: bool,
) -> Result<ControlledExecResult, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let res = exec_python_blocking(
            args,
            cwd,
            stdin_input,
            timeout_ms,
            max_output_bytes,
            track_as_active,
        );
        let _ = tx.send(res);
    });

    let mut polls = 0u32;
    loop {
        match rx.try_recv() {
            Ok(res) => return Ok(res),
            Err(std::sync::mpsc::TryRecvError::Empty) => {
                // 開始直後は2ms間隔で即応答し、長時間実行時は10ms間隔へ落とす
                polls = polls.saturating_add(1);
                let sleep_ms = if polls < 75 { 2 } else { 10 };
                tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
            }
            Err(std::sync::mpsc::TryRecvError::Disconnected) => {
                return Err("実行スレッドが異常終了しました。".to_string());
            }
        }
    }
}

/// 実行中の Python プロセス（通常実行および対話型実行）を手動停止する（子プロセス含む）
#[tauri::command]
pub fn stop_python_execution() -> Result<bool, String> {
    let mut stopped_any = false;

    let target = {
        let guard = active_process_slot()
            .lock()
            .map_err(|_| "実行状態ロックの取得に失敗しました".to_string())?;
        guard
            .as_ref()
            .map(|proc_info| (proc_info.pid, Arc::clone(&proc_info.cancelled)))
    };

    if let Some((pid, cancelled)) = target {
        cancelled.store(true, Ordering::SeqCst);
        kill_process_tree(pid);
        stopped_any = true;
    }

    if stop_active_interactive_session() {
        stopped_any = true;
    }

    Ok(stopped_any)
}

// ===================================================================
// 対話型 Python セッション管理（自由制作のリアルタイム input() 対応）
// ===================================================================

const INTERACTIVE_WAIT_MARKER: &str = "\x1eCODELAB_WAIT_INPUT\x1e";
const INTERACTIVE_MAX_SESSION_SECS: u64 = 300;

struct InteractiveSessionInner {
    session_id: String,
    pid: u32,
    stdin: Option<ChildStdin>,
    output: String,
    error: String,
    waiting_for_input: bool,
    finished: bool,
    success: bool,
    execution_status: String,
    error_type: Option<String>,
    output_truncated: bool,
    cancelled: bool,
    last_resume_at: Instant,
}

static INTERACTIVE_SESSION: OnceLock<Mutex<Option<Arc<Mutex<InteractiveSessionInner>>>>> =
    OnceLock::new();

fn interactive_session_slot() -> &'static Mutex<Option<Arc<Mutex<InteractiveSessionInner>>>> {
    INTERACTIVE_SESSION.get_or_init(|| Mutex::new(None))
}

/// 対話型セッションのポーリング返却状態
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct InteractiveSessionPoll {
    pub session_id: String,
    pub output: String,
    pub error: String,
    pub waiting_for_input: bool,
    pub finished: bool,
    pub success: bool,
    pub execution_status: String,
    pub error_type: Option<String>,
    pub output_truncated: bool,
}

fn snapshot_interactive_poll(inner: &Arc<Mutex<InteractiveSessionInner>>) -> InteractiveSessionPoll {
    if let Ok(st) = inner.lock() {
        InteractiveSessionPoll {
            session_id: st.session_id.clone(),
            output: st.output.clone(),
            error: st.error.clone(),
            waiting_for_input: st.waiting_for_input,
            finished: st.finished,
            success: st.success,
            execution_status: st.execution_status.clone(),
            error_type: st.error_type.clone(),
            output_truncated: st.output_truncated,
        }
    } else {
        InteractiveSessionPoll {
            session_id: String::new(),
            output: String::new(),
            error: "セッション状態の取得に失敗しました。".to_string(),
            waiting_for_input: false,
            finished: true,
            success: false,
            execution_status: "environment_error".to_string(),
            error_type: Some("EnvironmentError".to_string()),
            output_truncated: false,
        }
    }
}

fn stop_active_interactive_session() -> bool {
    let existing = interactive_session_slot()
        .lock()
        .ok()
        .and_then(|g| g.clone());
    if let Some(sess) = existing {
        if let Ok(mut st) = sess.lock() {
            if !st.finished {
                st.cancelled = true;
                st.waiting_for_input = false;
                st.stdin.take();
                let pid = st.pid;
                drop(st);
                kill_process_tree(pid);
                return true;
            }
        }
    }
    false
}

/// 自由制作プロジェクトをリアルタイム対話型（input()待ち対応）で開始する
#[tauri::command]
pub async fn start_interactive_project(
    project_dir: String,
    entry_file: String,
    initial_stdin: Option<String>,
) -> Result<InteractiveSessionPoll, String> {
    let trimmed = entry_file.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("無効なファイル名です".to_string());
    }

    // 既存の対話セッションがあれば終了
    stop_active_interactive_session();

    let wrapped =
        super::sandbox::build_interactive_python_bootstrap(trimmed, &project_dir);
    let candidates: Vec<&str> = match resolve_python_command() {
        Some(cached) => vec![cached],
        None => vec!["python", "py"],
    };

    let mut spawned: Option<std::process::Child> = None;
    for cmd in candidates {
        let mut command = StdCommand::new(cmd);
        command
            .args(["-B", "-u", "-c", &wrapped])
            .current_dir(&project_dir)
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUTF8", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        {
            command.creation_flags(CREATE_NO_WINDOW);
        }
        if let Ok(child) = command.spawn() {
            spawned = Some(child);
            break;
        }
    }

    let mut child = match spawned {
        Some(c) => c,
        None => {
            return Ok(InteractiveSessionPoll {
                session_id: String::new(),
                output: String::new(),
                error: "Pythonが見つかりません（python / py コマンドがPATHに通っているか確認してください）。".to_string(),
                waiting_for_input: false,
                finished: true,
                success: false,
                execution_status: "environment_error".to_string(),
                error_type: Some("EnvironmentError".to_string()),
                output_truncated: false,
            });
        }
    };

    let job_guard = super::sandbox::ProcessSandboxGuard::attach(&child);
    let pid = child.id();
    let session_id = format!("sess_{}_{}", pid, chrono::Local::now().timestamp_millis());

    let mut stdin_pipe = child.stdin.take();
    if let (Some(init_str), Some(sp)) = (normalize_stdin_input(initial_stdin), &mut stdin_pipe) {
        let _ = sp.write_all(init_str.as_bytes());
        let _ = sp.flush();
    }

    let total_bytes = Arc::new(AtomicUsize::new(0));
    let limit_hit = Arc::new(AtomicBool::new(false));
    let stdout_done = Arc::new(AtomicBool::new(false));
    let stderr_done = Arc::new(AtomicBool::new(false));

    let inner = Arc::new(Mutex::new(InteractiveSessionInner {
        session_id: session_id.clone(),
        pid,
        stdin: stdin_pipe,
        output: String::new(),
        error: String::new(),
        waiting_for_input: false,
        finished: false,
        success: false,
        execution_status: "running".to_string(),
        error_type: None,
        output_truncated: false,
        cancelled: false,
        last_resume_at: Instant::now(),
    }));

    if let Ok(mut slot) = interactive_session_slot().lock() {
        *slot = Some(Arc::clone(&inner));
    }

    // stdout リーダースレッド（input() 待機マーカーをリアルタイム検出し出力へ反映）
    if let Some(mut out) = child.stdout.take() {
        let inner_ref = Arc::clone(&inner);
        let bytes_ref = Arc::clone(&total_bytes);
        let limit_ref = Arc::clone(&limit_hit);
        let done_ref = Arc::clone(&stdout_done);
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            let mut pending_tail = String::new();
            let marker_len = INTERACTIVE_WAIT_MARKER.len();

            loop {
                match out.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let prev = bytes_ref.fetch_add(n, Ordering::SeqCst);
                        if prev >= DEFAULT_MAX_OUTPUT_BYTES {
                            limit_ref.store(true, Ordering::SeqCst);
                            break;
                        }
                        let take = n.min(DEFAULT_MAX_OUTPUT_BYTES.saturating_sub(prev));
                        pending_tail.push_str(&String::from_utf8_lossy(&buf[..take]));

                        let mut saw_wait = false;
                        while let Some(pos) = pending_tail.find(INTERACTIVE_WAIT_MARKER) {
                            let before = pending_tail[..pos].to_string();
                            pending_tail.drain(..pos + marker_len);
                            saw_wait = true;
                            if let Ok(mut st) = inner_ref.lock() {
                                st.output.push_str(&before);
                                st.waiting_for_input = true;
                            }
                        }

                        // マーカー断片が残っていない安全範囲だけを即時フラッシュ
                        if !pending_tail.is_empty() {
                            if let Some(ctrl_pos) = pending_tail.rfind('\x1e') {
                                let safe_prefix = pending_tail[..ctrl_pos].to_string();
                                pending_tail.drain(..ctrl_pos);
                                if !safe_prefix.is_empty() {
                                    if let Ok(mut st) = inner_ref.lock() {
                                        st.output.push_str(&safe_prefix);
                                    }
                                }
                            } else {
                                let chunk = std::mem::take(&mut pending_tail);
                                if let Ok(mut st) = inner_ref.lock() {
                                    st.output.push_str(&chunk);
                                    if saw_wait {
                                        st.waiting_for_input = true;
                                    }
                                }
                            }
                        }

                        if prev + n >= DEFAULT_MAX_OUTPUT_BYTES {
                            limit_ref.store(true, Ordering::SeqCst);
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }

            if !pending_tail.is_empty() {
                let cleaned = pending_tail.replace(INTERACTIVE_WAIT_MARKER, "");
                if let Ok(mut st) = inner_ref.lock() {
                    st.output.push_str(&cleaned);
                }
            }
            done_ref.store(true, Ordering::SeqCst);
        });
    } else {
        stdout_done.store(true, Ordering::SeqCst);
    }

    // stderr リーダースレッド
    if let Some(mut err) = child.stderr.take() {
        let inner_ref = Arc::clone(&inner);
        let bytes_ref = Arc::clone(&total_bytes);
        let limit_ref = Arc::clone(&limit_hit);
        let done_ref = Arc::clone(&stderr_done);
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                match err.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let prev = bytes_ref.fetch_add(n, Ordering::SeqCst);
                        if prev >= DEFAULT_MAX_OUTPUT_BYTES {
                            limit_ref.store(true, Ordering::SeqCst);
                            break;
                        }
                        let take = n.min(DEFAULT_MAX_OUTPUT_BYTES.saturating_sub(prev));
                        let text = String::from_utf8_lossy(&buf[..take]).to_string();
                        if let Ok(mut st) = inner_ref.lock() {
                            st.error.push_str(&text);
                        }
                        if prev + n >= DEFAULT_MAX_OUTPUT_BYTES {
                            limit_ref.store(true, Ordering::SeqCst);
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
            done_ref.store(true, Ordering::SeqCst);
        });
    } else {
        stderr_done.store(true, Ordering::SeqCst);
    }

    // プロセス監視スレッド（入力待ち中は5秒計算タイムアウトを一時停止、最大5分寿命）
    let monitor_inner = Arc::clone(&inner);
    let monitor_limit = Arc::clone(&limit_hit);
    let monitor_out_done = Arc::clone(&stdout_done);
    let monitor_err_done = Arc::clone(&stderr_done);
    std::thread::spawn(move || {
        let session_start = Instant::now();
        let mut timed_out = false;
        let mut exit_success = false;
        let mut forced_stop = false;

        loop {
            let (is_cancelled, is_waiting, last_resume) = monitor_inner
                .lock()
                .map(|st| (st.cancelled, st.waiting_for_input, st.last_resume_at))
                .unwrap_or((true, false, Instant::now()));

            if is_cancelled || monitor_limit.load(Ordering::SeqCst) {
                forced_stop = true;
                job_guard.terminate_all();
                let _ = child.kill();
                kill_process_tree(pid);
                let _ = child.wait();
                break;
            }

            if session_start.elapsed() >= Duration::from_secs(INTERACTIVE_MAX_SESSION_SECS)
                || (!is_waiting && last_resume.elapsed() >= Duration::from_millis(DEFAULT_TIMEOUT_MS))
            {
                timed_out = true;
                forced_stop = true;
                job_guard.terminate_all();
                let _ = child.kill();
                kill_process_tree(pid);
                let _ = child.wait();
                break;
            }

            match child.try_wait() {
                Ok(Some(status)) => {
                    exit_success = status.success();
                    break;
                }
                Ok(None) => {
                    let wait_ms = if last_resume.elapsed() < Duration::from_millis(150) {
                        5
                    } else {
                        20
                    };
                    std::thread::sleep(Duration::from_millis(wait_ms));
                }
                Err(_) => {
                    forced_stop = true;
                    job_guard.terminate_all();
                    let _ = child.kill();
                    kill_process_tree(pid);
                    let _ = child.wait();
                    break;
                }
            }
        }
        drop(job_guard);

        let drain_limit = if forced_stop {
            Duration::from_millis(80)
        } else {
            Duration::from_millis(300)
        };
        let drain_start = Instant::now();
        while (!monitor_out_done.load(Ordering::SeqCst) || !monitor_err_done.load(Ordering::SeqCst))
            && drain_start.elapsed() < drain_limit
        {
            std::thread::sleep(Duration::from_millis(5));
        }

        let was_limit_hit = monitor_limit.load(Ordering::SeqCst);
        if let Ok(mut st) = monitor_inner.lock() {
            st.stdin.take();
            st.waiting_for_input = false;
            st.finished = true;
            st.output_truncated = was_limit_hit;

            if st.cancelled {
                st.execution_status = "stopped".to_string();
                st.success = false;
                if st.error.trim().is_empty() {
                    st.error = "実行を手動で停止しました。".to_string();
                }
            } else if was_limit_hit {
                st.execution_status = "output_limit".to_string();
                st.success = false;
                let msg = super::i18n::t("rust.executor.interactiveOutputLimit");
                if st.error.trim().is_empty() {
                    st.error = msg;
                } else {
                    st.error = format!("{}\n{}", st.error.trim_end(), msg);
                }
            } else if timed_out {
                st.execution_status = "timeout".to_string();
                st.success = false;
                st.error = super::i18n::t("rust.executor.interactiveTimeout");
            } else {
                st.execution_status = "completed".to_string();
                st.success = exit_success;
            }
            st.error_type = classify_python_error(&st.execution_status, &st.error, st.success);
        }
    });

    // input() なし短時間スクリプトの体感速度を保つため最大 120ms 先読み待機
    let quick_wait = Instant::now();
    while quick_wait.elapsed() < Duration::from_millis(120) {
        let poll = snapshot_interactive_poll(&inner);
        if poll.finished || poll.waiting_for_input {
            return Ok(poll);
        }
        tokio::time::sleep(Duration::from_millis(8)).await;
    }

    Ok(snapshot_interactive_poll(&inner))
}

/// 対話型セッションの現在出力・入力待ち状態・終了状態を取得する
#[tauri::command]
pub fn poll_interactive_session(session_id: String) -> Result<InteractiveSessionPoll, String> {
    let sess = interactive_session_slot()
        .lock()
        .map_err(|_| "セッションロック取得失敗".to_string())?
        .clone();
    match sess {
        Some(inner) => {
            let snap = snapshot_interactive_poll(&inner);
            if !session_id.is_empty() && snap.session_id != session_id {
                return Err("指定された実行セッションは終了しました。".to_string());
            }
            Ok(snap)
        }
        None => Err("実行中のセッションがありません。".to_string()),
    }
}

/// 対話型セッション（input() 入力待ち中）へ1行のユーザー入力を送信して処理を再開する
#[tauri::command]
pub async fn send_interactive_input(
    session_id: String,
    line: String,
) -> Result<InteractiveSessionPoll, String> {
    let sess = interactive_session_slot()
        .lock()
        .map_err(|_| "セッションロック取得失敗".to_string())?
        .clone()
        .ok_or_else(|| "実行中のセッションがありません。".to_string())?;

    {
        let mut st = sess
            .lock()
            .map_err(|_| "セッション状態ロック失敗".to_string())?;
        if !session_id.is_empty() && st.session_id != session_id {
            return Err("指定された実行セッションは既に終了しています。".to_string());
        }
        if st.finished {
            return Ok(InteractiveSessionPoll {
                session_id: st.session_id.clone(),
                output: st.output.clone(),
                error: st.error.clone(),
                waiting_for_input: false,
                finished: true,
                success: st.success,
                execution_status: st.execution_status.clone(),
                error_type: st.error_type.clone(),
                output_truncated: st.output_truncated,
            });
        }
        if let Some(ref mut stdin) = st.stdin {
            let payload = format!("{}\n", line.replace(['\r', '\n'], ""));
            stdin
                .write_all(payload.as_bytes())
                .map_err(|e| format!("入力送信エラー: {}", e))?;
            let _ = stdin.flush();
            // ターミナル風に入力した値もログへ改行付きで残す
            st.output.push_str(&format!("{}\n", line.replace(['\r', '\n'], "")));
            st.waiting_for_input = false;
            st.last_resume_at = Instant::now();
        } else {
            return Err("標準入力ストリームが既に閉じられています。".to_string());
        }
    }

    // 入力直後の出力や終了を最大 100ms 先読みして即時レスポンス
    let quick_wait = Instant::now();
    while quick_wait.elapsed() < Duration::from_millis(100) {
        let poll = snapshot_interactive_poll(&sess);
        if poll.finished || poll.waiting_for_input {
            return Ok(poll);
        }
        tokio::time::sleep(Duration::from_millis(8)).await;
    }

    Ok(snapshot_interactive_poll(&sess))
}

/// stdin 入力を Python の input() が EOF で詰まらないよう末尾改行付きで正規化する
fn normalize_stdin_input(stdin_input: Option<String>) -> Option<String> {
    stdin_input.and_then(|s| {
        if s.is_empty() {
            None
        } else if s.ends_with('\n') {
            Some(s)
        } else {
            Some(format!("{}\n", s))
        }
    })
}

#[tauri::command]
pub async fn run_python_code(
    code: String,
    stdin_input: Option<String>,
) -> Result<RunResult, String> {
    let wrapped = super::sandbox::build_sandboxed_python_bootstrap(Some(&code), None, None);
    let res = exec_python_async(
        vec!["-c".to_string(), wrapped],
        None,
        normalize_stdin_input(stdin_input),
        DEFAULT_TIMEOUT_MS,
        DEFAULT_MAX_OUTPUT_BYTES,
        true,
    )
    .await?;

    Ok(RunResult {
        output: res.output,
        error: res.error,
        success: res.success,
        execution_status: res.execution_status,
        error_type: res.error_type,
        output_truncated: res.output_truncated,
    })
}

#[tauri::command]
pub async fn run_project_file(
    project_dir: String,
    entry_file: String,
    stdin_input: Option<String>,
) -> Result<RunResult, String> {
    let trimmed = entry_file.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("無効なファイル名です".to_string());
    }

    let wrapped =
        super::sandbox::build_sandboxed_python_bootstrap(None, Some(trimmed), Some(&project_dir));
    let res = exec_python_async(
        vec!["-c".to_string(), wrapped],
        Some(project_dir),
        normalize_stdin_input(stdin_input),
        DEFAULT_TIMEOUT_MS,
        DEFAULT_MAX_OUTPUT_BYTES,
        true,
    )
    .await?;

    Ok(RunResult {
        output: res.output,
        error: res.error,
        success: res.success,
        execution_status: res.execution_status,
        error_type: res.error_type,
        output_truncated: res.output_truncated,
    })
}

#[tauri::command]
pub async fn grade_task_code(
    code: String,
    expected_output: String,
    stdin_input: Option<String>,
) -> Result<TaskGradeResult, String> {
    let wrapped = super::sandbox::build_sandboxed_python_bootstrap(Some(&code), None, None);
    let res = exec_python_async(
        vec!["-c".to_string(), wrapped],
        None,
        normalize_stdin_input(stdin_input),
        DEFAULT_TIMEOUT_MS,
        DEFAULT_MAX_OUTPUT_BYTES,
        true,
    )
    .await?;

    let norm_actual = res.output.replace("\r\n", "\n").trim().to_string();
    let norm_expected = expected_output.replace("\r\n", "\n").trim().to_string();

    let passed = res.success && (norm_actual == norm_expected);
    let score = if passed { 100 } else { 0 };
    let error_type = if passed {
        None
    } else if res.error_type.is_some() {
        res.error_type
    } else {
        Some("LogicError".to_string())
    };

    Ok(TaskGradeResult {
        passed,
        score,
        output: res.output,
        error: res.error,
        execution_status: res.execution_status,
        error_type,
        output_truncated: res.output_truncated,
    })
}

/// 要件チェック結果（項目別）
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RequirementCheckResult {
    pub req_id: String,
    pub description: String,
    pub max_points: u32,
    pub earned_points: u32,
    pub passed: bool,
}

/// テストケース実行結果（ケース別）
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TestCaseRunResult {
    pub case_id: String,
    /// "passed" / "failed" / "error" / "unevaluated"
    pub status: String,
    pub max_points: u32,
    pub earned_points: u32,
    pub expected_output: Option<String>,
    pub actual_output: Option<String>,
    pub error: Option<String>,
    pub is_hidden: bool,
}

/// 採点内訳（要件50 + 実行結果30 + コード妥当性20）
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EvaluationBreakdown {
    pub requirement: u32,
    pub execution_result: u32,
    pub code_validity: Option<u32>,
}

/// テスト集計サマリー
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TestSummary {
    pub passed: usize,
    pub failed: usize,
    pub unevaluated: usize,
    pub total: usize,
}

/// 2段階自動採点の正規結果スキーマ
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DetailedGradeResult {
    pub task_id: String,
    /// "completed" / "incomplete"
    pub evaluation_status: String,
    /// "completed" / "timeout" / "stopped" / "output_limit" / "environment_error"
    pub execution_status: String,
    pub is_passed: bool,
    pub score: u32,
    pub error_type: Option<String>,
    pub evaluation_breakdown: EvaluationBreakdown,
    pub tests: TestSummary,
    pub requirement_results: Vec<RequirementCheckResult>,
    pub test_case_results: Vec<TestCaseRunResult>,
    pub output: String,
    pub error: String,
    pub output_truncated: bool,
    pub ai_reason: Option<String>,
    pub ai_hardcoded: bool,
    pub feedback: String,
    pub evaluated_at: String,
}

/// Python コードから文字列リテラル外のコメント（# 以降）を除去する
fn strip_python_comments(code: &str) -> String {
    let mut out = String::with_capacity(code.len());
    for line in code.lines() {
        let mut in_single = false;
        let mut in_double = false;
        let mut escaped = false;
        let mut line_clean = String::new();

        for ch in line.chars() {
            if escaped {
                line_clean.push(ch);
                escaped = false;
                continue;
            }
            if ch == '\\' && (in_single || in_double) {
                line_clean.push(ch);
                escaped = true;
                continue;
            }
            if ch == '\'' && !in_double {
                in_single = !in_single;
                line_clean.push(ch);
                continue;
            }
            if ch == '"' && !in_single {
                in_double = !in_double;
                line_clean.push(ch);
                continue;
            }
            if ch == '#' && !in_single && !in_double {
                break;
            }
            line_clean.push(ch);
        }
        out.push_str(&line_clean);
        out.push('\n');
    }
    out
}

/// ASCII 識別子構成文字かどうか
fn is_ident_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// 単語境界付きでトークンが出現するか判定
fn contains_word_token(code: &str, token: &str) -> bool {
    if token.is_empty() {
        return false;
    }
    let bytes = code.as_bytes();
    let tlen = token.len();
    let mut start = 0;
    while let Some(pos) = code[start..].find(token) {
        let abs = start + pos;
        let before_ok = abs == 0 || !is_ident_char(bytes[abs - 1]);
        let after_idx = abs + tlen;
        let after_ok = after_idx >= bytes.len() || !is_ident_char(bytes[after_idx]);
        if before_ok && after_ok {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// 関数呼び出し `func(` の形で出現するか判定
fn contains_function_call(code: &str, func_name: &str) -> bool {
    if func_name.is_empty() {
        return false;
    }
    let bytes = code.as_bytes();
    let tlen = func_name.len();
    let mut start = 0;
    while let Some(pos) = code[start..].find(func_name) {
        let abs = start + pos;
        let before_ok = abs == 0 || !is_ident_char(bytes[abs - 1]);
        let mut idx = abs + tlen;
        while idx < bytes.len() && (bytes[idx] == b' ' || bytes[idx] == b'\t') {
            idx += 1;
        }
        if before_ok && idx < bytes.len() && bytes[idx] == b'(' {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// 1つの要件仕様を静的検証する
pub fn evaluate_requirement(clean_code: &str, req: &TaskRequirementSpec) -> RequirementCheckResult {
    let trimmed = clean_code.trim();
    let passed = match req.check_type.as_str() {
        "non_empty" => !trimmed.is_empty(),
        "contains_identifier" | "contains_keyword" => {
            !req.tokens.is_empty() && req.tokens.iter().all(|t| contains_word_token(clean_code, t))
        }
        "contains_call" => {
            !req.tokens.is_empty()
                && req.tokens.iter().all(|t| contains_function_call(clean_code, t))
        }
        "contains_any" => req.tokens.iter().any(|t| {
            if t.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                contains_word_token(clean_code, t)
            } else {
                clean_code.contains(t.as_str())
            }
        }),
        "contains_all" => {
            !req.tokens.is_empty() && req.tokens.iter().all(|t| clean_code.contains(t.as_str()))
        }
        "min_call_count" => {
            // tokens[0]: 関数名, tokens[1]: 最小回数
            let func = req.tokens.first().map(|s| s.as_str()).unwrap_or("");
            let min_count: usize = req
                .tokens
                .get(1)
                .and_then(|s| s.parse().ok())
                .unwrap_or(1);
            let mut count = 0usize;
            let mut cursor = 0usize;
            let bytes = clean_code.as_bytes();
            while !func.is_empty() {
                if let Some(pos) = clean_code[cursor..].find(func) {
                    let abs = cursor + pos;
                    let before_ok = abs == 0 || !is_ident_char(bytes[abs - 1]);
                    let mut idx = abs + func.len();
                    while idx < bytes.len() && (bytes[idx] == b' ' || bytes[idx] == b'\t') {
                        idx += 1;
                    }
                    if before_ok && idx < bytes.len() && bytes[idx] == b'(' {
                        count += 1;
                    }
                    cursor = abs + 1;
                } else {
                    break;
                }
            }
            count >= min_count
        }
        _ => !trimmed.is_empty(),
    };

    RequirementCheckResult {
        req_id: req.req_id.clone(),
        description: req.description.clone(),
        max_points: req.points,
        earned_points: if passed { req.points } else { 0 },
        passed,
    }
}

/// 配点整合検証（要件合計=50点、テスト合計=30点）
pub fn validate_grading_weights(
    requirements: &[TaskRequirementSpec],
    test_cases: &[TaskTestCaseSpec],
) -> Result<(), String> {
    if requirements.is_empty() {
        return Err("採点要件（50点分）が未設定のため採点を開始できません。".to_string());
    }
    let req_sum: u32 = requirements.iter().map(|r| r.points).sum();
    if req_sum != 50 {
        return Err(format!(
            "要件配点の合計が {} 点です（50点である必要があります）。",
            req_sum
        ));
    }

    if test_cases.is_empty() {
        return Err("テストケース（30点分）が未設定のため採点を開始できません。".to_string());
    }
    let test_sum: u32 = test_cases.iter().map(|t| t.points).sum();
    if test_sum != 30 {
        return Err(format!(
            "テストケース配点の合計が {} 点です（30点である必要があります）。",
            test_sum
        ));
    }
    Ok(())
}

/// 第2段階（AI妥当性評価）の非同期確定結果
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiGradeFinalizeResult {
    pub task_id: String,
    /// "completed" / "incomplete"
    pub evaluation_status: String,
    pub is_passed: bool,
    pub score: u32,
    pub code_validity: Option<u32>,
    pub error_type: Option<String>,
    pub ai_reason: Option<String>,
    pub ai_hardcoded: bool,
    pub feedback: String,
    pub evaluated_at: String,
}

/// 第1段階（機械的採点：要件50点 + テスト30点）のみを即時実行して返却する
/// UI は 1 秒以内に実行結果・要件・テスト結果を表示し、続けて第2段階（AI評価）を非同期実行する
#[tauri::command]
pub async fn grade_task_stage1(
    task_id: String,
    code: String,
    requirements: Vec<TaskRequirementSpec>,
    test_cases: Vec<TaskTestCaseSpec>,
    limits: Option<TaskLimitsSpec>,
) -> Result<DetailedGradeResult, String> {
    validate_grading_weights(&requirements, &test_cases)?;

    let timeout_ms = limits
        .as_ref()
        .map(|l| l.timeout_ms)
        .unwrap_or(DEFAULT_TIMEOUT_MS);
    let max_output_bytes = limits
        .as_ref()
        .map(|l| l.max_output_bytes)
        .unwrap_or(DEFAULT_MAX_OUTPUT_BYTES);

    // 1. 第1段階-A：要件達成度チェック（50点）
    let clean_code = strip_python_comments(&code);
    let requirement_results: Vec<RequirementCheckResult> = requirements
        .iter()
        .map(|req| evaluate_requirement(&clean_code, req))
        .collect();
    let requirement_score: u32 = requirement_results.iter().map(|r| r.earned_points).sum();

    // 2. 第1段階-B：テストケース実行（30点）
    let mut test_case_results = Vec::with_capacity(test_cases.len());
    let mut execution_result_score: u32 = 0;
    let mut passed_tests = 0usize;
    let mut failed_tests = 0usize;
    let mut unevaluated_tests = 0usize;

    let mut overall_exec_status = "completed".to_string();
    let mut first_exec_error_type: Option<String> = None;
    let mut combined_output = String::new();
    let mut combined_error = String::new();
    let mut any_output_truncated = false;
    let mut abort_remaining = false;

    for (idx, tc) in test_cases.iter().enumerate() {
        if abort_remaining {
            unevaluated_tests += 1;
            test_case_results.push(TestCaseRunResult {
                case_id: tc.case_id.clone(),
                status: "unevaluated".to_string(),
                max_points: tc.points,
                earned_points: 0,
                expected_output: if tc.is_hidden {
                    None
                } else {
                    Some(tc.expected_output.clone())
                },
                actual_output: None,
                error: None,
                is_hidden: tc.is_hidden,
            });
            continue;
        }

        let stdin_opt = normalize_stdin_input(if tc.input.is_empty() {
            None
        } else {
            Some(tc.input.clone())
        });

        let wrapped = super::sandbox::build_sandboxed_python_bootstrap(Some(&code), None, None);
        let run = exec_python_async(
            vec!["-c".to_string(), wrapped],
            None,
            stdin_opt,
            timeout_ms,
            max_output_bytes,
            true,
        )
        .await?;

        if idx == 0 || combined_output.is_empty() {
            combined_output = run.output.clone();
        }
        if combined_error.is_empty() && !run.error.trim().is_empty() {
            combined_error = run.error.clone();
        }
        if run.output_truncated {
            any_output_truncated = true;
        }

        if run.execution_status != "completed" {
            overall_exec_status = run.execution_status.clone();
            if first_exec_error_type.is_none() {
                first_exec_error_type = run.error_type.clone();
            }
            unevaluated_tests += 1;
            abort_remaining = true;

            test_case_results.push(TestCaseRunResult {
                case_id: tc.case_id.clone(),
                status: "unevaluated".to_string(),
                max_points: tc.points,
                earned_points: 0,
                expected_output: if tc.is_hidden {
                    None
                } else {
                    Some(tc.expected_output.clone())
                },
                actual_output: if tc.is_hidden {
                    None
                } else {
                    Some(run.output.clone())
                },
                error: Some(run.error.clone()),
                is_hidden: tc.is_hidden,
            });
            continue;
        }

        if !run.success {
            if first_exec_error_type.is_none() {
                first_exec_error_type = run.error_type.clone();
            }
            failed_tests += 1;
            if first_exec_error_type.as_deref() == Some("SyntaxError") {
                abort_remaining = true;
            }
            test_case_results.push(TestCaseRunResult {
                case_id: tc.case_id.clone(),
                status: "error".to_string(),
                max_points: tc.points,
                earned_points: 0,
                expected_output: if tc.is_hidden {
                    None
                } else {
                    Some(tc.expected_output.clone())
                },
                actual_output: if tc.is_hidden {
                    None
                } else {
                    Some(run.output.clone())
                },
                error: Some(run.error.clone()),
                is_hidden: tc.is_hidden,
            });
            continue;
        }

        let norm_actual = run.output.replace("\r\n", "\n").trim().to_string();
        let norm_expected = tc.expected_output.replace("\r\n", "\n").trim().to_string();

        if norm_actual == norm_expected {
            passed_tests += 1;
            execution_result_score += tc.points;
            test_case_results.push(TestCaseRunResult {
                case_id: tc.case_id.clone(),
                status: "passed".to_string(),
                max_points: tc.points,
                earned_points: tc.points,
                expected_output: if tc.is_hidden {
                    None
                } else {
                    Some(tc.expected_output.clone())
                },
                actual_output: if tc.is_hidden {
                    None
                } else {
                    Some(run.output.clone())
                },
                error: None,
                is_hidden: tc.is_hidden,
            });
        } else {
            failed_tests += 1;
            test_case_results.push(TestCaseRunResult {
                case_id: tc.case_id.clone(),
                status: "failed".to_string(),
                max_points: tc.points,
                earned_points: 0,
                expected_output: if tc.is_hidden {
                    None
                } else {
                    Some(tc.expected_output.clone())
                },
                actual_output: if tc.is_hidden {
                    None
                } else {
                    Some(run.output.clone())
                },
                error: None,
                is_hidden: tc.is_hidden,
            });
        }
    }

    let has_execution_error = overall_exec_status != "completed" || first_exec_error_type.is_some();
    let stage1_score = requirement_score + execution_result_score;

    let evaluation_status = if has_execution_error {
        "completed".to_string()
    } else {
        "pending_ai".to_string()
    };

    let error_type = if let Some(et) = first_exec_error_type {
        Some(et)
    } else if overall_exec_status == "stopped" {
        None
    } else if failed_tests > 0 {
        Some("LogicError".to_string())
    } else {
        None
    };

    let (ai_reason, feedback) = if overall_exec_status == "stopped" {
        (
            Some(super::i18n::t("rust.executor.manualStopAiReason")),
            super::i18n::t("rust.executor.manualStopFeedback"),
        )
    } else if has_execution_error {
        (
            Some(super::i18n::t("rust.executor.runtimeErrorAiReason")),
            super::i18n::t("rust.executor.runtimeErrorFeedback"),
        )
    } else {
        let stage1_str = stage1_score.to_string();
        (
            None,
            super::i18n::tf("rust.executor.stage1EvaluatingAi", &[("score", &stage1_str)]),
        )
    };

    Ok(DetailedGradeResult {
        task_id,
        evaluation_status,
        execution_status: overall_exec_status,
        is_passed: false,
        score: stage1_score,
        error_type,
        evaluation_breakdown: EvaluationBreakdown {
            requirement: requirement_score,
            execution_result: execution_result_score,
            code_validity: None,
        },
        tests: TestSummary {
            passed: passed_tests,
            failed: failed_tests,
            unevaluated: unevaluated_tests,
            total: test_cases.len(),
        },
        requirement_results,
        test_case_results,
        output: combined_output,
        error: combined_error,
        output_truncated: any_output_truncated,
        ai_reason,
        ai_hardcoded: false,
        feedback,
        evaluated_at: chrono::Local::now().to_rfc3339(),
    })
}

/// 第2段階（AIコード妥当性評価：20点）を実行し、バックエンド側で最終スコアと合否を決定する
/// AI利用回数（ai_usage_count）が 2 回以上の場合はスコアに関わらず不合格とする
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn finalize_task_grade_with_ai(
    task_id: String,
    task_title: String,
    task_description: String,
    expected_summary: String,
    code: String,
    requirement_score: u32,
    execution_result_score: u32,
    failed_tests: usize,
    is_kid_mode: Option<bool>,
    audience_mode: Option<String>,
    ai_usage_count: Option<u32>,
) -> Result<AiGradeFinalizeResult, String> {
    let locale = super::i18n::resolve_locale(audience_mode.as_deref(), is_kid_mode);
    let req_clamped = requirement_score.min(50);
    let exec_clamped = execution_result_score.min(30);
    let stage1_score = req_clamped + exec_clamped;
    let ai_usage = ai_usage_count.unwrap_or(0);
    let disqualified_by_ai = ai_usage >= 2;

    match super::ai::evaluate_code_validity_with_ai(
        &code,
        &task_title,
        &task_description,
        &expected_summary,
        locale,
    )
    .await
    {
        Ok(eval) => {
            let total = (stage1_score + eval.score).min(100);
            let is_passed = total >= 80 && !disqualified_by_ai;
            let error_type = if disqualified_by_ai {
                None
            } else if is_passed && failed_tests == 0 {
                None
            } else if !is_passed || failed_tests > 0 {
                Some("LogicError".to_string())
            } else {
                None
            };
            let feedback = if disqualified_by_ai {
                format!(
                    "スコアは {} 点でしたが、AI を {} 回使用したため今回は合格になりません（AI利用は1回まで）。「白紙から自力で再挑戦」で合格を目指そう！",
                    total, ai_usage
                )
            } else if is_passed {
                format!("合格おめでとう！（{}点） {}", total, eval.reason)
            } else {
                format!(
                    "現在 {} 点（合格ライン 80点）です。要件チェックや出力の差分を見直して再挑戦しよう！",
                    total
                )
            };

            Ok(AiGradeFinalizeResult {
                task_id,
                evaluation_status: "completed".to_string(),
                is_passed,
                score: total,
                code_validity: Some(eval.score),
                error_type,
                ai_reason: Some(eval.reason),
                ai_hardcoded: eval.is_hardcoded,
                feedback,
                evaluated_at: chrono::Local::now().to_rfc3339(),
            })
        }
        Err(err_reason) => Ok(AiGradeFinalizeResult {
            task_id,
            evaluation_status: "incomplete".to_string(),
            is_passed: false,
            score: stage1_score,
            code_validity: None,
            error_type: Some("AIError".to_string()),
            ai_reason: Some(err_reason),
            ai_hardcoded: false,
            feedback: format!(
                "第1段階（機械的採点）は {}/80 点でした。ローカルAIが未接続のため最終採点は未完了（incomplete）です。Ollama起動後に再試行できます。",
                stage1_score
            ),
            evaluated_at: chrono::Local::now().to_rfc3339(),
        }),
    }
}

/// 2段階自動採点コマンド（第1段階: 要件50点 + テスト30点 / 第2段階: AI妥当性20点）
/// 合否は仕様に基づきバックエンド側で決定する。
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn grade_task_detailed(
    task_id: String,
    task_title: String,
    task_description: String,
    code: String,
    requirements: Vec<TaskRequirementSpec>,
    test_cases: Vec<TaskTestCaseSpec>,
    limits: Option<TaskLimitsSpec>,
    is_kid_mode: Option<bool>,
    audience_mode: Option<String>,
) -> Result<DetailedGradeResult, String> {
    let mut stage1 = grade_task_stage1(
        task_id.clone(),
        code.clone(),
        requirements,
        test_cases.clone(),
        limits,
    )
    .await?;

    if stage1.evaluation_status == "pending_ai" {
        let expected_summary = test_cases
            .first()
            .map(|t| t.expected_output.clone())
            .unwrap_or_default();
        let finalized = finalize_task_grade_with_ai(
            task_id,
            task_title,
            task_description,
            expected_summary,
            code,
            stage1.evaluation_breakdown.requirement,
            stage1.evaluation_breakdown.execution_result,
            stage1.tests.failed,
            is_kid_mode,
            audience_mode,
            None,
        )
        .await?;

        stage1.evaluation_status = finalized.evaluation_status;
        stage1.is_passed = finalized.is_passed;
        stage1.score = finalized.score;
        stage1.evaluation_breakdown.code_validity = finalized.code_validity;
        stage1.error_type = finalized.error_type;
        stage1.ai_reason = finalized.ai_reason;
        stage1.ai_hardcoded = finalized.ai_hardcoded;
        stage1.feedback = finalized.feedback;
        stage1.evaluated_at = finalized.evaluated_at;
    }

    Ok(stage1)
}

#[tauri::command]
pub async fn check_python_syntax(code: String) -> Result<SyntaxCheckResult, String> {
    let script = format!(
        "import sys\ntry:\n    compile({:?}, '<string>', 'exec')\nexcept SyntaxError as e:\n    sys.stderr.write(str(e))\n    sys.exit(1)",
        code
    );
    match exec_python_async(
        vec!["-c".to_string(), script],
        None,
        None,
        3_000,
        65_536,
        false,
    )
    .await
    {
        Ok(res) => {
            if res.success {
                Ok(SyntaxCheckResult {
                    has_error: false,
                    error_message: String::new(),
                })
            } else {
                Ok(SyntaxCheckResult {
                    has_error: true,
                    error_message: res.error.trim().to_string(),
                })
            }
        }
        Err(e) => Ok(SyntaxCheckResult {
            has_error: true,
            error_message: e,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_grading_weights() {
        let reqs_ok = vec![
            TaskRequirementSpec {
                req_id: "r1".into(),
                description: "req1".into(),
                points: 25,
                check_type: "non_empty".into(),
                tokens: vec![],
            },
            TaskRequirementSpec {
                req_id: "r2".into(),
                description: "req2".into(),
                points: 25,
                check_type: "non_empty".into(),
                tokens: vec![],
            },
        ];
        let tcs_ok = vec![TaskTestCaseSpec {
            case_id: "t1".into(),
            input: "".into(),
            expected_output: "hello".into(),
            points: 30,
            is_hidden: false,
        }];
        assert!(validate_grading_weights(&reqs_ok, &tcs_ok).is_ok());

        let tcs_ng = vec![TaskTestCaseSpec {
            case_id: "t1".into(),
            input: "".into(),
            expected_output: "hello".into(),
            points: 20,
            is_hidden: false,
        }];
        assert!(validate_grading_weights(&reqs_ok, &tcs_ng).is_err());
    }

    #[test]
    fn test_requirement_evaluation_ignores_comments_and_respects_boundaries() {
        let code = "# if age = 10\ndiff = 5\nprint('ok')\n";
        let clean = strip_python_comments(code);

        // コメント内の age や if は検出しない（diff の一部にもマッチしない）
        let req_if = TaskRequirementSpec {
            req_id: "r_if".into(),
            description: "if".into(),
            points: 20,
            check_type: "contains_keyword".into(),
            tokens: vec!["if".into()],
        };
        assert!(!evaluate_requirement(&clean, &req_if).passed);

        let req_age = TaskRequirementSpec {
            req_id: "r_age".into(),
            description: "age".into(),
            points: 20,
            check_type: "contains_identifier".into(),
            tokens: vec!["age".into()],
        };
        assert!(!evaluate_requirement(&clean, &req_age).passed);

        let req_print = TaskRequirementSpec {
            req_id: "r_print".into(),
            description: "print".into(),
            points: 20,
            check_type: "contains_call".into(),
            tokens: vec!["print".into()],
        };
        assert!(evaluate_requirement(&clean, &req_print).passed);
    }

    #[test]
    fn test_classify_python_error_six_types() {
        assert_eq!(
            classify_python_error("timeout", "", false).as_deref(),
            Some("Timeout")
        );
        assert_eq!(
            classify_python_error("environment_error", "", false).as_deref(),
            Some("EnvironmentError")
        );
        assert_eq!(
            classify_python_error("completed", "SyntaxError: invalid syntax", false).as_deref(),
            Some("SyntaxError")
        );
        assert_eq!(
            classify_python_error("completed", "NameError: name 'x' is not defined", false)
                .as_deref(),
            Some("RuntimeError")
        );
        assert_eq!(classify_python_error("completed", "", true), None);
        assert_eq!(classify_python_error("stopped", "", false), None);
    }

    #[test]
    fn test_output_limit_stops_large_output() {
        // Python が利用可能な環境であれば、出力上限超過で確実に打ち切られることを検証
        let res = exec_python_blocking(
            vec!["-c".into(), "print('A' * 50000)".into()],
            None,
            None,
            3_000,
            4_096,
            false,
        );
        if res.execution_status != "environment_error" {
            assert_eq!(res.execution_status, "output_limit");
            assert!(res.output_truncated);
            assert!(res.output.len() <= 4_096);
        }
    }

    #[test]
    fn test_ac10_sandbox_blocks_network_external_file_and_subprocess() {
        // 1. 外部ネットワーク通信の遮断検証
        let net_code = "import socket\ns = socket.socket()\ns.connect(('1.1.1.1', 80))";
        let wrapped_net =
            super::super::sandbox::build_sandboxed_python_bootstrap(Some(net_code), None, None);
        let res_net = exec_python_blocking(
            vec!["-c".into(), wrapped_net],
            None,
            None,
            3_000,
            65_536,
            false,
        );
        if res_net.execution_status != "environment_error" {
            assert!(!res_net.success);
            assert!(
                res_net.error.contains("PermissionError"),
                "ネットワーク遮断エラーが期待されます: {}",
                res_net.error
            );
        }

        // 2. プロジェクト外ファイル読取の遮断検証
        let file_code = "open('C:/Windows/System32/drivers/etc/hosts', 'r').read()";
        let wrapped_file =
            super::super::sandbox::build_sandboxed_python_bootstrap(Some(file_code), None, None);
        let res_file = exec_python_blocking(
            vec!["-c".into(), wrapped_file],
            None,
            None,
            3_000,
            65_536,
            false,
        );
        if res_file.execution_status != "environment_error" {
            assert!(!res_file.success);
            assert!(
                res_file.error.contains("PermissionError"),
                "外部ファイル遮断エラーが期待されます: {}",
                res_file.error
            );
        }

        // 3. サブプロセス起動の遮断検証
        let proc_code = "import subprocess\nsubprocess.run(['cmd', '/c', 'echo hi'])";
        let wrapped_proc =
            super::super::sandbox::build_sandboxed_python_bootstrap(Some(proc_code), None, None);
        let res_proc = exec_python_blocking(
            vec!["-c".into(), wrapped_proc],
            None,
            None,
            3_000,
            65_536,
            false,
        );
        if res_proc.execution_status != "environment_error" {
            assert!(!res_proc.success);
            assert!(
                res_proc.error.contains("PermissionError"),
                "サブプロセス遮断エラーが期待されます: {}",
                res_proc.error
            );
        }
    }

    #[test]
    fn test_ac11_sandbox_allows_project_import_and_local_file() {
        let tmp = std::env::temp_dir().join(format!("codelab_ac11_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        std::fs::write(tmp.join("helper.py"), "def greet():\n    return 'OK_IMPORT'\n").unwrap();
        std::fs::write(
            tmp.join("main.py"),
            "import helper\nwith open('note.txt', 'w', encoding='utf-8') as f:\n    f.write(helper.greet())\nwith open('note.txt', 'r', encoding='utf-8') as f:\n    print(f.read())\n",
        )
        .unwrap();

        let dir_str = tmp.to_string_lossy().to_string();
        let wrapped = super::super::sandbox::build_sandboxed_python_bootstrap(
            None,
            Some("main.py"),
            Some(&dir_str),
        );
        let res = exec_python_blocking(
            vec!["-c".into(), wrapped],
            Some(dir_str),
            None,
            3_000,
            65_536,
            false,
        );
        let _ = std::fs::remove_dir_all(&tmp);

        if res.execution_status != "environment_error" {
            assert!(res.success, "プロジェクト内実行エラー: {}", res.error);
            assert_eq!(res.output.trim(), "OK_IMPORT");
        }
    }

    #[test]
    fn test_stdin_input_function_support() {
        let code = "name = input()\nprint('こんにちは、' + name + 'さん')\n";
        let wrapped = super::super::sandbox::build_sandboxed_python_bootstrap(Some(code), None, None);
        let res = exec_python_blocking(
            vec!["-c".into(), wrapped],
            None,
            normalize_stdin_input(Some("たろう".to_string())),
            3_000,
            65_536,
            false,
        );
        if res.execution_status != "environment_error" {
            assert!(res.success, "stdin実行エラー: {}", res.error);
            assert_eq!(res.output.trim(), "こんにちは、たろうさん");
        }
    }
}
