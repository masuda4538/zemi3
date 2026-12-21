use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Runtime};

/// programming 用 SQLite テーブル定義（起動時の appdb::setup に加えて安全のため初回保証にも使用）
const PROGRAMMING_SQLITE_SCHEMA: &str = include_str!("sqlite.sql");
static SCHEMA_ENSURED: AtomicBool = AtomicBool::new(false);

fn normalize_user_id(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        "guest".to_string()
    } else {
        trimmed.to_string()
    }
}

/// 本体の SQLite プールを取得し、初回のみ IF NOT EXISTS スキーマの存在を保証する
async fn get_sqlite_pool() -> Result<&'static sqlx::SqlitePool, String> {
    let pool = crate::local::pool()?;
    if !SCHEMA_ENSURED.load(Ordering::Acquire) {
        sqlx::raw_sql(PROGRAMMING_SQLITE_SCHEMA)
            .execute(pool)
            .await
            .map_err(|e| format!("programming SQLite テーブル初期化エラー: {}", e))?;
        SCHEMA_ENSURED.store(true, Ordering::Release);
    }
    Ok(pool)
}

#[derive(Serialize, Deserialize, Clone, Debug, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SqliteStudyLogRow {
    pub record_id: String,
    pub user_id: String,
    pub timestamp: String,
    pub language: String,
    pub mode: String,
    pub task_id: Option<String>,
    pub task_num_id: Option<i64>,
    pub project_name: Option<String>,
    pub title: String,
    pub status_text: String,
    pub badge_class: String,
    pub is_passed: bool,
    pub score: Option<i64>,
    pub evaluation_status: String,
    pub error_type: Option<String>,
    pub caller_file: Option<String>,
    pub caller_line: Option<i64>,
    pub error_file: Option<String>,
    pub error_line: Option<i64>,
    pub code_hash: Option<String>,
    pub memo: String,
    pub sync_status: String,
    pub sync_error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SqliteTaskProgressRow {
    pub user_id: String,
    pub task_id: i64,
    pub draft_code: String,
    pub is_passed: bool,
    pub best_score: Option<i64>,
    pub passed_code: Option<String>,
    pub ai_usage_count: i64,
    pub updated_at: String,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SqliteTaskProgressPatch {
    pub user_id: String,
    pub task_id: i64,
    pub draft_code: Option<String>,
    pub is_passed: Option<bool>,
    pub best_score: Option<i64>,
    pub passed_code: Option<String>,
    pub ai_usage_count: Option<i64>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SqliteSyncStatusUpdate {
    pub record_id: String,
    pub sync_status: String,
    pub sync_error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SqliteChatMessageRow {
    pub message_id: i64,
    pub role: String,
    pub content: String,
    pub source: String,
    pub created_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProgrammingSqliteSnapshot {
    pub ready: bool,
    pub db_path: String,
    pub user_id: String,
    pub study_logs: Vec<SqliteStudyLogRow>,
    pub task_progress: Vec<SqliteTaskProgressRow>,
    pub dict_favorites: Vec<String>,
    pub settings: HashMap<String, String>,
}

/// 起動時・ユーザー切替時に SQLite から CodeLab の全ローカルデータを一括取得する
#[tauri::command]
pub async fn sqlite_load_snapshot(user_id: String) -> Result<ProgrammingSqliteSnapshot, String> {
    let uid = normalize_user_id(&user_id);
    let pool = get_sqlite_pool().await?;

    // ログイン中は本人レコード＋未統合ゲスト記録も合わせて取得する（AC-08 ゲスト統合対応）
    let study_logs: Vec<SqliteStudyLogRow> = if uid == "guest" {
        sqlx::query_as::<_, SqliteStudyLogRow>(
            "SELECT record_id, user_id, timestamp, language, mode, task_id, task_num_id, project_name, \
                    title, status_text, badge_class, is_passed, score, evaluation_status, error_type, \
                    caller_file, caller_line, error_file, error_line, code_hash, memo, sync_status, sync_error \
             FROM programming_study_logs \
             WHERE user_id = 'guest' \
             ORDER BY timestamp DESC \
             LIMIT 200",
        )
        .fetch_all(pool)
        .await
        .map_err(|e| format!("学習履歴の読込に失敗しました: {}", e))?
    } else {
        sqlx::query_as::<_, SqliteStudyLogRow>(
            "SELECT record_id, user_id, timestamp, language, mode, task_id, task_num_id, project_name, \
                    title, status_text, badge_class, is_passed, score, evaluation_status, error_type, \
                    caller_file, caller_line, error_file, error_line, code_hash, memo, sync_status, sync_error \
             FROM programming_study_logs \
             WHERE user_id = ? OR user_id = 'guest' \
             ORDER BY timestamp DESC \
             LIMIT 200",
        )
        .bind(&uid)
        .fetch_all(pool)
        .await
        .map_err(|e| format!("学習履歴の読込に失敗しました: {}", e))?
    };

    let task_progress: Vec<SqliteTaskProgressRow> = sqlx::query_as::<_, SqliteTaskProgressRow>(
        "SELECT user_id, task_id, draft_code, is_passed, best_score, passed_code, ai_usage_count, updated_at \
         FROM programming_task_progress \
         WHERE user_id = ? \
         ORDER BY task_id ASC",
    )
    .bind(&uid)
    .fetch_all(pool)
    .await
    .map_err(|e| format!("課題進捗の読込に失敗しました: {}", e))?;

    let dict_favorites: Vec<String> = sqlx::query_scalar(
        "SELECT dict_id FROM programming_dict_favorites WHERE user_id = ? ORDER BY created_at ASC",
    )
    .bind(&uid)
    .fetch_all(pool)
    .await
    .map_err(|e| format!("辞書お気に入りの読込に失敗しました: {}", e))?;

    let setting_rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT setting_key, setting_value FROM programming_user_settings WHERE user_id = ?",
    )
    .bind(&uid)
    .fetch_all(pool)
    .await
    .map_err(|e| format!("設定の読込に失敗しました: {}", e))?;

    let mut settings = HashMap::new();
    for (k, v) in setting_rows {
        settings.insert(k, v);
    }

    Ok(ProgrammingSqliteSnapshot {
        ready: true,
        db_path: crate::local::path(),
        user_id: uid,
        study_logs,
        task_progress,
        dict_favorites,
        settings,
    })
}

async fn upsert_single_log<'e, E>(executor: E, rec: &SqliteStudyLogRow) -> Result<(), sqlx::Error>
where
    E: sqlx::Executor<'e, Database = sqlx::Sqlite>,
{
    let uid = normalize_user_id(&rec.user_id);
    sqlx::query(
        "INSERT INTO programming_study_logs ( \
            record_id, user_id, timestamp, language, mode, task_id, task_num_id, project_name, \
            title, status_text, badge_class, is_passed, score, evaluation_status, error_type, \
            caller_file, caller_line, error_file, error_line, code_hash, memo, sync_status, sync_error \
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
         ON CONFLICT(record_id) DO UPDATE SET \
            user_id = excluded.user_id, \
            timestamp = excluded.timestamp, \
            language = excluded.language, \
            mode = excluded.mode, \
            task_id = excluded.task_id, \
            task_num_id = excluded.task_num_id, \
            project_name = excluded.project_name, \
            title = excluded.title, \
            status_text = excluded.status_text, \
            badge_class = excluded.badge_class, \
            is_passed = excluded.is_passed, \
            score = excluded.score, \
            evaluation_status = excluded.evaluation_status, \
            error_type = excluded.error_type, \
            caller_file = excluded.caller_file, \
            caller_line = excluded.caller_line, \
            error_file = excluded.error_file, \
            error_line = excluded.error_line, \
            code_hash = COALESCE(excluded.code_hash, programming_study_logs.code_hash), \
            memo = excluded.memo, \
            sync_status = excluded.sync_status, \
            sync_error = excluded.sync_error",
    )
    .bind(&rec.record_id)
    .bind(&uid)
    .bind(&rec.timestamp)
    .bind(&rec.language)
    .bind(&rec.mode)
    .bind(&rec.task_id)
    .bind(rec.task_num_id)
    .bind(&rec.project_name)
    .bind(&rec.title)
    .bind(&rec.status_text)
    .bind(&rec.badge_class)
    .bind(if rec.is_passed { 1i64 } else { 0i64 })
    .bind(rec.score)
    .bind(&rec.evaluation_status)
    .bind(&rec.error_type)
    .bind(&rec.caller_file)
    .bind(rec.caller_line)
    .bind(&rec.error_file)
    .bind(rec.error_line)
    .bind(&rec.code_hash)
    .bind(&rec.memo)
    .bind(&rec.sync_status)
    .bind(&rec.sync_error)
    .execute(executor)
    .await?;
    Ok(())
}

/// 学習履歴1件を SQLite へ保存（UPSERT）する
#[tauri::command]
pub async fn sqlite_upsert_study_log(record: SqliteStudyLogRow) -> Result<(), String> {
    if record.record_id.trim().is_empty() {
        return Err("recordId が空です。".to_string());
    }
    let pool = get_sqlite_pool().await?;
    upsert_single_log(pool, &record)
        .await
        .map_err(|e| format!("学習履歴の保存に失敗しました: {}", e))?;
    Ok(())
}

/// 学習履歴をトランザクションで一括保存（初回 localStorage からの移行や一括更新に使用）
#[tauri::command]
pub async fn sqlite_upsert_study_logs_batch(records: Vec<SqliteStudyLogRow>) -> Result<usize, String> {
    if records.is_empty() {
        return Ok(0);
    }
    let pool = get_sqlite_pool().await?;
    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("SQLite トランザクション開始エラー: {}", e))?;
    let mut saved = 0usize;
    for rec in &records {
        if rec.record_id.trim().is_empty() {
            continue;
        }
        upsert_single_log(&mut *tx, rec)
            .await
            .map_err(|e| format!("学習履歴の一括保存に失敗しました: {}", e))?;
        saved += 1;
    }
    tx.commit()
        .await
        .map_err(|e| format!("SQLite コミットエラー: {}", e))?;
    Ok(saved)
}

/// 学習履歴の同期ステータス（synced / pending / failed）を SQLite へ反映する
#[tauri::command]
pub async fn sqlite_update_study_log_sync(updates: Vec<SqliteSyncStatusUpdate>) -> Result<usize, String> {
    if updates.is_empty() {
        return Ok(0);
    }
    let pool = get_sqlite_pool().await?;
    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("SQLite トランザクション開始エラー: {}", e))?;
    let mut count = 0usize;
    for upd in &updates {
        if upd.record_id.trim().is_empty() {
            continue;
        }
        sqlx::query(
            "UPDATE programming_study_logs SET sync_status = ?, sync_error = ? WHERE record_id = ?",
        )
        .bind(&upd.sync_status)
        .bind(&upd.sync_error)
        .bind(&upd.record_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("同期状態の更新に失敗しました: {}", e))?;
        count += 1;
    }
    tx.commit()
        .await
        .map_err(|e| format!("SQLite コミットエラー: {}", e))?;
    Ok(count)
}

/// ゲスト（guest）の学習履歴をログインユーザーへ統合する
#[tauri::command]
pub async fn sqlite_merge_guest_logs(target_user_id: String) -> Result<u64, String> {
    let uid = normalize_user_id(&target_user_id);
    if uid == "guest" {
        return Ok(0);
    }
    let pool = get_sqlite_pool().await?;
    let res = sqlx::query(
        "UPDATE programming_study_logs \
         SET user_id = ?, sync_status = 'pending', sync_error = NULL \
         WHERE user_id = 'guest'",
    )
    .bind(&uid)
    .execute(pool)
    .await
    .map_err(|e| format!("ゲスト記録の統合に失敗しました: {}", e))?;
    Ok(res.rows_affected())
}

/// 指定ユーザーの学習履歴を SQLite から全削除する
#[tauri::command]
pub async fn sqlite_clear_study_logs(user_id: String) -> Result<(), String> {
    let uid = normalize_user_id(&user_id);
    let pool = get_sqlite_pool().await?;
    if uid == "guest" {
        sqlx::query("DELETE FROM programming_study_logs WHERE user_id = 'guest'")
            .execute(pool)
            .await
            .map_err(|e| format!("学習履歴の削除に失敗しました: {}", e))?;
    } else {
        sqlx::query("DELETE FROM programming_study_logs WHERE user_id = ? OR user_id = 'guest'")
            .bind(&uid)
            .execute(pool)
            .await
            .map_err(|e| format!("学習履歴の削除に失敗しました: {}", e))?;
    }
    Ok(())
}

/// 課題の進捗（編集中コード・合格状態・最高点・合格時コード・AI利用回数）を部分更新付きで SQLite へ保存する
#[tauri::command]
pub async fn sqlite_save_task_progress(patch: SqliteTaskProgressPatch) -> Result<(), String> {
    let uid = normalize_user_id(&patch.user_id);
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now();

    let existing: Option<SqliteTaskProgressRow> = sqlx::query_as::<_, SqliteTaskProgressRow>(
        "SELECT user_id, task_id, draft_code, is_passed, best_score, passed_code, ai_usage_count, updated_at \
         FROM programming_task_progress \
         WHERE user_id = ? AND task_id = ?",
    )
    .bind(&uid)
    .bind(patch.task_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| format!("課題進捗の参照に失敗しました: {}", e))?;

    let draft_code = patch
        .draft_code
        .or_else(|| existing.as_ref().map(|r| r.draft_code.clone()))
        .unwrap_or_default();
    let is_passed = match patch.is_passed {
        Some(v) => v || existing.as_ref().map(|r| r.is_passed).unwrap_or(false),
        None => existing.as_ref().map(|r| r.is_passed).unwrap_or(false),
    };
    let best_score = match (patch.best_score, existing.as_ref().and_then(|r| r.best_score)) {
        (Some(new_s), Some(old_s)) => Some(new_s.clamp(0, 100).max(old_s)),
        (Some(new_s), None) => Some(new_s.clamp(0, 100)),
        (None, old) => old,
    };
    let passed_code = patch
        .passed_code
        .or_else(|| existing.as_ref().and_then(|r| r.passed_code.clone()));
    let ai_usage_count = patch
        .ai_usage_count
        .unwrap_or_else(|| existing.as_ref().map(|r| r.ai_usage_count).unwrap_or(0))
        .max(0);

    sqlx::query(
        "INSERT INTO programming_task_progress ( \
            user_id, task_id, draft_code, is_passed, best_score, passed_code, ai_usage_count, updated_at \
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?) \
         ON CONFLICT(user_id, task_id) DO UPDATE SET \
            draft_code = excluded.draft_code, \
            is_passed = excluded.is_passed, \
            best_score = excluded.best_score, \
            passed_code = excluded.passed_code, \
            ai_usage_count = excluded.ai_usage_count, \
            updated_at = excluded.updated_at",
    )
    .bind(&uid)
    .bind(patch.task_id)
    .bind(&draft_code)
    .bind(if is_passed { 1i64 } else { 0i64 })
    .bind(best_score)
    .bind(&passed_code)
    .bind(ai_usage_count)
    .bind(&now)
    .execute(pool)
    .await
    .map_err(|e| format!("課題進捗の保存に失敗しました: {}", e))?;

    Ok(())
}

/// 構文辞書のお気に入り一覧を SQLite へトランザクション保存する
#[tauri::command]
pub async fn sqlite_save_dict_favorites(user_id: String, dict_ids: Vec<String>) -> Result<(), String> {
    let uid = normalize_user_id(&user_id);
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now();

    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("SQLite トランザクション開始エラー: {}", e))?;

    sqlx::query("DELETE FROM programming_dict_favorites WHERE user_id = ?")
        .bind(&uid)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("辞書お気に入りの更新に失敗しました: {}", e))?;

    for id in &dict_ids {
        let trimmed = id.trim();
        if trimmed.is_empty() {
            continue;
        }
        sqlx::query(
            "INSERT OR IGNORE INTO programming_dict_favorites (user_id, dict_id, created_at) VALUES (?, ?, ?)",
        )
        .bind(&uid)
        .bind(trimmed)
        .bind(&now)
        .execute(&mut *tx)
        .await
        .map_err(|e| format!("辞書お気に入りの保存に失敗しました: {}", e))?;
    }

    tx.commit()
        .await
        .map_err(|e| format!("SQLite コミットエラー: {}", e))?;
    Ok(())
}

