use std::process::Child;

/// メモリ制限の既定値（1プロセスあたり 256 MiB / Job全体 384 MiB）
pub const SANDBOX_PROCESS_MEMORY_BYTES: usize = 256 * 1024 * 1024;
pub const SANDBOX_JOB_MEMORY_BYTES: usize = 384 * 1024 * 1024;
/// 同時起動可能な子プロセス数上限（フォークボム防止）
pub const SANDBOX_MAX_ACTIVE_PROCESSES: u32 = 4;

/// OS レベルの実行隔離ハンドル（Windows Job Object ラッパー）
/// Drop 時に所属プロセスツリー全体を確実に強制終了する
pub struct ProcessSandboxGuard {
    #[cfg(target_os = "windows")]
    job_handle: *mut std::ffi::c_void,
    #[allow(dead_code)]
    applied: bool,
}

#[cfg(target_os = "windows")]
unsafe impl Send for ProcessSandboxGuard {}

#[cfg(target_os = "windows")]
mod win_job {
    use std::ffi::c_void;

    pub type Handle = *mut c_void;
    pub type Bool = i32;

    pub const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    pub const JOB_OBJECT_LIMIT_ACTIVE_PROCESS: u32 = 0x0000_0008;
    pub const JOB_OBJECT_LIMIT_PROCESS_MEMORY: u32 = 0x0000_0100;
    pub const JOB_OBJECT_LIMIT_JOB_MEMORY: u32 = 0x0000_0200;
    pub const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;

    #[repr(C)]
    #[derive(Default)]
    pub struct JobObjectBasicLimitInformation {
        pub per_process_user_time_limit: i64,
        pub per_job_user_time_limit: i64,
        pub limit_flags: u32,
        pub minimum_working_set_size: usize,
        pub maximum_working_set_size: usize,
        pub active_process_limit: u32,
        pub affinity: usize,
        pub priority_class: u32,
        pub scheduling_class: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    pub struct IoCounters {
        pub read_operation_count: u64,
        pub write_operation_count: u64,
        pub other_operation_count: u64,
        pub read_transfer_count: u64,
        pub write_transfer_count: u64,
        pub other_transfer_count: u64,
    }

    #[repr(C)]
    #[derive(Default)]
    pub struct JobObjectExtendedLimitInformation {
        pub basic_limit_information: JobObjectBasicLimitInformation,
        pub io_info: IoCounters,
        pub process_memory_limit: usize,
        pub job_memory_limit: usize,
        pub peak_process_memory_used: usize,
        pub peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        pub fn CreateJobObjectW(lp_job_attributes: *const c_void, lp_name: *const u16) -> Handle;
        pub fn SetInformationJobObject(
            h_job: Handle,
            job_object_information_class: u32,
            lp_job_object_information: *const c_void,
            cb_job_object_information_length: u32,
        ) -> Bool;
        pub fn AssignProcessToJobObject(h_job: Handle, h_process: Handle) -> Bool;
        pub fn TerminateJobObject(h_job: Handle, u_exit_code: u32) -> Bool;
        pub fn CloseHandle(h_object: Handle) -> Bool;
    }
}

impl ProcessSandboxGuard {
    /// 子プロセスを Windows Job Object に紐づけ、メモリ・プロセス数・終了時強制掃除を適用する
    pub fn attach(child: &Child) -> Self {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::io::AsRawHandle;
            use win_job::*;

            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job.is_null() {
                    return Self {
                        job_handle: std::ptr::null_mut(),
                        applied: false,
                    };
                }

                let mut info = JobObjectExtendedLimitInformation::default();
                info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                    | JOB_OBJECT_LIMIT_ACTIVE_PROCESS
                    | JOB_OBJECT_LIMIT_PROCESS_MEMORY
                    | JOB_OBJECT_LIMIT_JOB_MEMORY;
                info.basic_limit_information.active_process_limit = SANDBOX_MAX_ACTIVE_PROCESSES;
                info.process_memory_limit = SANDBOX_PROCESS_MEMORY_BYTES;
                info.job_memory_limit = SANDBOX_JOB_MEMORY_BYTES;

                let ok_set = SetInformationJobObject(
                    job,
                    JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                    (&info as *const JobObjectExtendedLimitInformation).cast(),
                    std::mem::size_of::<JobObjectExtendedLimitInformation>() as u32,
                );

                if ok_set == 0 {
                    CloseHandle(job);
                    return Self {
                        job_handle: std::ptr::null_mut(),
                        applied: false,
                    };
                }

                let proc_handle = child.as_raw_handle();
                let ok_assign = AssignProcessToJobObject(job, proc_handle);
                if ok_assign == 0 {
                    CloseHandle(job);
                    return Self {
                        job_handle: std::ptr::null_mut(),
                        applied: false,
                    };
                }

                Self {
                    job_handle: job,
                    applied: true,
                }
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let _ = child;
            Self { applied: false }
        }
    }

