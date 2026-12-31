use crate::{
    learning, now,
    store::{db_err, Db},
    windows, Res, Shared,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use tauri::State;

#[derive(Deserialize)]
struct CloudTraining {
    schema: u32,
    practice: Vec<CloudPractice>,
    loadouts: Vec<CloudLoadout>,
}
#[derive(Deserialize, Serialize)]
struct CloudPractice {
    date: i64,
    mode: String,
    peripheral: String,
    hits: i64,
    shots: i64,
    elapsed: i64,
    settings: String,
}
#[derive(Deserialize, Serialize)]
struct CloudLoadout {
    date: i64,
    peripheral: String,
    value: String,
}
fn origin<T: Serialize>(kind: &str, row: &T) -> Res<String> {
    let mut hash = Sha256::new();
    hash.update(kind.as_bytes());
    hash.update(serde_json::to_vec(row).map_err(|_| "settings")?);
    Ok(format!("{:x}", hash.finalize()))
}
fn merge_cloud_training(db: &mut Db, json: &str) -> Res<(usize, usize)> {
    if json.len() > 8_388_608 {
        return Err("settings".into());
    }
    let data: CloudTraining = serde_json::from_str(json).map_err(|_| "settings")?;
    if data.schema != 1 || data.practice.len() > 100 || data.loadouts.len() > 100 {
        return Err("settings".into());
    }
    let latest = now().saturating_add(86_400_000);
    for row in &data.practice {
        if !(946_684_800_000..=latest).contains(&row.date)
            || !learning::practice_mode(&row.mode)
            || !learning::peripheral(&row.peripheral)
            || row.hits < 0
            || row.hits > row.shots
            || row.shots > 100_000
            || !(1000..=3_600_000).contains(&row.elapsed)
            || row.settings.len() > 2000
            || !serde_json::from_str::<serde_json::Value>(&row.settings)
                .is_ok_and(|v| v.is_object())
        {
            return Err("settings".into());
        }
    }
    for row in &data.loadouts {
        if !(946_684_800_000..=latest).contains(&row.date)
            || !learning::peripheral(&row.peripheral)
            || !learning::loadout_valid(&row.value)
        {
            return Err("settings".into());
        }
    }
    let tx = db.0.unchecked_transaction().map_err(db_err)?;
    let mut practice = 0;
    let mut loadouts = 0;
    for row in &data.practice {
        practice += tx.execute("INSERT OR IGNORE INTO practice(created,mode,peripheral,hits,shots,elapsed_ms,settings,cloud_origin) VALUES(?,?,?,?,?,?,?,?)", params![row.date,row.mode,row.peripheral,row.hits,row.shots,row.elapsed,row.settings,origin("practice",row)?]).map_err(db_err)?;
    }
    for row in &data.loadouts {
        loadouts += tx.execute("INSERT OR IGNORE INTO loadouts(created,peripheral,value,cloud_origin) VALUES(?,?,?,?)", params![row.date,row.peripheral,row.value,origin("loadout",row)?]).map_err(db_err)?;
    }
    tx.commit().map_err(db_err)?;
    Ok((practice, loadouts))
}
#[tauri::command]
pub fn import_cloud_training(state: State<Shared>, json: String) -> Res<serde_json::Value> {
    let mut a = state.lock().unwrap();
    if a.busy() || a.scanning.is_some() || windows::game().running {
        return Err("busy".into());
    }
    let (practice, loadouts) = merge_cloud_training(&mut a.db, &json)?;
    a.note("cloud_training_import");
    Ok(serde_json::json!({"practice":practice,"loadouts":loadouts}))
}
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cloud_training_merge_is_idempotent_and_rejects_invalid_rows() {
        let dir = tempfile::tempdir().unwrap();
        let mut db = Db::open(&dir.path().join("test.sqlite")).unwrap();
        let payload = serde_json::json!({
            "schema":1,
            "practice":[{"id":7,"date":now(),"mode":"precision","peripheral":"mouse","hits":8,"shots":10,"elapsed":30000,"settings":"{}"}],
            "loadouts":[{"id":5,"date":now(),"peripheral":"controller","value":r#"{"horizontal":5,"vertical":5,"ads":50,"build":1,"edit":1,"dpi":800,"deadzone":10,"curve":"linear","binds":""}"#}]
        });
        let text = payload.to_string();
        assert_eq!(merge_cloud_training(&mut db, &text).unwrap(), (1, 1));
        assert_eq!(merge_cloud_training(&mut db, &text).unwrap(), (0, 0));
        let mut invalid = payload;
        invalid["practice"][0]["hits"] = serde_json::json!(11);
        assert!(merge_cloud_training(&mut db, &invalid.to_string()).is_err());
        let practice_count: i64 =
            db.0.query_row("SELECT count(*) FROM practice", [], |r| r.get(0))
                .unwrap();
        assert_eq!(practice_count, 1);
    }
}
