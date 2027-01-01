use crate::{now, store::db_err, Res, Shared};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use tauri::State;

#[tauri::command]
pub fn create_challenge(
    state: State<Shared>,
    mode: String,
    peripheral: String,
    category: String,
) -> Res<i64> {
    if mode.is_empty()
        || mode.len() > 80
        || !crate::learning::peripheral(&peripheral)
        || !matches!(category.as_str(), "aim" | "movement")
    {
        return Err("settings".into());
    }
    let drill = if category == "aim" {
        "flick"
    } else {
        "movement"
    };
    let mut a = state.lock().unwrap();
    let matches: i64 =
        a.db.0
            .query_row(
                "SELECT count(*) FROM matches WHERE reviewed=1 AND mode=? AND peripheral=?",
                params![mode, peripheral],
                |r| r.get(0),
            )
            .map_err(db_err)?;
    let support:i64=a.db.0.query_row("SELECT count(distinct m.id) FROM observations o JOIN matches m ON m.id=o.match_id WHERE m.reviewed=1 AND m.mode=? AND m.peripheral=? AND o.category=? AND o.positive=0 AND o.confidence>=0.5",params![mode,peripheral,category],|r|r.get(0)).map_err(db_err)?;
    if matches < 7 || support < 3 {
        return Err("evidence".into());
    }
    let existing:Option<i64>=a.db.0.query_row("SELECT id FROM challenges WHERE mode=? AND peripheral=? AND category=? AND completed IS NULL",params![mode,peripheral,category],|r|r.get(0)).optional().map_err(db_err)?;
    if let Some(id) = existing {
        return Ok(id);
    }
    let baseline:Option<(i64,i64,i64,String)>=a.db.0.query_row("SELECT id,hits,shots,settings FROM practice WHERE mode=? AND peripheral=? AND elapsed_ms>=30000 ORDER BY id DESC LIMIT 1",params![drill,peripheral],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).optional().map_err(db_err)?;
    let target = if let Some((_, hits, shots, settings)) = &baseline {
        if drill == "movement" {
            waypoints(settings).saturating_add(1).clamp(1, 1000)
        } else if *shots >= 10 {
            ((100 * hits / shots) + 5).clamp(1, 100)
        } else {
            1
        }
    } else {
        1
    };
    a.db.0.execute("INSERT INTO challenges(created,mode,peripheral,category,drill,target,baseline) VALUES(?,?,?,?,?,?,?)",params![now(),mode,peripheral,category,drill,target,baseline.map(|v|v.0)]).map_err(db_err)?;
    let id = a.db.0.last_insert_rowid();
    a.note("challenge_created");
    Ok(id)
}
fn waypoints(settings: &str) -> i64 {
    serde_json::from_str::<Value>(settings)
        .ok()
        .and_then(|v| v["waypoints"].as_i64())
        .filter(|n| *n >= 0 && *n <= 1000)
        .unwrap_or(0)
}
pub fn complete_for_practice(
    db: &Connection,
    practice_id: i64,
    data: &crate::learning::Practice,
) -> Res<()> {
    if data.elapsed_ms < 30000 {
        return Ok(());
    }
    let score = if data.mode == "movement" {
        waypoints(&data.settings)
    } else if data.shots >= 10 {
        100 * data.hits / data.shots
    } else {
        0
    };
    db.execute("UPDATE challenges SET completed=?,completed_practice=? WHERE completed IS NULL AND drill=? AND peripheral=? AND target<=? AND (baseline IS NULL OR baseline<?)",params![now(),practice_id,data.mode,data.peripheral,score,practice_id]).map_err(db_err)?;
    Ok(())
}
#[tauri::command]
pub fn challenge_history(state: State<Shared>) -> Res<Vec<Value>> {
    let a = state.lock().unwrap();
    let mut q=a.db.0.prepare("SELECT id,created,mode,peripheral,category,drill,target,baseline,completed_practice,completed FROM challenges ORDER BY id DESC LIMIT 100").map_err(db_err)?;
    let rows=q.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"created":r.get::<_,i64>(1)?,"mode":r.get::<_,String>(2)?,"peripheral":r.get::<_,String>(3)?,"category":r.get::<_,String>(4)?,"drill":r.get::<_,String>(5)?,"target":r.get::<_,i64>(6)?,"baseline":r.get::<_,Option<i64>>(7)?,"completed_practice":r.get::<_,Option<i64>>(8)?,"completed":r.get::<_,Option<i64>>(9)?}))).map_err(db_err)?.collect::<Result<Vec<_>,_>>().map_err(db_err)?;
    Ok(rows)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn completed_only_by_new_real_session() {
        let dir = tempfile::tempdir().unwrap();
        let db = crate::store::Db::open(&dir.path().join("db")).unwrap();
        db.0.execute_batch("INSERT INTO practice(id,created,mode,peripheral,hits,shots,elapsed_ms,settings) VALUES(2,1,'flick','mouse',7,10,30000,'{}'),(3,2,'flick','mouse',8,10,30000,'{}');").unwrap();
        db.0.execute("INSERT INTO challenges(created,mode,peripheral,category,drill,target,baseline) VALUES(1,'BR Solo','mouse','aim','flick',70,2)",[]).unwrap();
        let data = crate::learning::Practice {
            mode: "flick".into(),
            peripheral: "mouse".into(),
            hits: 8,
            shots: 10,
            elapsed_ms: 30000,
            settings: "{}".into(),
        };
        complete_for_practice(&db.0, 2, &data).unwrap();
        let n: i64 =
            db.0.query_row(
                "SELECT count(*) FROM challenges WHERE completed IS NOT NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(n, 0);
        complete_for_practice(&db.0, 3, &data).unwrap();
        let n: i64 =
            db.0.query_row(
                "SELECT count(*) FROM challenges WHERE completed IS NOT NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(n, 1);
    }
}
