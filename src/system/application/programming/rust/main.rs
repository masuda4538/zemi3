mod ai;
mod executor;
mod i18n;
mod local_db;
mod sandbox;
mod sync;
mod workspace;

use ai::*;
use executor::*;
use i18n::*;
use local_db::*;
use sync::*;
use workspace::*;

#[tauri::command]
fn ping() -> String {
    "プログラム学習の Rust が動いています".into()
}

crate::commands![
    ping,
    get_locale_json,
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
    cancel_ai_execution,
    check_ai_status,
    get_ai_models_dir,
    open_ai_models_dir,
    list_local_gguf_models,
    register_and_use_gguf_model,
    select_active_ai_model,
    start_ai_model_download,
    get_ai_model_download_status,
    cancel_ai_model_download,
    sync_study_logs,
    fetch_cloud_study_summary,
    sqlite_load_snapshot,
    sqlite_upsert_study_log,
    sqlite_upsert_study_logs_batch,
    sqlite_update_study_log_sync,
    sqlite_merge_guest_logs,
    sqlite_clear_study_logs,
    sqlite_save_task_progress,
    sqlite_save_dict_favorites,
    sqlite_save_setting,
    sqlite_load_chat_history,
    sqlite_append_chat_message,
    sqlite_clear_chat_history,
    sqlite_sync_problems_from_dir,
    sqlite_list_problems,
    sqlite_load_problem_json,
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