/// ユーザー設定（キー＆JSON文字列）を SQLite へ保存する
#[tauri::command]
pub async fn sqlite_save_setting(
    user_id: String,
    setting_key: String,
    setting_value: String,
) -> Result<(), String> {
    let uid = normalize_user_id(&user_id);
    let key = setting_key.trim();
    if key.is_empty() {
        return Err("settingKey が空です。".to_string());
    }
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now();

    sqlx::query(
        "INSERT INTO programming_user_settings (user_id, setting_key, setting_value, updated_at) \
         VALUES (?, ?, ?, ?) \
         ON CONFLICT(user_id, setting_key) DO UPDATE SET \
            setting_value = excluded.setting_value, \
            updated_at = excluded.updated_at",
    )
    .bind(&uid)
    .bind(key)
    .bind(&setting_value)
    .bind(&now)
    .execute(pool)
    .await
    .map_err(|e| format!("設定の保存に失敗しました: {}", e))?;
    Ok(())
}

/// 指定ターゲット（課題またはプロジェクト）の AI チャット履歴を SQLite から読み込む
#[tauri::command]
pub async fn sqlite_load_chat_history(
    user_id: String,
    target_key: String,
) -> Result<Vec<SqliteChatMessageRow>, String> {
    let uid = normalize_user_id(&user_id);
    let tkey = target_key.trim();
    if tkey.is_empty() {
        return Ok(vec![]);
    }
    let pool = get_sqlite_pool().await?;

    let mut rows: Vec<SqliteChatMessageRow> = sqlx::query_as::<_, SqliteChatMessageRow>(
        "SELECT message_id, role, content, source, created_at \
         FROM programming_chat_messages \
         WHERE user_id = ? AND target_key = ? \
         ORDER BY message_id DESC \
         LIMIT 50",
    )
    .bind(&uid)
    .bind(tkey)
    .fetch_all(pool)
    .await
    .map_err(|e| format!("チャット履歴の読込に失敗しました: {}", e))?;
    rows.reverse();
    Ok(rows)
}

