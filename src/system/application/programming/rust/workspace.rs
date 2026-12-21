use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};

const PROJECT_META_FILE: &str = "project.json";

/// プロジェクトメタデータ（project.json 正規スキーマ + 任意シナリオ）
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMetadata {
    pub project_id: String,
    pub project_name: String,
    pub entry_file: String,
    pub files: Vec<String>,
    #[serde(default)]
    pub desc: String,
    #[serde(default)]
    pub scenario: String,
    pub updated_at: String,
}

/// プロジェクト一覧返却用構造体（後方互換フィールド + メタデータ）
#[derive(Serialize)]
pub struct ProjectInfo {
    pub name: String,
    pub files: HashMap<String, String>,
    pub project_id: String,
    pub entry_file: String,
    pub desc: String,
    pub scenario: String,
    pub updated_at: String,
}

/// アプリ専用のプロジェクト保存ルート（app_data_dir/projects）を取得
fn get_projects_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("projects");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

/// パストラバーサル（.. や区切り文字）を弾いて安全なパスを組み立てる
pub fn safe_join(base: &Path, sub: &str) -> Result<PathBuf, String> {
    let trimmed = sub.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("無効な名前が含まれています".to_string());
    }
    Ok(base.join(trimmed))
}

/// 指定プロジェクトフォルダ内の .py ファイル一覧を取得（ソート済み）
fn collect_py_filenames(proj_dir: &Path) -> Vec<String> {
    let mut names = Vec::new();
    if let Ok(entries) = fs::read_dir(proj_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            if let Some(fname) = entry.file_name().to_str() {
                if fname.ends_with(".py") {
                    names.push(fname.to_string());
                }
            }
        }
    }
    names.sort();
    names
}

/// 既存の project.json を読み込む（存在しない・破損時は None）
pub fn read_project_metadata(proj_dir: &Path) -> Option<ProjectMetadata> {
    let meta_path = proj_dir.join(PROJECT_META_FILE);
    let raw = fs::read_to_string(meta_path).ok()?;
    serde_json::from_str::<ProjectMetadata>(&raw).ok()
}

/// project.json を最新状態（ファイル一覧・概要・シナリオ・ISO 8601 更新日時）で保存する
pub fn write_project_metadata(
    proj_dir: &Path,
    project_name: &str,
    desc_override: Option<&str>,
    scenario_override: Option<&str>,
) -> Result<ProjectMetadata, String> {
    let existing = read_project_metadata(proj_dir);
    let files = collect_py_filenames(proj_dir);
    let entry_file = if files.iter().any(|f| f == "main.py") {
        "main.py".to_string()
    } else {
        existing
            .as_ref()
            .map(|m| m.entry_file.clone())
            .filter(|e| files.iter().any(|f| f == e))
            .or_else(|| files.first().cloned())
            .unwrap_or_else(|| "main.py".to_string())
    };

    let meta = ProjectMetadata {
        project_id: existing
            .as_ref()
            .map(|m| m.project_id.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("proj_{}", project_name)),
        project_name: project_name.to_string(),
        entry_file,
        files,
        desc: desc_override
            .map(|s| s.to_string())
            .or_else(|| existing.as_ref().map(|m| m.desc.clone()))
            .unwrap_or_else(|| "ローカルに保存されたプロジェクト".to_string()),
        scenario: scenario_override
            .map(|s| s.to_string())
            .or_else(|| existing.map(|m| m.scenario))
            .unwrap_or_default(),
        updated_at: chrono::Local::now().to_rfc3339(),
    };

    let json = serde_json::to_string_pretty(&meta).map_err(|e| e.to_string())?;
    fs::write(proj_dir.join(PROJECT_META_FILE), json)
        .map_err(|e| format!("project.json の保存失敗: {}", e))?;

    Ok(meta)
}

