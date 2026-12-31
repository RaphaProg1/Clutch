use crate::{now, Config, Res};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
pub struct Db(pub Connection);
pub fn db_err(_: rusqlite::Error) -> String {
    "database".into()
}
impl Db {
    pub fn open(path: &Path) -> Res<Self> {
        let db = Connection::open(path).map_err(db_err)?;
        db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;")
            .map_err(db_err)?;
        let version: i64 = db
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(db_err)?;
        match version {
            0 => {
                let tx = db.unchecked_transaction().map_err(db_err)?;
                tx.execute_batch(include_str!("../migrations/001.sql"))
                    .map_err(db_err)?;
                tx.commit().map_err(db_err)?
            }
            1..=5 => (),
            _ => return Err("database".into()),
        }
        if version < 2 {
            let tx = db.unchecked_transaction().map_err(db_err)?;
            tx.execute_batch(include_str!("../migrations/002.sql"))
                .map_err(db_err)?;
            tx.commit().map_err(db_err)?;
        }
        if version < 3 {
            let tx = db.unchecked_transaction().map_err(db_err)?;
            tx.execute_batch(include_str!("../migrations/003.sql"))
                .map_err(db_err)?;
            tx.commit().map_err(db_err)?;
        }
        if version < 4 {
            let tx = db.unchecked_transaction().map_err(db_err)?;
            tx.execute_batch(include_str!("../migrations/004.sql"))
                .map_err(db_err)?;
            tx.commit().map_err(db_err)?;
        }
        if version < 5 {
            let tx = db.unchecked_transaction().map_err(db_err)?;
            tx.execute_batch(include_str!("../migrations/005.sql"))
                .map_err(db_err)?;
            tx.commit().map_err(db_err)?;
        }
        db.execute(
            "UPDATE segments SET status='pending' WHERE status IN ('recording','scanning')",
            [],
        )
        .map_err(db_err)?;
        Ok(Self(db))
    }
    pub fn config(&self) -> Res<Option<Config>> {
        self.0
            .query_row("SELECT value FROM settings", [], |r| r.get::<_, String>(0))
            .optional()
            .map_err(db_err)?
            .map(|v| serde_json::from_str(&v).map_err(|_| "settings".into()))
            .transpose()
    }
    pub fn save(&self, c: &Config) -> Res<()> {
        self.0
            .execute(
                "INSERT OR REPLACE INTO settings VALUES(1,?)",
                [serde_json::to_string(c).map_err(|_| "settings")?],
            )
            .map_err(db_err)?;
        Ok(())
    }
    pub fn total(&self) -> Res<u64> {
        self.0
            .query_row("SELECT COALESCE(SUM(bytes),0) FROM segments", [], |r| {
                r.get(0)
            })
            .map_err(db_err)
    }
    pub fn add(&self, session: i64, path: &Path, encoder: &str, c: &Config) -> Res<i64> {
        self.0.execute("INSERT INTO segments(session,started,path,encoder,quality,status) VALUES(?,?,?,?,?,'recording')",params![session,now(),path.to_str().ok_or("folder")?,encoder,format!("{}p · {} FPS · {} Mbps",c.height,c.fps,c.mbps)]).map_err(db_err)?;
        Ok(self.0.last_insert_rowid())
    }
    pub fn list(&self) -> Res<Vec<Value>> {
        let mut stmt=self.0.prepare("SELECT id,session,started,encoder,quality,status,duration,bytes,(SELECT count(*) FROM events WHERE segment=s.id AND review>=0) FROM segments s ORDER BY id DESC").map_err(db_err)?;
        let rows=stmt.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"session":r.get::<_,i64>(1)?,"started":r.get::<_,i64>(2)?,"encoder":r.get::<_,String>(3)?,"quality":r.get::<_,String>(4)?,"status":r.get::<_,String>(5)?,"duration":r.get::<_,i64>(6)?,"bytes":r.get::<_,i64>(7)?,"count":r.get::<_,i64>(8)?}))).map_err(db_err)?;
        rows.collect::<Result<_, _>>().map_err(db_err)
    }
    pub fn events(&self, id: i64) -> Res<Vec<Value>> {
        let mut stmt = self
            .0
            .prepare("SELECT ms,kind,score,review FROM events WHERE segment=? ORDER BY ms")
            .map_err(db_err)?;
        let rows=stmt.query_map([id],|r|Ok(json!({"ms":r.get::<_,i64>(0)?,"kind":r.get::<_,String>(1)?,"confidence":r.get::<_,f64>(2)?,"review":r.get::<_,i64>(3)?}))).map_err(db_err)?;
        rows.collect::<Result<_, _>>().map_err(db_err)
    }
    pub fn status(&self, id: i64, s: &str) -> Res<()> {
        let bytes = self.path(id)?.metadata().map(|m| m.len()).unwrap_or(0);
        self.0
            .execute(
                "UPDATE segments SET status=?,bytes=? WHERE id=?",
                params![s, bytes, id],
            )
            .map_err(db_err)?;
        Ok(())
    }
    pub fn path(&self, id: i64) -> Res<PathBuf> {
        let p: PathBuf = self
            .0
            .query_row("SELECT path FROM segments WHERE id=?", [id], |r| {
                r.get::<_, String>(0)
            })
            .map_err(db_err)?
            .into();
        if !p.is_absolute()
            || p.extension().is_none_or(|e| e != "mp4")
            || !p
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .starts_with("CLUTCH-")
            || p.is_symlink()
        {
            return Err("folder".into());
        }
        Ok(p)
    }
    pub fn next(&self) -> Res<Option<i64>> {
        self.0
            .query_row(
                "SELECT id FROM segments WHERE status='pending' ORDER BY id LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(db_err)
    }
    pub fn complete(&self, id: i64, events: &[clutch_vision::Event]) -> Res<()> {
        let tx = self.0.unchecked_transaction().map_err(db_err)?;
        for e in events {
            tx.execute(
                "INSERT OR IGNORE INTO events(segment,ms,kind,score) VALUES(?,?,?,?)",
                params![id, e.ms, e.kind, e.score],
            )
            .map_err(db_err)?;
        }
        tx.execute("UPDATE segments SET status='ready' WHERE id=?", [id])
            .map_err(db_err)?;
        tx.commit().map_err(db_err)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recovery_and_review() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("test.db");
        let db = Db::open(&file).unwrap();
        let c = Config::new(dir.path().into());
        db.save(&c).unwrap();
        let id = db
            .add(12, &dir.path().join("CLUTCH-test.mp4"), "test", &c)
            .unwrap();
        drop(db);
        let db = Db::open(&file).unwrap();
        assert_eq!(db.config().unwrap().unwrap().fps, 30);
        assert_eq!(db.next().unwrap(), Some(id));
        db.complete(
            id,
            &[clutch_vision::Event {
                kind: "dark",
                ms: 1000,
                score: 1.,
            }],
        )
        .unwrap();
        assert_eq!(db.events(id).unwrap().len(), 1);
        assert_eq!(db.list().unwrap()[0]["count"], 1);
        db.0.execute("DELETE FROM segments", []).unwrap();
        assert!(db.events(id).unwrap().is_empty());
    }
    #[test]
    fn chat_migration_preserves_existing_rows_and_isolates_profiles() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("legacy.db");
        let old = Connection::open(&path).unwrap();
        old.execute_batch(include_str!("../migrations/001.sql"))
            .unwrap();
        old.execute_batch(include_str!("../migrations/002.sql"))
            .unwrap();
        old.execute("INSERT INTO practice(created,mode,peripheral,hits,shots,elapsed_ms,settings) VALUES(1,'flick','mouse',1,2,30000,'{}')", []).unwrap();
        drop(old);
        let db = Db::open(&path).unwrap();
        let version: i64 =
            db.0.query_row("PRAGMA user_version", [], |r| r.get(0))
                .unwrap();
        assert_eq!(version, 5);
        let practice_count: i64 =
            db.0.query_row("SELECT count(*) FROM practice", [], |r| r.get(0))
                .unwrap();
        assert_eq!(practice_count, 1);
        db.0.execute("INSERT INTO coach_messages(created,mode,peripheral,question,answer) VALUES(1,'BR Solo','mouse','Q','A')", []).unwrap();
        db.0.execute("INSERT INTO coach_messages(created,mode,peripheral,question,answer) VALUES(1,'BR Solo','controller','Q2','A2')", []).unwrap();
        let other: i64 =
            db.0.query_row(
                "SELECT count(*) FROM coach_messages WHERE mode='Ranked' AND peripheral='mouse'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(other, 0);
        db.0.execute(
            "DELETE FROM coach_messages WHERE mode='BR Solo' AND peripheral='mouse'",
            [],
        )
        .unwrap();
        let remaining: i64 =
            db.0.query_row("SELECT count(*) FROM coach_messages", [], |r| r.get(0))
                .unwrap();
        assert_eq!(remaining, 1);
    }
}