/// AI チャットメッセージ1件を SQLite へ追記する
#[tauri::command]
pub async fn sqlite_append_chat_message(
    user_id: String,
    target_key: String,
    role: String,
    content: String,
    source: String,
) -> Result<(), String> {
    let uid = normalize_user_id(&user_id);
    let tkey = target_key.trim();
    if tkey.is_empty() || content.trim().is_empty() {
        return Ok(());
    }
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now_ms();

    sqlx::query(
        "INSERT INTO programming_chat_messages (user_id, target_key, role, content, source, created_at) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&uid)
    .bind(tkey)
    .bind(role.trim())
    .bind(&content)
    .bind(source.trim())
    .bind(&now)
    .execute(pool)
    .await
    .map_err(|e| format!("チャット履歴の保存に失敗しました: {}", e))?;
    Ok(())
}

/// 指定ターゲットの AI チャット履歴を SQLite から削除する
#[tauri::command]
pub async fn sqlite_clear_chat_history(user_id: String, target_key: String) -> Result<(), String> {
    let uid = normalize_user_id(&user_id);
    let tkey = target_key.trim();
    if tkey.is_empty() {
        return Ok(());
    }
    let pool = get_sqlite_pool().await?;
    sqlx::query("DELETE FROM programming_chat_messages WHERE user_id = ? AND target_key = ?")
        .bind(&uid)
        .bind(tkey)
        .execute(pool)
        .await
        .map_err(|e| format!("チャット履歴の削除に失敗しました: {}", e))?;
    Ok(())
}

// ===================================================================
// 問題マスタ（programming_problems：JSONファイルパス＋一覧用メタデータ管理）
// ===================================================================

#[derive(Serialize, Deserialize, Clone, Debug, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SqliteProblemRow {
    pub task_id: String,
    pub problem_num_id: i64,
    pub json_path: String,
    pub title: String,
    pub description: String,
    pub category: String,
    pub difficulty: String,
    pub diff_label: String,
    pub estimated_time: String,
    pub language: String,
    pub related_dict_ids: String,
    pub is_custom: bool,
    pub sort_order: i64,
    pub created_by: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

fn build_problem_json_rel_path(file_name: &str) -> String {
    format!("problems/{}", file_name.trim().trim_start_matches('/'))
}

fn extract_problem_fields(
    file_name: &str,
    val: &serde_json::Value,
    created_by: Option<&str>,
) -> Option<(
    String,
    i64,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    String,
    i64,
    i64,
    Option<String>,
)> {
    if !val.is_object() {
        return None;
    }
    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("task_unknown");
    let task_id = val
        .get("taskId")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(stem)
        .to_string();
    let problem_num_id = val.get("id").and_then(|v| v.as_i64()).unwrap_or(0);
    let json_path = build_problem_json_rel_path(file_name);
    let title = val
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or(&task_id)
        .to_string();
    let description = val
        .get("desc")
        .or_else(|| val.get("description"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let category = val
        .get("category")
        .and_then(|v| v.as_str())
        .unwrap_or("output")
        .to_string();
    let difficulty = val
        .get("difficulty")
        .and_then(|v| v.as_str())
        .unwrap_or("easy")
        .to_string();
    let diff_label = val
        .get("diffLabel")
        .and_then(|v| v.as_str())
        .unwrap_or(match difficulty.as_str() {
            "medium" => "中級",
            "hard" => "上級",
            _ => "初級",
        })
        .to_string();
    let estimated_time = val
        .get("time")
        .and_then(|v| v.as_str())
        .unwrap_or("5分")
        .to_string();
    let language = val
        .get("language")
        .and_then(|v| v.as_str())
        .unwrap_or("python")
        .to_string();
    let related_dict_ids = val
        .get("relatedDictIds")
        .map(|v| v.to_string())
        .unwrap_or_else(|| "[]".to_string());
    let is_custom = if val
        .get("isCustomScenario")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
    {
        1i64
    } else {
        0i64
    };
    let sort_order = val
        .get("sortOrder")
        .and_then(|v| v.as_i64())
        .unwrap_or(problem_num_id);
    let creator = created_by
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "guest")
        .or_else(|| {
            val.get("createdBy")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        });

    Some((
        task_id,
        problem_num_id,
        json_path,
        title,
        description,
        category,
        difficulty,
        diff_label,
        estimated_time,
        language,
        related_dict_ids,
        is_custom,
        sort_order,
        creator,
    ))
}

async fn upsert_problem_row_exec<'e, E>(
    executor: E,
    file_name: &str,
    problem: &serde_json::Value,
    created_by: Option<&str>,
    now: &str,
) -> Result<Option<String>, sqlx::Error>
where
    E: sqlx::Executor<'e, Database = sqlx::Sqlite>,
{
    let Some((
        task_id,
        problem_num_id,
        json_path,
        title,
        description,
        category,
        difficulty,
        diff_label,
        estimated_time,
        language,
        related_dict_ids,
        is_custom,
        sort_order,
        creator,
    )) = extract_problem_fields(file_name, problem, created_by)
    else {
        return Ok(None);
    };

    sqlx::query(
        "INSERT INTO programming_problems ( \
            task_id, problem_num_id, json_path, title, description, category, difficulty, \
            diff_label, estimated_time, language, related_dict_ids, is_custom, sort_order, \
            created_by, created_at, updated_at \
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
         ON CONFLICT(task_id) DO UPDATE SET \
            problem_num_id = excluded.problem_num_id, \
            json_path = excluded.json_path, \
            title = excluded.title, \
            description = excluded.description, \
            category = excluded.category, \
            difficulty = excluded.difficulty, \
            diff_label = excluded.diff_label, \
            estimated_time = excluded.estimated_time, \
            language = excluded.language, \
            related_dict_ids = excluded.related_dict_ids, \
            is_custom = excluded.is_custom, \
            sort_order = excluded.sort_order, \
            created_by = COALESCE(excluded.created_by, programming_problems.created_by), \
            updated_at = excluded.updated_at",
    )
    .bind(&task_id)
    .bind(problem_num_id)
    .bind(&json_path)
    .bind(&title)
    .bind(&description)
    .bind(&category)
    .bind(&difficulty)
    .bind(&diff_label)
    .bind(&estimated_time)
    .bind(&language)
    .bind(&related_dict_ids)
    .bind(is_custom)
    .bind(sort_order)
    .bind(&creator)
    .bind(now)
    .bind(now)
    .execute(executor)
    .await?;

    Ok(Some(task_id))
}

/// 問題 JSON ファイル保存時に programming_problems テーブルへ自動 UPSERT する内部ヘルパー
pub(crate) async fn upsert_problem_metadata_from_json(
    file_name: &str,
    problem: &serde_json::Value,
    created_by: Option<&str>,
) -> Result<(), String> {
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now();
    upsert_problem_row_exec(pool, file_name, problem, created_by, &now)
        .await
        .map_err(|e| format!("問題テーブルの更新に失敗しました: {}", e))?;
    Ok(())
}

/// 問題 JSON ファイル削除時に programming_problems テーブルからも削除する内部ヘルパー
pub(crate) async fn delete_problem_metadata_by_filename(file_name: &str) -> Result<(), String> {
    let pool = get_sqlite_pool().await?;
    let rel_path = build_problem_json_rel_path(file_name);
    sqlx::query("DELETE FROM programming_problems WHERE json_path = ?")
        .bind(&rel_path)
        .execute(pool)
        .await
        .map_err(|e| format!("問題テーブルからの削除に失敗しました: {}", e))?;
    Ok(())
}

/// 専用問題フォルダ（problems/）内の全 JSON をスキャンし、programming_problems テーブルへ自動同期して一覧を返す
#[tauri::command]
pub async fn sqlite_sync_problems_from_dir<R: Runtime>(
    app: AppHandle<R>,
) -> Result<Vec<SqliteProblemRow>, String> {
    let dir = super::workspace::get_problems_root(&app)?;
    let pool = get_sqlite_pool().await?;
    let now = crate::local::now();

    let mut active_task_ids: HashSet<String> = HashSet::new();
    let mut tx = pool
        .begin()
        .await
        .map_err(|e| format!("SQLite トランザクション開始エラー: {}", e))?;

    if dir.exists() {
        for entry in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(fname) = entry.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            if !fname.to_ascii_lowercase().ends_with(".json") {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&path) else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
                continue;
            };
            if let Ok(Some(tid)) = upsert_problem_row_exec(&mut *tx, &fname, &val, None, &now).await {
                active_task_ids.insert(tid);
            }
        }
    }

    // フォルダから削除された問題JSONに対応する古いレコードを整理
    if !active_task_ids.is_empty() {
        let existing_ids: Vec<String> =
            sqlx::query_scalar("SELECT task_id FROM programming_problems")
                .fetch_all(&mut *tx)
                .await
                .unwrap_or_default();
        for old_id in existing_ids {
            if !active_task_ids.contains(&old_id) {
                let _ = sqlx::query("DELETE FROM programming_problems WHERE task_id = ?")
                    .bind(&old_id)
                    .execute(&mut *tx)
                    .await;
            }
        }
    }

    tx.commit()
        .await
        .map_err(|e| format!("SQLite コミットエラー: {}", e))?;

    sqlite_list_problems().await
}