    /// OS レベル隔離（Job Object）が適用できたか
    #[allow(dead_code)]
    pub fn is_applied(&self) -> bool {
        self.applied
    }

    /// 所属する全プロセスツリーを OS レベルで即座に終了する
    pub fn terminate_all(&self) {
        #[cfg(target_os = "windows")]
        {
            if !self.job_handle.is_null() {
                unsafe {
                    win_job::TerminateJobObject(self.job_handle, 1);
                }
            }
        }
    }
}

impl Drop for ProcessSandboxGuard {
    fn drop(&mut self) {
        #[cfg(target_os = "windows")]
        {
            if !self.job_handle.is_null() {
                unsafe {
                    // KILL_ON_JOB_CLOSE により CloseHandle で全子プロセスも一掃される
                    win_job::CloseHandle(self.job_handle);
                }
                self.job_handle = std::ptr::null_mut();
            }
        }
    }
}

/// Python 3.8+ の解除不可監査フック（sys.addaudithook）を用いた多層防御ブートストラップを生成する
/// - 外部ネットワーク通信の遮断（socket / urllib / http.client）
/// - サブプロセス・OSコマンド・ctypes の遮断（os.system / subprocess / ctypes）
/// - ファイルアクセスの制限（許可ディレクトリ内のみ。課題演習時はユーザーファイルアクセス禁止）
pub fn build_sandboxed_python_bootstrap(
    inline_code: Option<&str>,
    entry_file: Option<&str>,
    allowed_project_dir: Option<&str>,
) -> String {
    let code_json = serde_json::to_string(&inline_code).unwrap_or_else(|_| "null".to_string());
    let entry_json = serde_json::to_string(&entry_file).unwrap_or_else(|_| "null".to_string());
    let root_json =
        serde_json::to_string(&allowed_project_dir).unwrap_or_else(|_| "null".to_string());

    format!(
        r#"import os as _os, sys as _sys, json as _json, traceback as _tb

_INLINE_CODE = _json.loads({code_json:?})
_ENTRY_FILE = _json.loads({entry_json:?})
_ALLOWED_ROOT_RAW = _json.loads({root_json:?})
_ALLOWED_ROOT = _os.path.normcase(_os.path.realpath(_ALLOWED_ROOT_RAW)) if _ALLOWED_ROOT_RAW else None

# 標準ライブラリ読み込み専用の許可ルート（import と traceback 表示を維持）
_STDLIB_ROOTS = []
for _p in (
    getattr(_sys, "prefix", None),
    getattr(_sys, "base_prefix", None),
    getattr(_sys, "exec_prefix", None),
    getattr(_sys, "base_exec_prefix", None),
    _os.path.dirname(_os.__file__),
):
    if _p:
        _norm = _os.path.normcase(_os.path.realpath(_p))
        if _norm not in _STDLIB_ROOTS:
            _STDLIB_ROOTS.append(_norm)

def _is_within(path_str, base_norm):
    if not base_norm:
        return False
    try:
        target = _os.path.normcase(_os.path.realpath(path_str))
        return target == base_norm or target.startswith(base_norm + _os.sep)
    except Exception:
        return False

def _is_stdlib_path(path_str):
    for _base in _STDLIB_ROOTS:
        if _is_within(path_str, _base):
            return True
    return False

def _check_path_access(raw_path, write_mode=False):
    if isinstance(raw_path, int):
        if raw_path in (0, 1, 2):
            return
        raise PermissionError("安全のため外部のファイル記述子にはアクセスできません。")
    if isinstance(raw_path, bytes):
        raw_path = raw_path.decode("utf-8", "replace")
    if not isinstance(raw_path, str):
        raw_path = _os.fspath(raw_path)
    if _ALLOWED_ROOT and _is_within(raw_path, _ALLOWED_ROOT):
        return
    if (not write_mode) and _is_stdlib_path(raw_path):
        return
    raise PermissionError("安全のため許可されたプロジェクトフォルダ外のファイルにはアクセスできません。")

_NET_EVENTS = (
    "socket.connect",
    "socket.bind",
    "socket.sendto",
    "socket.sendmsg",
    "socket.getaddrinfo",
    "socket.gethostbyname",
    "socket.gethostbyaddr",
    "socket.getnameinfo",
    "urllib.Request",
    "http.client.connect",
    "ftplib.connect",
    "smtplib.connect",
)
_PROC_EVENTS = (
    "os.system",
    "os.posix_spawn",
    "os.spawn",
    "os.exec",
    "os.startfile",
    "subprocess.Popen",
    "ctypes.dlopen",
    "ctypes.dlsym",
    "ctypes.call_function",
    "winreg.OpenKey",
    "winreg.CreateKey",
    "winreg.DeleteKey",
    "winreg.SetValue",
)
_WRITE_FILE_EVENTS = (
    "os.remove",
    "os.rmdir",
    "os.mkdir",
    "os.chmod",
    "os.chown",
    "os.truncate",
    "os.utime",
    "shutil.rmtree",
    "shutil.chown",
)
_READ_DIR_EVENTS = (
    "os.listdir",
    "os.scandir",
    "glob.glob",
    "pathlib.Path.glob",
)
_WRITE_O_FLAGS = (
    getattr(_os, "O_WRONLY", 0)
    | getattr(_os, "O_RDWR", 0)
    | getattr(_os, "O_CREAT", 0)
    | getattr(_os, "O_TRUNC", 0)
    | getattr(_os, "O_APPEND", 0)
)

_SANDBOX_ACTIVE = False

def _codelab_audit_hook(event, args):
    if not _SANDBOX_ACTIVE:
        return
    if event in _NET_EVENTS:
        raise PermissionError("安全のため外部ネットワークへの通信は禁止されています。")
    if event in _PROC_EVENTS:
        raise PermissionError("安全のため外部コマンドや子プロセスの起動は禁止されています。")
    if event == "open":
        path_arg = args[0] if len(args) > 0 else None
        mode_arg = args[1] if len(args) > 1 else None
        flags_arg = args[2] if len(args) > 2 else 0
        is_write = False
        if isinstance(mode_arg, str) and any(c in mode_arg for c in ("w", "a", "x", "+")):
            is_write = True
        if isinstance(flags_arg, int) and (flags_arg & _WRITE_O_FLAGS):
            is_write = True
        _check_path_access(path_arg, write_mode=is_write)
    elif event in _WRITE_FILE_EVENTS:
        if len(args) > 0 and args[0] is not None:
            _check_path_access(args[0], write_mode=True)
    elif event in ("os.rename", "shutil.copyfile", "shutil.copymode", "shutil.copystat"):
        if len(args) > 0 and args[0] is not None:
            _check_path_access(args[0], write_mode=False)
        if len(args) > 1 and args[1] is not None:
            _check_path_access(args[1], write_mode=True)
    elif event in _READ_DIR_EVENTS:
        target = args[0] if (len(args) > 0 and args[0] is not None) else "."
        _check_path_access(target, write_mode=False)

# 実行コードの読み込み（自由制作ファイル時はフック有効化前にソースを読み、プロジェクトフォルダを sys.path 先頭へ）
if _ENTRY_FILE is not None:
    _target_dir = _ALLOWED_ROOT_RAW or _os.getcwd()
    if _target_dir not in _sys.path:
        _sys.path.insert(0, _target_dir)
    _entry_path = _os.path.join(_target_dir, _ENTRY_FILE)
    with open(_entry_path, "r", encoding="utf-8") as _f:
        _SOURCE = _f.read()
    _FILENAME = _entry_path
else:
    _SOURCE = _INLINE_CODE or ""
    _FILENAME = "<string>"

_sys.addaudithook(_codelab_audit_hook)
_USER_GLOBALS = {{"__name__": "__main__", "__file__": _FILENAME}}

try:
    _COMPILED = compile(_SOURCE, _FILENAME, "exec")
    _SANDBOX_ACTIVE = True
    exec(_COMPILED, _USER_GLOBALS)
except SystemExit as _se:
    _SANDBOX_ACTIVE = False
    raise _se
except BaseException:
    _SANDBOX_ACTIVE = False
    _exc_type, _exc_val, _exc_tb = _sys.exc_info()
    # ブートストラップ自身の先頭フレームを省いてユーザーコード起点の Traceback のみ出力
    if _exc_tb is not None and _exc_tb.tb_next is not None:
        _exc_tb = _exc_tb.tb_next
    _tb.print_exception(_exc_type, _exc_val, _exc_tb)
    _sys.exit(1)
"#
    )
}

