use crate::{now, store::db_err, Res, Shared};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

#[derive(Serialize, Deserialize)]
pub struct MatchInput {
    pub segment: i64,
    pub start_ms: i64,
    pub end_ms: i64,
    pub mode: String,
    pub peripheral: String,
    pub reviewed: bool,
}
pub(crate) fn peripheral(s: &str) -> bool {
    matches!(s, "mouse" | "controller")
}
#[tauri::command]
pub fn save_match(state: State<Shared>, data: MatchInput) -> Res<()> {
    let mut a = state.lock().unwrap();
    let duration: i64 =
        a.db.0
            .query_row(
                "SELECT duration FROM segments WHERE id=? AND status='ready'",
                [data.segment],
                |r| r.get(0),
            )
            .map_err(db_err)?;
    if data.start_ms < 0
        || data.end_ms <= data.start_ms
        || data.end_ms > duration
        || !peripheral(&data.peripheral)
        || ![
            "BR Solo",
            "BR Duo",
            "BR Trio",
            "BR Squad",
            "Zero Build Solo",
            "Zero Build Duo",
            "Zero Build Trio",
            "Zero Build Squad",
            "Ranked",
            "Reload",
            "FNCS",
            "Tournament",
        ]
        .contains(&data.mode.as_str())
    {
        return Err("settings".into());
    }
    let overlap:i64=a.db.0.query_row("SELECT count(*) FROM matches WHERE segment=? AND start_ms!=? AND start_ms<? AND end_ms>?",params![data.segment,data.start_ms,data.end_ms,data.start_ms],|r|r.get(0)).map_err(db_err)?;
    if overlap > 0 {
        return Err("overlap".into());
    }
    let outside:i64=a.db.0.query_row("SELECT count(*) FROM observations o JOIN matches m ON m.id=o.match_id WHERE m.segment=? AND m.start_ms=? AND o.ms>=?",params![data.segment,data.start_ms,data.end_ms],|r|r.get(0)).map_err(db_err)?;
    if outside > 0 {
        return Err("overlap".into());
    }
    a.db.0.execute("INSERT INTO matches(segment,start_ms,end_ms,mode,peripheral,reviewed) VALUES(?,?,?,?,?,?) ON CONFLICT(segment,start_ms) DO UPDATE SET end_ms=excluded.end_ms,mode=excluded.mode,peripheral=excluded.peripheral,reviewed=excluded.reviewed",params![data.segment,data.start_ms,data.end_ms,data.mode,data.peripheral,data.reviewed]).map_err(db_err)?;
    a.note("match_reviewed");
    Ok(())
}
#[derive(Serialize, Deserialize)]
pub struct Observation {
    pub match_id: i64,
    pub ms: i64,
    pub category: String,
    pub positive: bool,
    pub severity: i32,
    pub confidence: f64,
    pub note: String,
}
#[tauri::command]
pub fn annotate(state: State<Shared>, data: Observation) -> Res<()> {
    let mut a = state.lock().unwrap();
    let (start, end): (i64, i64) =
        a.db.0
            .query_row(
                "SELECT start_ms,end_ms FROM matches WHERE id=?",
                [data.match_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(db_err)?;
    if data.ms < start
        || data.ms >= end
        || ![
            "aim",
            "position",
            "movement",
            "resources",
            "build",
            "edit",
            "team",
        ]
        .contains(&data.category.as_str())
        || !(1..=3).contains(&data.severity)
        || !data.confidence.is_finite()
        || !(0.0..=1.0).contains(&data.confidence)
        || data.note.chars().count() > 1000
    {
        return Err("settings".into());
    }
    a.db.0.execute("INSERT INTO observations(match_id,ms,category,positive,severity,confidence,note) VALUES(?,?,?,?,?,?,?) ON CONFLICT(match_id,ms,category) DO UPDATE SET positive=excluded.positive,severity=excluded.severity,confidence=excluded.confidence,note=excluded.note",params![data.match_id,data.ms,data.category,data.positive,data.severity,data.confidence,data.note]).map_err(db_err)?;
    a.note("annotation");
    Ok(())
}
#[tauri::command]
pub fn delete_observation(state: State<Shared>, id: i64) -> Res<()> {
    if id <= 0 {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    let removed =
        a.db.0
            .execute("DELETE FROM observations WHERE id=?", [id])
            .map_err(db_err)?;
    if removed == 0 {
        return Err("missing".into());
    }
    a.note("annotation_deleted");
    Ok(())
}
pub fn weight(age_ms: i64) -> f64 {
    2_f64.powf(-(age_ms.max(0) as f64) / (30. * 86400000.))
}
#[tauri::command]
pub fn journal(state: State<Shared>) -> Res<Value> {
    let a = state.lock().unwrap();
    let mut q=a.db.0.prepare("SELECT m.id,m.segment,m.start_ms,m.end_ms,m.mode,m.peripheral,m.reviewed,s.started FROM matches m JOIN segments s ON s.id=m.segment ORDER BY s.started DESC,m.start_ms").map_err(db_err)?;
    let matches=q.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"segment":r.get::<_,i64>(1)?,"start":r.get::<_,i64>(2)?,"end":r.get::<_,i64>(3)?,"mode":r.get::<_,String>(4)?,"peripheral":r.get::<_,String>(5)?,"reviewed":r.get::<_,bool>(6)?,"date":r.get::<_,i64>(7)?}))).map_err(db_err)?.collect::<Result<Vec<_>,_>>().map_err(db_err)?;
    let mut q=a.db.0.prepare("SELECT id,match_id,ms,category,positive,severity,confidence,note FROM observations ORDER BY ms").map_err(db_err)?;
    let observations=q.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"match_id":r.get::<_,i64>(1)?,"ms":r.get::<_,i64>(2)?,"category":r.get::<_,String>(3)?,"positive":r.get::<_,bool>(4)?,"severity":r.get::<_,i32>(5)?,"confidence":r.get::<_,f64>(6)?,"note":r.get::<_,String>(7)?}))).map_err(db_err)?.collect::<Result<Vec<_>,_>>().map_err(db_err)?;
    let mut groups = std::collections::BTreeMap::<String, Vec<&Value>>::new();
    for m in &matches {
        if m["reviewed"] == true {
            groups
                .entry(format!(
                    "{} / {}",
                    m["mode"].as_str().unwrap_or(""),
                    m["peripheral"].as_str().unwrap_or("")
                ))
                .or_default()
                .push(m)
        }
    }
    let mut indexed = std::collections::HashMap::<i64, Vec<&Value>>::new();
    for o in &observations {
        if let Some(id) = o["match_id"].as_i64() {
            indexed.entry(id).or_default().push(o);
        }
    }
    let timestamp = now();
    let profiles:Vec<Value>=groups.into_iter().map(|(name,ms)|{
 let mut categories=std::collections::BTreeMap::<String,(f64,f64,usize)>::new();
 for m in &ms {for o in indexed.get(&m["id"].as_i64().unwrap_or_default()).into_iter().flatten(){
 let c=categories.entry(o["category"].as_str().unwrap_or("").into()).or_default();
 let w=weight(timestamp-m["date"].as_i64().unwrap_or(0))*o["confidence"].as_f64().unwrap_or(0.);
 c.1+=w;c.2+=1;
 if o["positive"]==false{c.0+=w*o["severity"].as_f64().unwrap_or(1.)/3.;}
 }}
 let categories:Vec<Value>=categories.into_iter().map(|(category,(error,total,count))|json!({"category":category,"priority":if total>0.{Some(error/total)}else{None},"support":total,"count":count})).collect();
 json!({"name":name,"matches":ms.len(),"eligible":ms.len()>=7,"categories":categories})
 }).collect();
    Ok(json!({"matches":matches,"observations":observations,"profiles":profiles}))
}
#[tauri::command]
pub fn forget_match(state: State<Shared>, id: i64) -> Res<()> {
    let mut a = state.lock().unwrap();
    a.db.0
        .execute("DELETE FROM matches WHERE id=?", [id])
        .map_err(db_err)?;
    a.note("match_deleted");
    Ok(())
}
#[derive(Deserialize)]
pub struct Practice {
    mode: String,
    peripheral: String,
    hits: i64,
    shots: i64,
    elapsed_ms: i64,
    settings: String,
}
pub(crate) fn practice_mode(mode: &str) -> bool {
    matches!(
        mode,
        "flick" | "tracking" | "reflex" | "precision" | "switch" | "moving" | "movement" | "recoil"
    )
}
#[tauri::command]
pub fn save_practice(state: State<Shared>, data: Practice) -> Res<()> {
    if !practice_mode(&data.mode)
        || !peripheral(&data.peripheral)
        || data.hits < 0
        || data.hits > data.shots
        || data.shots > 100000
        || !(1000..=3600000).contains(&data.elapsed_ms)
        || data.settings.len() > 2000
    {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    a.db.0.execute("INSERT INTO practice(created,mode,peripheral,hits,shots,elapsed_ms,settings) VALUES(?,?,?,?,?,?,?)",params![now(),data.mode,data.peripheral,data.hits,data.shots,data.elapsed_ms,data.settings]).map_err(db_err)?;
    crate::challenges::complete_for_practice(
        &a.db.0,
        a.db.0.last_insert_rowid(),
        &data.mode,
        &data.peripheral,
        data.hits,
        data.shots,
        data.elapsed_ms,
        &data.settings,
    )?;
    a.note("practice");
    Ok(())
}
#[tauri::command]
pub fn practice_history(state: State<Shared>) -> Res<Vec<Value>> {
    let a = state.lock().unwrap();
    let mut q=a.db.0.prepare("SELECT id,created,mode,peripheral,hits,shots,elapsed_ms,settings FROM practice ORDER BY id DESC LIMIT 100").map_err(db_err)?;
    let rows=q.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"date":r.get::<_,i64>(1)?,"mode":r.get::<_,String>(2)?,"peripheral":r.get::<_,String>(3)?,"hits":r.get::<_,i64>(4)?,"shots":r.get::<_,i64>(5)?,"elapsed":r.get::<_,i64>(6)?,"settings":r.get::<_,String>(7)?}))).map_err(db_err)?;
    rows.collect::<Result<_, _>>().map_err(db_err)
}
#[tauri::command]
pub fn delete_practice(state: State<Shared>, id: i64) -> Res<()> {
    if id <= 0 {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    if a.db
        .0
        .execute("DELETE FROM practice WHERE id=?", [id])
        .map_err(db_err)?
        == 0
    {
        return Err("missing".into());
    }
    a.note("practice_deleted");
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn decay() {
        assert_eq!(weight(-10), 1.);
        assert_eq!(weight(0), 1.);
        assert!((weight(30 * 86400000) - 0.5).abs() < 1e-8);
        assert!(weight(90 * 86400000) < 0.2)
    }
    #[test]
    fn migration() {
        let d = tempfile::tempdir().unwrap();
        let db = crate::store::Db::open(&d.path().join("db")).unwrap();
        let v: i64 =
            db.0.query_row("PRAGMA user_version", [], |r| r.get(0))
                .unwrap();
        assert_eq!(v, 5);
    }
    #[test]
    fn practice_modes_are_explicit() {
        for mode in [
            "flick",
            "tracking",
            "reflex",
            "precision",
            "switch",
            "moving",
            "movement",
            "recoil",
        ] {
            assert!(practice_mode(mode));
        }
        assert!(!practice_mode("unknown"));
    }
}

#[tauri::command]
pub fn chat_history(state: State<Shared>, mode: String, peripheral: String) -> Res<Vec<Value>> {
    if mode.len() > 80 || mode.is_empty() || !self::peripheral(&peripheral) {
        return Err("settings".into());
    }
    let a = state.lock().unwrap();
    let mut q = a.db.0.prepare("SELECT id,created,question,answer FROM coach_messages WHERE mode=? AND peripheral=? ORDER BY id DESC LIMIT 30").map_err(db_err)?;
    let mut rows: Vec<Value> = q.query_map(params![mode, peripheral], |r| Ok(json!({"id":r.get::<_,i64>(0)?,"date":r.get::<_,i64>(1)?,"q":r.get::<_,String>(2)?,"a":r.get::<_,String>(3)?}))).map_err(db_err)?.collect::<Result<_,_>>().map_err(db_err)?;
    rows.reverse();
    Ok(rows)
}

#[tauri::command]
pub fn save_chat(
    state: State<Shared>,
    mode: String,
    peripheral: String,
    question: String,
    answer: String,
) -> Res<()> {
    if mode.len() > 80
        || mode.is_empty()
        || !self::peripheral(&peripheral)
        || question.trim().is_empty()
        || question.chars().count() > 500
        || answer.trim().is_empty()
        || answer.chars().count() > 4000
    {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    a.db.0
        .execute(
            "INSERT INTO coach_messages(created,mode,peripheral,question,answer) VALUES(?,?,?,?,?)",
            params![now(), mode, peripheral, question, answer],
        )
        .map_err(db_err)?;
    a.note("coach_message");
    Ok(())
}

#[tauri::command]
pub fn clear_chat(state: State<Shared>, mode: String, peripheral: String) -> Res<()> {
    if mode.len() > 80 || mode.is_empty() || !self::peripheral(&peripheral) {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    a.db.0
        .execute(
            "DELETE FROM coach_messages WHERE mode=? AND peripheral=?",
            params![mode, peripheral],
        )
        .map_err(db_err)?;
    a.note("coach_message_deleted");
    Ok(())
}

#[tauri::command]
pub fn save_loadout(state: State<Shared>, peripheral: String, value: String) -> Res<()> {
    if !self::peripheral(&peripheral) || !loadout_valid(&value) {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    a.db.0
        .execute(
            "INSERT INTO loadouts(created,peripheral,value) VALUES(?,?,?)",
            params![now(), peripheral, value],
        )
        .map_err(db_err)?;
    a.note("loadout");
    Ok(())
}
pub(crate) fn loadout_valid(value: &str) -> bool {
    if value.len() > 2000 {
        return false;
    }
    let Ok(v) = serde_json::from_str::<Value>(value) else {
        return false;
    };
    for (k, max) in [
        ("horizontal", 100.),
        ("vertical", 100.),
        ("ads", 100.),
        ("build", 10.),
        ("edit", 10.),
        ("dpi", 100000.),
        ("deadzone", 100.),
    ] {
        if !v[k]
            .as_f64()
            .is_some_and(|n| n.is_finite() && n >= 0. && n <= max)
        {
            return false;
        }
    }
    matches!(v["curve"].as_str(), Some("linear" | "exponential"))
        && v["binds"].as_str().is_some_and(|s| s.len() <= 1000)
}
#[tauri::command]
pub fn loadout_history(state: State<Shared>) -> Res<Vec<Value>> {
    let a = state.lock().unwrap();
    let mut q =
        a.db.0
            .prepare("SELECT id,created,peripheral,value FROM loadouts ORDER BY id DESC LIMIT 100")
            .map_err(db_err)?;
    let rows=q.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"date":r.get::<_,i64>(1)?,"peripheral":r.get::<_,String>(2)?,"value":r.get::<_,String>(3)?}))).map_err(db_err)?;
    rows.collect::<Result<_, _>>().map_err(db_err)
}
#[tauri::command]
pub fn delete_loadout(state: State<Shared>, id: i64) -> Res<()> {
    if id <= 0 {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    if a.db
        .0
        .execute("DELETE FROM loadouts WHERE id=?", [id])
        .map_err(db_err)?
        == 0
    {
        return Err("missing".into());
    }
    a.note("loadout_deleted");
    Ok(())
}
