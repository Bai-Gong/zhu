#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{fs, io::Write, path::Path};

const MAX_DOCUMENT_BYTES: u64 = 10 * 1024 * 1024;

fn checked_file<'a>(path: &'a str, extensions: &[&str]) -> Result<&'a Path, String> {
    let path = Path::new(path);
    let suffix = path
        .extension()
        .and_then(|part| part.to_str())
        .unwrap_or_default();
    if !path.is_absolute()
        || !extensions
            .iter()
            .any(|ext| suffix.eq_ignore_ascii_case(ext))
    {
        return Err("请选择正确格式的文件路径。".into());
    }
    Ok(path)
}

#[tauri::command]
fn read_project(path: String) -> Result<String, String> {
    let path = checked_file(&path, &["zhu"])?;
    let file = fs::File::open(path).map_err(|error| error.to_string())?;
    let meta = file.metadata().map_err(|error| error.to_string())?;
    if !meta.is_file() || meta.len() > MAX_DOCUMENT_BYTES {
        return Err("文件无法读取或超过 10 MB。".into());
    }
    use std::io::Read;
    let mut text = String::new();
    file.take(MAX_DOCUMENT_BYTES + 1)
        .read_to_string(&mut text)
        .map_err(|error| error.to_string())?;
    if text.len() as u64 > MAX_DOCUMENT_BYTES {
        return Err("文件超过 10 MB。".into());
    }
    Ok(text)
}

#[tauri::command]
fn write_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    let path = checked_file(&path, &["pdf", "zhu"])?;
    if bytes.len() as u64 > MAX_DOCUMENT_BYTES || bytes.is_empty() {
        return Err("输出文件为空或超过 10 MB。".into());
    }
    let parent = path.parent().ok_or("找不到保存目录。")?;
    let mut file = tempfile::NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    file.write_all(&bytes).map_err(|error| error.to_string())?;
    file.as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;
    file.persist(path).map_err(|error| error.to_string())?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_project, write_file])
        .run(tauri::generate_context!())
        .expect("无法打开百工·筑");
}
