use crate::{store::db_err, windows, Res, Shared};

use tauri::State;
#[tauri::command]
pub async fn export_clip(state: State<'_, Shared>, id: i64, ms: i64) -> Res<bool> {
    let (path, tools, start, end) = {
        let a = state.lock().unwrap();
        if a.busy() || a.scanning.is_some() || windows::game().running {
            return Err("busy".into());
        }
        let duration: i64 =
            a.db.0
                .query_row(
                    "SELECT duration FROM segments WHERE id=? AND status='ready'",
                    [id],
                    |r| r.get(0),
                )
                .map_err(db_err)?;
        if ms < 0 || ms >= duration {
            return Err("settings".into());
        }
        (
            a.db.path(id)?,
            a.tools.clone().ok_or("tools")?,
            (ms - 5000).max(0),
            (ms + 5000).min(duration),
        )
    };
    tauri::async_runtime::spawn_blocking(move || {
        let Some(destination) = rfd::FileDialog::new()
            .set_file_name(format!("CLUTCH-clip-{id}-{ms}.mp4"))
            .add_filter("MP4", &["mp4"])
            .save_file()
        else {
            return Ok(false);
        };
        let destination = destination.with_extension("mp4");
        if destination.exists() {
            return Err("export".into());
        }
        tools.clip(&path, &destination, start, end)?;
        Ok(true)
    })
    .await
    .map_err(|_| "export")?
}
#[tauri::command]
pub async fn backup(state: State<'_, Shared>) -> Res<bool> {
    let picked = tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_file_name("CLUTCH-backup.sqlite")
            .save_file()
    })
    .await
    .map_err(|_| "export")?;
    let Some(path) = picked else { return Ok(false) };
    let a = state.lock().unwrap();
    if a.busy() || a.scanning.is_some() {
        return Err("busy".into());
    }
    if path.exists() {
        return Err("export".into());
    }
    a.db.0
        .execute("VACUUM INTO ?", [path.to_str().ok_or("folder")?])
        .map_err(db_err)?;
    Ok(true)
}

#[tauri::command]
pub async fn export_cloud_json(json: String) -> Res<bool> {
    if json.len() > 8_388_608 || serde_json::from_str::<serde_json::Value>(&json).is_err() {
        return Err("export".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        let Some(path) = rfd::FileDialog::new()
            .set_file_name("CLUTCH-cloud-backup.json")
            .add_filter("JSON", &["json"])
            .save_file()
        else {
            return Ok(false);
        };
        let mut file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(path.with_extension("json"))
            .map_err(|_| "export")?;
        file.write_all(json.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|_| "export")?;
        Ok(true)
    })
    .await
    .map_err(|_| "export")?
}