/// SQLite の programming_problems テーブルから問題マスタ一覧（json_path 付き）を取得する
#[tauri::command]
pub async fn sqlite_list_problems() -> Result<Vec<SqliteProblemRow>, String> {
    let pool = get_sqlite_pool().await?;
    sqlx::query_as::<_, SqliteProblemRow>(
        "SELECT task_id, problem_num_id, json_path, title, description, category, difficulty, \
                diff_label, estimated_time, language, related_dict_ids, is_custom, sort_order, \
                created_by, created_at, updated_at \
         FROM programming_problems \
         ORDER BY sort_order ASC, problem_num_id ASC, task_id ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| format!("問題一覧の読込に失敗しました: {}", e))
}

/// programming_problems テーブルの json_path を参照して該当する問題 JSON 本文を読み込む
#[tauri::command]
pub async fn sqlite_load_problem_json<R: Runtime>(
    app: AppHandle<R>,
    task_id: String,
) -> Result<serde_json::Value, String> {
    let tid = task_id.trim();
    if tid.is_empty() {
        return Err("taskId を指定してください。".to_string());
    }
    let pool = get_sqlite_pool().await?;
    let json_path: Option<String> =
        sqlx::query_scalar("SELECT json_path FROM programming_problems WHERE task_id = ?")
            .bind(tid)
            .fetch_optional(pool)
            .await
            .map_err(|e| format!("問題パスの取得に失敗しました: {}", e))?;

    let rel_path = json_path.ok_or_else(|| format!("問題 '{}' が DB に見つかりません。", tid))?;
    let file_name = Path::new(&rel_path)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "無効な json_path です。".to_string())?;
    let safe_name = super::workspace::normalize_problem_filename(file_name)?;
    let dir = super::workspace::get_problems_root(&app)?;
    let full_path = dir.join(&safe_name);
    let raw = fs::read_to_string(&full_path)
        .map_err(|e| format!("問題JSONファイル '{}' の読込に失敗しました: {}", rel_path, e))?;
    serde_json::from_str::<serde_json::Value>(&raw)
        .map_err(|e| format!("問題JSONファイル '{}' の形式が不正です: {}", rel_path, e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sqlite_schema_follows_programming_prefix_rule() {
        // すべての CREATE TABLE / CREATE INDEX 名が programming_ で始まることを検証
        for line in PROGRAMMING_SQLITE_SCHEMA.lines() {
            let trimmed = line.trim();
            let upper = trimmed.to_ascii_uppercase();
            if upper.starts_with("CREATE TABLE IF NOT EXISTS ") {
                let rest = trimmed["CREATE TABLE IF NOT EXISTS ".len()..].trim();
                let name = rest.split(|c: char| c.is_whitespace() || c == '(').next().unwrap_or("");
                assert!(
                    name.starts_with("programming_"),
                    "テーブル名 '{}' が programming_ で始まっていません",
                    name
                );
            } else if upper.starts_with("CREATE INDEX IF NOT EXISTS ") {
                let rest = trimmed["CREATE INDEX IF NOT EXISTS ".len()..].trim();
                let name = rest.split_whitespace().next().unwrap_or("");
                assert!(
                    name.starts_with("programming_"),
                    "インデックス名 '{}' が programming_ で始まっていません",
                    name
                );
            }
            assert!(
                !upper.starts_with("DROP "),
                "sqlite.sql に DROP 文を含めてはいけません"
            );
        }
    }
}