/// 保存済みの全プロジェクトとその .py ファイル中身・メタデータをまとめて取得
#[tauri::command]
pub fn list_projects<R: Runtime>(app: AppHandle<R>) -> Result<Vec<ProjectInfo>, String> {
    let root = get_projects_root(&app)?;
    let mut projects = Vec::new();

    for entry in fs::read_dir(&root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = entry.file_name().to_str().map(|s| s.to_string()) else {
            continue;
        };

        let mut files = HashMap::new();
        if let Ok(sub_entries) = fs::read_dir(&path) {
            for sub in sub_entries.flatten() {
                let sub_path = sub.path();
                if !sub_path.is_file() {
                    continue;
                }
                let Some(fname) = sub.file_name().to_str().map(|s| s.to_string()) else {
                    continue;
                };
                if !fname.ends_with(".py") {
                    continue;
                }
                if let Ok(content) = fs::read_to_string(&sub_path) {
                    files.insert(fname, content);
                }
            }
        }

        let meta = read_project_metadata(&path).unwrap_or_else(|| ProjectMetadata {
            project_id: format!("proj_{}", name),
            project_name: name.clone(),
            entry_file: if files.contains_key("main.py") {
                "main.py".to_string()
            } else {
                files.keys().next().cloned().unwrap_or_else(|| "main.py".to_string())
            },
            files: files.keys().cloned().collect(),
            desc: "ローカルに保存されたプロジェクト".to_string(),
            scenario: String::new(),
            updated_at: chrono::Local::now().to_rfc3339(),
        });

        projects.push(ProjectInfo {
            name,
            files,
            project_id: meta.project_id,
            entry_file: meta.entry_file,
            desc: meta.desc,
            scenario: meta.scenario,
            updated_at: meta.updated_at,
        });
    }

    projects.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(projects)
}

/// プロジェクトのフルパスを返す（なければ作成）
#[tauri::command]
pub fn ensure_project_dir<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
) -> Result<String, String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    if !proj_dir.exists() {
        fs::create_dir_all(&proj_dir).map_err(|e| e.to_string())?;
    }
    let _ = write_project_metadata(&proj_dir, &project_name, None, None);
    Ok(proj_dir.to_string_lossy().to_string())
}

/// プロジェクトの概要・シナリオ（project.json）を更新保存する
#[tauri::command]
pub fn update_project_metadata<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
    desc: Option<String>,
    scenario: Option<String>,
) -> Result<ProjectMetadata, String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    fs::create_dir_all(&proj_dir).map_err(|e| e.to_string())?;
    write_project_metadata(
        &proj_dir,
        &project_name,
        desc.as_deref(),
        scenario.as_deref(),
    )
}

/// プロジェクト内の1ファイルを保存し、project.json も更新する
#[tauri::command]
pub fn save_project_file<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
    file_name: String,
    content: String,
) -> Result<(), String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    fs::create_dir_all(&proj_dir).map_err(|e| e.to_string())?;

    let file_path = safe_join(&proj_dir, &file_name)?;
    fs::write(&file_path, content).map_err(|e| format!("保存失敗: {}", e))?;
    write_project_metadata(&proj_dir, &project_name, None, None)?;
    Ok(())
}

/// プロジェクト内の全ファイルを一括保存し、project.json を更新して作業フォルダパスを返す
#[tauri::command]
pub fn save_all_project_files<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
    files: HashMap<String, String>,
) -> Result<String, String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    fs::create_dir_all(&proj_dir).map_err(|e| e.to_string())?;

    for (file_name, content) in files {
        let file_path = safe_join(&proj_dir, &file_name)?;
        fs::write(&file_path, content).map_err(|e| format!("{} の保存失敗: {}", file_name, e))?;
    }
    write_project_metadata(&proj_dir, &project_name, None, None)?;
    Ok(proj_dir.to_string_lossy().to_string())
}

/// プロジェクト内のファイルを読み込み
#[tauri::command]
pub fn read_project_file<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
    file_name: String,
) -> Result<String, String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    let file_path = safe_join(&proj_dir, &file_name)?;
    fs::read_to_string(&file_path).map_err(|e| format!("読込失敗: {}", e))
}

