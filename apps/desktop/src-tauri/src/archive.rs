use crate::{
    learning, now,
    store::{db_err, Db},
    windows, Res, Shared,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use tauri::State;
fn note_clip_bounds(ms: i64, start: i64, end: i64) -> Option<(i64, i64)> {
    if ms < start || ms >= end {
        return None;
    }
    let from = (ms - 5000).max(start);
    let to = (ms + 5000).min(end);
    (to - from >= 500).then_some((from, to))
}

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
pub async fn export_match_clips(state: State<'_, Shared>, id: i64) -> Res<Option<usize>> {
    let (path, tools, start, end, points) = {
        let a = state.lock().unwrap();
        if a.busy() || a.scanning.is_some() || windows::game().running {
            return Err("busy".into());
        }
        let (segment, start, end): (i64, i64, i64) = a.db.0.query_row(
            "SELECT m.segment,m.start_ms,m.end_ms FROM matches m JOIN segments s ON s.id=m.segment WHERE m.id=? AND m.reviewed=1 AND s.status='ready'",
            [id], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?)),
        ).map_err(db_err)?;
        let mut q = a.db.0.prepare("SELECT id,ms FROM observations WHERE match_id=? AND confidence>0 ORDER BY ms LIMIT 31").map_err(db_err)?;
        let points = q
            .query_map([id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
            .map_err(db_err)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(db_err)?;
        if points.is_empty() || points.len() > 30 {
            return Err("settings".into());
        }
        (
            a.db.path(segment)?,
            a.tools.clone().ok_or("tools")?,
            start,
            end,
            points,
        )
    };
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = rfd::FileDialog::new().pick_folder() else {
            return Ok(None);
        };
        if windows::game().running {
            return Err("deferred".into());
        }
        let mut exported = 0;
        for (note_id, ms) in points {
            if windows::game().running {
                return Err("deferred".into());
            }
            let Some((from, to)) = note_clip_bounds(ms, start, end) else {
                continue;
            };
            let destination = folder.join(format!("CLUTCH-match-{id}-note-{note_id}.mp4"));
            if destination.exists() {
                continue;
            }
            tools.clip(&path, &destination, from, to)?;
            exported += 1;
        }
        Ok(Some(exported))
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
    #[test]
    fn evidence_clips_stay_inside_the_reviewed_match() {
        assert_eq!(
            note_clip_bounds(10_000, 10_000, 30_000),
            Some((10_000, 15_000))
        );
        assert_eq!(
            note_clip_bounds(29_999, 10_000, 30_000),
            Some((24_999, 30_000))
        );
        assert_eq!(note_clip_bounds(30_000, 10_000, 30_000), None);
        assert_eq!(note_clip_bounds(100, 0, 300), None);
    }
}
