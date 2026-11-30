mod ai;
mod executor;
mod workspace;

use ai::*;
use executor::*;
use workspace::*;

#[tauri::command]
fn ping() -> String {
    "プログラム学習の Rust が動いています".into()
}

crate::commands![
    ping,
    run_python_code,
    run_project_file,
    grade_task_code,
    check_python_syntax,
    ask_ai_hint,
    check_ai_status,
    list_projects,
    ensure_project_dir,
    save_project_file,
    save_all_project_files,
    read_project_file,
    list_project_files,
    delete_project_dir,
];