/// プロジェクト内の .py ファイル一覧を取得
#[tauri::command]
pub fn list_project_files<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
) -> Result<Vec<String>, String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    if !proj_dir.exists() {
        return Ok(vec![]);
    }
    Ok(collect_py_filenames(&proj_dir))
}

/// プロジェクトフォルダを削除
#[tauri::command]
pub fn delete_project_dir<R: Runtime>(
    app: AppHandle<R>,
    project_name: String,
) -> Result<(), String> {
    let root = get_projects_root(&app)?;
    let proj_dir = safe_join(&root, &project_name)?;
    if proj_dir.exists() {
        fs::remove_dir_all(&proj_dir).map_err(|e| format!("削除失敗: {}", e))?;
    }
    Ok(())
}

// ===================================================================
// 専用の問題フォルダ（problems/）での JSON ファイル形式管理
// ===================================================================

/// 専用の問題フォルダを取得する
/// - 開発環境で `src/system/application/programming/problems` が存在する場合はそこを優先利用
/// - それ以外（配布環境など）は `app_data_dir/problems` を自動作成して利用
pub(crate) fn get_problems_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    if let Some(repo_root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        let dev_problems_dir = repo_root
            .join("src")
            .join("system")
            .join("application")
            .join("programming")
            .join("problems");
        if dev_problems_dir.exists() && dev_problems_dir.is_dir() {
            return Ok(dev_problems_dir);
        }
    }

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("problems");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

/// 問題 JSON ファイル名を検証・正規化する（拡張子 .json 必須・パストラバーサル禁止）
pub fn normalize_problem_filename(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("無効な問題ファイル名です".to_string());
    }
    let name = if trimmed.ends_with(".json") {
        trimmed.to_string()
    } else {
        format!("{}.json", trimmed)
    };
    Ok(name)
}

/// 指定ディレクトリ内の全問題 JSON ファイルを読み込んで id 昇順で返す
pub fn read_problem_files_in_dir(dir: &Path) -> Result<Vec<serde_json::Value>, String> {
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut items: Vec<serde_json::Value> = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(fname) = entry.file_name().to_str().map(|s| s.to_string()) else {
            continue;
        };
        if !fname.ends_with(".json") {
            continue;
        }
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                if val.is_object() {
                    items.push(val);
                }
            }
        }
    }

    items.sort_by(|a, b| {
        let id_a = a.get("id").and_then(|v| v.as_i64()).unwrap_or(i64::MAX);
        let id_b = b.get("id").and_then(|v| v.as_i64()).unwrap_or(i64::MAX);
        id_a.cmp(&id_b).then_with(|| {
            let tid_a = a.get("taskId").and_then(|v| v.as_str()).unwrap_or("");
            let tid_b = b.get("taskId").and_then(|v| v.as_str()).unwrap_or("");
            tid_a.cmp(tid_b)
        })
    });

    Ok(items)
}

/// 専用問題フォルダのフルパスを返す
#[tauri::command]
pub fn get_problems_dir<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let dir = get_problems_root(&app)?;
    Ok(dir.to_string_lossy().to_string())
}

/// 専用問題フォルダ内の全問題 JSON を一覧取得する
#[tauri::command]
pub fn list_problem_files<R: Runtime>(app: AppHandle<R>) -> Result<Vec<serde_json::Value>, String> {
    let dir = get_problems_root(&app)?;
    read_problem_files_in_dir(&dir)
}