/// 対話型実行（自由制作のリアルタイム input() 対応）向けブートストラップを生成する
/// - input() 到達時に専用マーカー（\x1eCODELAB_WAIT_INPUT\x1e）を stdout へ即時出力して入力待ちを通知
/// - OS隔離（Job Object）＋ sys.addaudithook の多層防御は通常実行と同一基準で維持
pub fn build_interactive_python_bootstrap(
    entry_file: &str,
    allowed_project_dir: &str,
) -> String {
    let base = build_sandboxed_python_bootstrap(None, Some(entry_file), Some(allowed_project_dir));
    let interactive_patch = r#"import builtins as _builtins
_ORIG_INPUT = _builtins.input
def _codelab_interactive_input(prompt=""):
    if prompt:
        _sys.stdout.write(str(prompt))
    _sys.stdout.flush()
    _sys.stdout.write("\x1eCODELAB_WAIT_INPUT\x1e")
    _sys.stdout.flush()
    _line = _sys.stdin.readline()
    if _line == "":
        raise EOFError("EOF when reading a line")
    _val = _line.rstrip("\r\n")
    _sys.stdout.write(_val + "\n")
    _sys.stdout.flush()
    return _val
_builtins.input = _codelab_interactive_input
_sys.addaudithook(_codelab_audit_hook)"#;

    base.replace("_sys.addaudithook(_codelab_audit_hook)", interactive_patch)
}
