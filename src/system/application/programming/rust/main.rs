mod ai;
mod executor;
mod sandbox;
mod sync;
mod workspace;

use ai::*;
use executor::*;
use sync::*;
use workspace::*;

#[tauri::command]
fn ping() -> String {
    "プログラム学習の Rust が動いています".into()
}

crate::commands![
    ping,
    run_python_code,
    run_project_file,
    start_interactive_project,
    poll_interactive_session,
    send_interactive_input,
    stop_python_execution,
    grade_task_code,
    grade_task_stage1,
    finalize_task_grade_with_ai,
    grade_task_detailed,
    check_python_syntax,
    ask_ai_hint,
    chat_with_ai,
    check_ai_status,
    start_ai_model_download,
    get_ai_model_download_status,
    cancel_ai_model_download,
    sync_study_logs,
    fetch_cloud_study_summary,
    list_projects,
    ensure_project_dir,
    update_project_metadata,
    save_project_file,
    save_all_project_files,
    read_project_file,
    list_project_files,
    delete_project_dir,
    get_problems_dir,
    list_problem_files,
    save_problem_file,
    delete_problem_file,
];