/// 指定した問題を専用問題フォルダへ JSON ファイルとして保存し、SQLite の programming_problems テーブルへも自動登録する
#[tauri::command]
pub async fn save_problem_file<R: Runtime>(
    app: AppHandle<R>,
    file_name: String,
    problem: serde_json::Value,
    created_by: Option<String>,
) -> Result<String, String> {
    if !problem.is_object() {
        return Err("問題データは JSON オブジェクトである必要があります".to_string());
    }
    let dir = get_problems_root(&app)?;
    let safe_name = normalize_problem_filename(&file_name)?;
    let target = safe_join(&dir, &safe_name)?;
    let pretty = serde_json::to_string_pretty(&problem).map_err(|e| e.to_string())?;
    fs::write(&target, format!("{}\n", pretty))
        .map_err(|e| format!("問題JSONの保存失敗: {}", e))?;
    let _ = super::local_db::upsert_problem_metadata_from_json(
        &safe_name,
        &problem,
        created_by.as_deref(),
    )
    .await;
    Ok(target.to_string_lossy().to_string())
}

/// 専用問題フォルダから指定した問題 JSON ファイルを削除し、SQLite の programming_problems テーブルからも削除する
#[tauri::command]
pub async fn delete_problem_file<R: Runtime>(
    app: AppHandle<R>,
    file_name: String,
) -> Result<bool, String> {
    let dir = get_problems_root(&app)?;
    let safe_name = normalize_problem_filename(&file_name)?;
    let target = safe_join(&dir, &safe_name)?;
    let mut removed = false;
    if target.exists() && target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("問題JSONの削除失敗: {}", e))?;
        removed = true;
    }
    let _ = super::local_db::delete_problem_metadata_by_filename(&safe_name).await;
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_problem_json_dir_roundtrip_and_sorting() {
        let tmp = std::env::temp_dir().join(format!("codelab_prob_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        let p2 = serde_json::json!({ "id": 2, "taskId": "task_python_002", "title": "2問目" });
        let p1 = serde_json::json!({ "id": 1, "taskId": "task_python_001", "title": "1問目" });
        fs::write(tmp.join("task_python_002.json"), serde_json::to_string_pretty(&p2).unwrap()).unwrap();
        fs::write(tmp.join("task_python_001.json"), serde_json::to_string_pretty(&p1).unwrap()).unwrap();

        let list = read_problem_files_in_dir(&tmp).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].get("id").and_then(|v| v.as_i64()), Some(1));
        assert_eq!(list[1].get("id").and_then(|v| v.as_i64()), Some(2));

        assert!(normalize_problem_filename("../bad.json").is_err());
        assert_eq!(normalize_problem_filename("custom_101").unwrap(), "custom_101.json");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_safe_join_blocks_traversal() {
        let base = Path::new("projects");
        assert!(safe_join(base, "my_game").is_ok());
        assert!(safe_join(base, "../secret").is_err());
        assert!(safe_join(base, "a/b").is_err());
        assert!(safe_join(base, "a\\b").is_err());
        assert!(safe_join(base, "   ").is_err());
    }

    #[test]
    fn test_project_metadata_roundtrip() {
        let tmp = std::env::temp_dir().join(format!("codelab_meta_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join("main.py"), "print('hi')\n").unwrap();
        fs::write(tmp.join("helper.py"), "x = 1\n").unwrap();

        let written = write_project_metadata(
            &tmp,
            "demo_proj",
            Some("テスト用"),
            Some("じゃんけんの勝敗を画面に出したい"),
        )
        .unwrap();
        assert_eq!(written.project_name, "demo_proj");
        assert_eq!(written.entry_file, "main.py");
        assert_eq!(written.files, vec!["helper.py", "main.py"]);
        assert_eq!(written.desc, "テスト用");
        assert_eq!(written.scenario, "じゃんけんの勝敗を画面に出したい");

        let read_back = read_project_metadata(&tmp).expect("project.json should be readable");
        assert_eq!(read_back.project_name, "demo_proj");
        assert_eq!(read_back.files, vec!["helper.py", "main.py"]);
        assert_eq!(read_back.scenario, "じゃんけんの勝敗を画面に出したい");

        let _ = fs::remove_dir_all(&tmp);
    }
}
