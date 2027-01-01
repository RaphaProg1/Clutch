use crate::{now, store::db_err, windows, Res, Shared};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tauri::{path::BaseDirectory, AppHandle, Manager, State};

const KINDS: &[&str] = &[
    "elimination",
    "death",
    "victory",
    "storm",
    "inventory",
    "shield",
    "health",
];
#[derive(Clone, Serialize, Deserialize)]
pub struct Template {
    kind: String,
    file: String,
    threshold: f64,
}
#[derive(Deserialize)]
struct Detection {
    ms: i64,
    kind: String,
    confidence: f64,
    template: String,
}
#[derive(Deserialize)]
pub struct TemplateCropInput {
    id: i64,
    ms: i64,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    kind: String,
}
fn directory(app: &AppHandle) -> Res<PathBuf> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| "folder")?
        .join("visual_templates"))
}
fn read_manifest(root: &Path) -> Res<Vec<Template>> {
    let path = root.join("manifest.json");
    if !path.exists() {
        return Ok(Vec::new());
    }
    let data = fs::read(path).map_err(|_| "folder")?;
    if data.len() > 8_192 {
        return Err("settings".into());
    }
    let items: Vec<Template> = serde_json::from_slice(&data).map_err(|_| "settings")?;
    if items.len() > 32
        || items.iter().any(|item| {
            !KINDS.contains(&item.kind.as_str())
                || Path::new(&item.file).file_name().and_then(|s| s.to_str())
                    != Some(item.file.as_str())
                || !item.file.ends_with(".png")
                || !(0.85..=0.999).contains(&item.threshold)
        })
    {
        return Err("settings".into());
    }
    Ok(items)
}
#[tauri::command]
pub fn ai_visual_templates(app: AppHandle) -> Res<Vec<Template>> {
    read_manifest(&directory(&app)?)
}
#[tauri::command]
pub fn ai_visual_remove_template(app: AppHandle, file: String) -> Res<()> {
    let root = directory(&app)?;
    let mut manifest = read_manifest(&root)?;
    let before = manifest.len();
    manifest.retain(|item| item.file != file);
    if manifest.len() == before {
        return Err("missing".into());
    }
    fs::write(
        root.join("manifest.json"),
        serde_json::to_vec(&manifest).map_err(|_| "settings")?,
    )
    .map_err(|_| "folder")?;
    fs::remove_file(root.join(file)).map_err(|_| "folder")?;
    Ok(())
}
#[tauri::command]
pub async fn ai_visual_add_template(app: AppHandle, kind: String) -> Res<bool> {
    if !KINDS.contains(&kind.as_str()) {
        return Err("settings".into());
    }
    let chosen = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .add_filter("PNG", &["png"])
            .pick_file()
    })
    .await
    .map_err(|_| "folder")?;
    let Some(source) = chosen else {
        return Ok(false);
    };
    if source.is_symlink()
        || source
            .extension()
            .and_then(|e| e.to_str())
            .is_none_or(|e| !e.eq_ignore_ascii_case("png"))
        || source.metadata().map_err(|_| "folder")?.len() > 2_000_000
    {
        return Err("settings".into());
    }
    let root = directory(&app)?;
    fs::create_dir_all(&root).map_err(|_| "folder")?;
    let mut manifest = read_manifest(&root)?;
    if manifest.len() >= 32 {
        return Err("settings".into());
    }
    let file = format!("marker-{}.png", now());
    fs::copy(&source, root.join(&file)).map_err(|_| "folder")?;
    manifest.push(Template {
        kind,
        file,
        threshold: 0.94,
    });
    fs::write(
        root.join("manifest.json"),
        serde_json::to_vec(&manifest).map_err(|_| "settings")?,
    )
    .map_err(|_| "folder")?;
    Ok(true)
}
#[tauri::command]
pub async fn ai_visual_create_template(
    app: AppHandle,
    state: State<'_, Shared>,
    data: TemplateCropInput,
) -> Res<()> {
    if !KINDS.contains(&data.kind.as_str())
        || data.ms < 0
        || data.x < 0
        || data.y < 0
        || data.width < 12
        || data.height < 12
        || data.width > 320
        || data.height > 240
        || data.x + data.width > 640
        || data.y + data.height > 360
    {
        return Err("settings".into());
    }
    if windows::game().running {
        return Err("deferred".into());
    }
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || create_template(&app, &shared, &data))
        .await
        .map_err(|_| "visual_runtime".to_string())?
}
fn create_template(app: &AppHandle, state: &Shared, data: &TemplateCropInput) -> Res<()> {
    let TemplateCropInput {
        id,
        ms,
        x,
        y,
        width,
        height,
        kind,
    } = data;
    let path = {
        let a = state.lock().unwrap();
        let path = a.db.path(*id)?;
        let (duration, status): (i64, String) =
            a.db.0
                .query_row(
                    "SELECT duration,status FROM segments WHERE id=?",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .map_err(db_err)?;
        if status != "ready" || *ms >= duration {
            return Err("missing".into());
        }
        path
    };
    let root = directory(app)?;
    fs::create_dir_all(&root).map_err(|_| "folder")?;
    let mut manifest = read_manifest(&root)?;
    if manifest.len() >= 32 {
        return Err("settings".into());
    }
    let file = format!("marker-{}.png", now());
    let output = root.join(&file);
    let exe = app
        .path()
        .resolve(
            "resources/vision/clutch-vision-events/clutch-vision-events.exe",
            BaseDirectory::Resource,
        )
        .map_err(|_| "visual_runtime")?;
    let mut child = Command::new(exe)
        .creation_flags(0x08000000)
        .args(["--video"])
        .arg(path)
        .args(["--output"])
        .arg(&output)
        .args(["--crop", "--ms"])
        .arg(ms.to_string())
        .args([
            "--rect",
            &x.to_string(),
            &y.to_string(),
            &width.to_string(),
            &height.to_string(),
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "visual_runtime")?;
    let _job = windows::guard(&mut child).map_err(|_| {
        let _ = child.kill();
        "visual_runtime"
    })?;
    let start = Instant::now();
    let status = loop {
        if windows::game().running || start.elapsed() > Duration::from_secs(60) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(&output);
            return Err("deferred".into());
        }
        if let Some(status) = child.try_wait().map_err(|_| "visual_runtime")? {
            break status;
        }
        thread::sleep(Duration::from_millis(150));
    };
    if !status.success() || !output.is_file() {
        let _ = fs::remove_file(&output);
        return Err("visual_template".into());
    }
    manifest.push(Template {
        kind: kind.clone(),
        file,
        threshold: 0.94,
    });
    fs::write(
        root.join("manifest.json"),
        serde_json::to_vec(&manifest).map_err(|_| "settings")?,
    )
    .map_err(|_| "folder")?;
    Ok(())
}
#[tauri::command]
pub async fn ai_visual_scan(app: AppHandle, state: State<'_, Shared>, id: i64) -> Res<usize> {
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        scan_after_completion(&app, &shared, id)?.ok_or_else(|| "visual_templates".into())
    })
    .await
    .map_err(|_| "visual_scan".to_string())?
}
pub fn scan_after_completion(app: &AppHandle, state: &Shared, id: i64) -> Res<Option<usize>> {
    if windows::game().running {
        return Err("deferred".into());
    }
    let root = directory(app)?;
    if read_manifest(&root)?.is_empty() {
        return Ok(None);
    }
    {
        let mut a = state.lock().unwrap();
        if a.scanning.is_some() || a.busy() {
            return Err("busy".into());
        }
        a.scanning = Some(id);
        a.note("visual_scan_started");
    }
    let result = scan(app, state, &root, id);
    state.lock().unwrap().scanning = None;
    result.map(Some)
}
fn scan(app: &AppHandle, state: &Shared, root: &Path, id: i64) -> Res<usize> {
    let (path, duration) = {
        let a = state.lock().unwrap();
        let path = a.db.path(id)?;
        let (duration, status): (i64, String) =
            a.db.0
                .query_row(
                    "SELECT duration,status FROM segments WHERE id=?",
                    [id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .map_err(db_err)?;
        if status != "ready" || duration <= 0 {
            return Err("missing".into());
        }
        (path, duration)
    };
    let exe = app
        .path()
        .resolve(
            "resources/vision/clutch-vision-events/clutch-vision-events.exe",
            BaseDirectory::Resource,
        )
        .map_err(|_| "visual_runtime")?;
    if !exe.is_file() {
        return Err("visual_runtime".into());
    }
    let result_file = root.join(format!("scan-{}.json", now()));
    let mut child = Command::new(exe)
        .creation_flags(0x08000000)
        .args(["--video"])
        .arg(&path)
        .args(["--templates"])
        .arg(root)
        .args(["--output"])
        .arg(&result_file)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "visual_runtime")?;
    let _job = windows::guard(&mut child).map_err(|_| {
        let _ = child.kill();
        "visual_runtime"
    })?;
    let start = Instant::now();
    let status = loop {
        if windows::game().running || start.elapsed() > Duration::from_secs(1800) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(&result_file);
            return Err("deferred".into());
        }
        if let Some(status) = child.try_wait().map_err(|_| "visual_scan")? {
            break status;
        }
        thread::sleep(Duration::from_millis(250));
    };
    if !status.success() {
        let _ = fs::remove_file(&result_file);
        return Err("visual_scan".into());
    }
    let bytes = fs::read(&result_file).map_err(|_| "visual_scan")?;
    let _ = fs::remove_file(&result_file);
    if bytes.len() > 1_000_000 {
        return Err("visual_scan".into());
    }
    let events: Vec<Detection> = serde_json::from_slice(&bytes).map_err(|_| "visual_scan")?;
    let manifest = read_manifest(root)?;
    if events.len() > 10_000
        || events.iter().any(|e| {
            e.ms < 0
                || e.ms >= duration
                || !KINDS.contains(&e.kind.as_str())
                || !(0.85..=1.).contains(&e.confidence)
                || !manifest
                    .iter()
                    .any(|t| t.kind == e.kind && t.file == e.template)
        })
    {
        return Err("visual_scan".into());
    }
    let mut a = state.lock().unwrap();
    let tx = a.db.0.unchecked_transaction().map_err(db_err)?;
    for event in &events {
        tx.execute(
            "INSERT OR IGNORE INTO events(segment,ms,kind,score) VALUES(?,?,?,?)",
            params![id, event.ms, event.kind, event.confidence],
        )
        .map_err(db_err)?;
    }
    tx.commit().map_err(db_err)?;
    a.note("visual_scan");
    Ok(events.len())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_unsafe_manifest_paths() {
        let d = tempfile::tempdir().unwrap();
        fs::write(
            d.path().join("manifest.json"),
            r#"[{"kind":"death","file":"../private.png","threshold":0.94}]"#,
        )
        .unwrap();
        assert!(read_manifest(d.path()).is_err());
    }
}
