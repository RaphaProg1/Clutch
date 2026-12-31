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
fn match_report(db: &Db, id: i64) -> Res<serde_json::Value> {
    let (segment, date, start, end, mode, peripheral, reviewed): (i64, i64, i64, i64, String, String, bool) = db.0.query_row(
        "SELECT m.segment,s.started,m.start_ms,m.end_ms,m.mode,m.peripheral,m.reviewed FROM matches m JOIN segments s ON s.id=m.segment WHERE m.id=?",
        [id], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?,r.get(6)?)),
    ).map_err(db_err)?;
    let mut q = db.0.prepare("SELECT ms,category,positive,severity,confidence,note FROM observations WHERE match_id=? ORDER BY ms").map_err(db_err)?;
    let observations = q.query_map([id], |r| Ok(serde_json::json!({
        "ms":r.get::<_,i64>(0)?,"category":r.get::<_,String>(1)?,"positive":r.get::<_,bool>(2)?,
        "severity":r.get::<_,i32>(3)?,"confidence":r.get::<_,f64>(4)?,"note":r.get::<_,String>(5)?
    }))).map_err(db_err)?.collect::<Result<Vec<_>,_>>().map_err(db_err)?;
    Ok(
        serde_json::json!({"schema":1,"source":"player_annotations","match":{"id":id,"recording_id":segment,"date":date,"start_ms":start,"end_ms":end,"mode":mode,"peripheral":peripheral,"reviewed":reviewed},"observations":observations}),
    )
}
#[tauri::command]
pub async fn export_match_report(state: State<'_, Shared>, id: i64) -> Res<bool> {
    let report = {
        let a = state.lock().unwrap();
        match_report(&a.db, id)?
    };
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = rfd::FileDialog::new()
            .set_file_name(format!("CLUTCH-match-{id}.json"))
            .add_filter("JSON", &["json"])
            .save_file()
        else {
            return Ok(false);
        };
        let path = path.with_extension("json");
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|_| "export")?;
        serde_json::to_writer_pretty(&mut file, &report).map_err(|_| "export")?;
        file.sync_all().map_err(|_| "export")?;
        Ok(true)
    })
    .await
    .map_err(|_| "export")?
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
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM practice WHERE created=? AND mode=? AND peripheral=? AND hits=? AND shots=? AND elapsed_ms=? AND settings=?)", params![row.date,row.mode,row.peripheral,row.hits,row.shots,row.elapsed,row.settings], |r| r.get(0)).map_err(db_err)?;
        if exists {
            continue;
        }
        practice += tx.execute("INSERT OR IGNORE INTO practice(created,mode,peripheral,hits,shots,elapsed_ms,settings,cloud_origin) VALUES(?,?,?,?,?,?,?,?)", params![row.date,row.mode,row.peripheral,row.hits,row.shots,row.elapsed,row.settings,origin("practice",row)?]).map_err(db_err)?;
    }
    for row in &data.loadouts {
        let exists: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM loadouts WHERE created=? AND peripheral=? AND value=?)", params![row.date,row.peripheral,row.value], |r| r.get(0)).map_err(db_err)?;
        if exists {
            continue;
        }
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
        let mut original = Db::open(&dir.path().join("original.sqlite")).unwrap();
        original.0.execute("INSERT INTO practice(created,mode,peripheral,hits,shots,elapsed_ms,settings) VALUES(?,'precision','mouse',8,10,30000,'{}')", [payload["practice"][0]["date"].as_i64().unwrap()]).unwrap();
        original
            .0
            .execute(
                "INSERT INTO loadouts(created,peripheral,value) VALUES(?,'controller',?)",
                params![
                    payload["loadouts"][0]["date"].as_i64().unwrap(),
                    payload["loadouts"][0]["value"].as_str().unwrap()
                ],
            )
            .unwrap();
        assert_eq!(merge_cloud_training(&mut original, &text).unwrap(), (0, 0));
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
    #[test]
    fn exported_match_report_contains_evidence_but_no_video_path() {
        let dir = tempfile::tempdir().unwrap();
        let db = Db::open(&dir.path().join("report.sqlite")).unwrap();
        db.0.execute("INSERT INTO segments(session,started,path,encoder,quality,status,duration,bytes) VALUES(1,1,?,'x','x','ready',30000,0)", [r"C:\private\CLUTCH-secret.mp4"]).unwrap();
        db.0.execute("INSERT INTO matches(segment,start_ms,end_ms,mode,peripheral,reviewed) VALUES(1,0,30000,'BR Solo','mouse',1)", []).unwrap();
        db.0.execute("INSERT INTO observations(match_id,ms,category,positive,severity,confidence,note) VALUES(1,1000,'aim',0,2,0.8,'Missed shot')", []).unwrap();
        let report = match_report(&db, 1).unwrap();
        assert_eq!(report["source"], "player_annotations");
        assert_eq!(report["observations"][0]["ms"], 1000);
        assert!(!report.to_string().contains("CLUTCH-secret.mp4"));
    }
}
