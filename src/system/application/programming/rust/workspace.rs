use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};

#[derive(Serialize)]
pub struct ProjectInfo {
    pub name: String,
    pub files: HashMap<String, String>,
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
fn safe_join(base: &Path, sub: &str) -> Result<PathBuf, String> {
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

/// 保存済みの全プロジェクトとその .py ファイル中身をまとめて取得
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
        projects.push(ProjectInfo { name, files });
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
    Ok(proj_dir.to_string_lossy().to_string())
}

/// プロジェクト内の1ファイルを保存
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
    Ok(())
}

/// プロジェクト内の全ファイルを一括保存し、作業フォルダのパスを返す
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

    let mut files = Vec::new();
    for entry in fs::read_dir(proj_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let Some(name) = entry.file_name().to_str().map(|s| s.to_string()) else {
            continue;
        };
        if name.ends_with(".py") {
            files.push(name);
        }
    }
    files.sort();
    Ok(files)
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
