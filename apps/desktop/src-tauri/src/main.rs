#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod archive;
mod auth_store;
mod challenges;
mod learning;
mod local_ai;
mod media;
mod visual_events;
use archive::*;
use auth_store::*;
use challenges::*;
use learning::*;
use local_ai::*;
use visual_events::*;
mod store;
mod windows;
use media::{Running, Tools};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime},
};
use store::{db_err, Db};
use tauri::{Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use windows::Target;
type Res<T> = Result<T, String>;
type Shared = Arc<Mutex<App>>;
const GB: u64 = 1_000_000_000;
fn now() -> i64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
#[derive(Serialize, Deserialize, Clone)]
struct Config {
    folder: PathBuf,
    height: u32,
    fps: u32,
    mbps: u32,
    quota: u32,
    cpu: bool,
}
impl Config {
    fn new(folder: PathBuf) -> Self {
        Self {
            folder,
            height: 720,
            fps: 30,
            mbps: 6,
            quota: 50,
            cpu: false,
        }
    }
    fn valid(&self) -> bool {
        matches!(self.height, 720 | 1080 | 1440)
            && matches!(self.fps, 30 | 60)
            && (2..=50).contains(&self.mbps)
            && (1..=5000).contains(&self.quota)
    }
}
struct App {
    db: Db,
    cfg: Config,
    log: PathBuf,
    tools: Option<Tools>,
    checking: bool,
    capture: Option<(i64, Running)>,
    paused: Option<Target>,
    session: i64,
    scanning: Option<i64>,
    cpu: Option<(u64, u64)>,
    notice: Option<String>,
    version: u64,
}
fn length(p: &Path) -> u64 {
    p.metadata().map(|m| m.len()).unwrap_or(0)
}
fn capacity(disk: Option<(u64, u64)>, used: u64, limit: u32) -> bool {
    disk.is_some_and(|(free, _)| free > GB) && used.saturating_add(64_000_000) < limit as u64 * GB
}
impl App {
    fn note(&mut self, s: &str) {
        self.version += 1;
        if length(&self.log) > 512_000 {
            let _ = fs::rename(&self.log, self.log.with_extension("old.log"));
        }
        if let Ok(mut f) = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log)
        {
            let _ = writeln!(f, "{} {s}", now());
        }
    }
    fn warn(&mut self, s: &str) {
        self.notice = Some(s.into());
        self.note(s)
    }
    fn busy(&self) -> bool {
        self.capture.is_some() || self.paused.is_some()
    }
    fn start(&mut self, target: Target, resume: bool) -> Res<()> {
        if self.capture.is_some() || self.scanning.is_some() || self.paused.is_some() != resume {
            return Err("busy".into());
        }
        if !self.cfg.valid() {
            return Err("settings".into());
        }
        if !capacity(
            windows::disk(&self.cfg.folder),
            self.db.total()?,
            self.cfg.quota,
        ) {
            return Err("space".into());
        }
        let tools = self.tools.as_ref().ok_or("tools")?;
        if !windows::game().windows.contains(&target) {
            return Err("window".into());
        }
        if !resume {
            self.session = now()
        }
        let path = self.cfg.folder.join(format!("CLUTCH-{}.mp4", now()));
        if path.exists() {
            return Err("folder".into());
        }
        let id = self.db.add(
            self.session,
            &path,
            if self.cfg.cpu {
                "libx264"
            } else {
                &tools.encoder
            },
            &self.cfg,
        )?;
        match tools.start(&target, &self.cfg, &path) {
            Ok(r) => {
                self.capture = Some((id, r));
                self.paused = None;
                self.note("start");
                Ok(())
            }
            Err(e) => {
                self.db.status(id, "failed")?;
                self.note(&e);
                Err(e)
            }
        }
    }
    fn finish(&mut self, pause: bool) -> Res<()> {
        if let Some((id, r)) = self.capture.take() {
            let path = r.path.clone();
            if pause {
                self.paused = Some(r.target.clone())
            }
            let ok = r.stop();
            self.db.status(id, "pending")?;
            if !ok || length(&path) == 0 {
                self.warn("capture")
            }
            if let Some(ms) = self.tools.as_ref().and_then(|t| t.duration(&path).ok()) {
                self.db
                    .0
                    .execute("UPDATE segments SET duration=? WHERE id=?", params![ms, id])
                    .map_err(db_err)?;
            }
        }
        if !pause {
            self.paused = None
        }
        self.note(if pause { "pause" } else { "stop" });
        Ok(())
    }
    fn check(&mut self) -> Res<()> {
        if let Some((_, r)) = &mut self.capture {
            let reason = if !windows::same_owner(&r.target) {
                Some("window")
            } else if r.exited() || (r.started.elapsed().as_secs() > 20 && length(&r.path) == 0) {
                Some("capture")
            } else if !capacity(
                windows::disk(&self.cfg.folder),
                self.db.total()?.saturating_add(length(&r.path)),
                self.cfg.quota,
            ) {
                Some("space")
            } else {
                None
            };
            if let Some(e) = reason {
                self.finish(false)?;
                self.warn(e)
            }
        }
        Ok(())
    }
}
fn worker(app: tauri::AppHandle, state: Shared) {
    while windows::game().running {
        thread::sleep(Duration::from_secs(1));
    }
    let tools = Tools::find();
    {
        let mut a = state.lock().unwrap();
        a.tools = tools.clone();
        a.checking = false;
        a.note("startup");
    }
    loop {
        thread::sleep(Duration::from_millis(1000));
        let tools = state.lock().unwrap().tools.clone();
        let next = {
            let mut a = state.lock().unwrap();
            if let Err(e) = a.check() {
                a.warn(&e)
            }
            if a.busy() || tools.is_none() {
                continue;
            }
            match a.db.next() {
                Ok(Some(id)) => id,
                Ok(None) => continue,
                Err(e) => {
                    a.warn(&e);
                    continue;
                }
            }
        };
        if windows::game().running {
            continue;
        }
        match scan(&state, tools.as_ref().unwrap(), next) {
            Ok(()) => {
                if let Err(e) = visual_events::scan_after_completion(&app, &state, next) {
                    let mut a = state.lock().unwrap();
                    if e == "deferred" {
                        a.note("deferred");
                    } else {
                        a.warn(&e);
                    }
                }
            }
            Err(e) => {
                let mut a = state.lock().unwrap();
                a.scanning = None;
                let deferred = e == "deferred";
                let _ =
                    a.db.status(next, if deferred { "pending" } else { "failed" });
                if !deferred {
                    a.warn(&e)
                } else {
                    a.note("deferred")
                }
            }
        }
    }
}
fn scan(state: &Shared, tools: &Tools, id: i64) -> Res<()> {
    let path = {
        let mut a = state.lock().unwrap();
        if a.busy() || a.db.next()? != Some(id) {
            return Ok(());
        }
        let p = a.db.path(id)?;
        a.db.status(id, "scanning")?;
        a.scanning = Some(id);
        a.note("scan");
        p
    };
    let ms = tools.duration(&path)?;
    state
        .lock()
        .unwrap()
        .db
        .0
        .execute("UPDATE segments SET duration=? WHERE id=?", params![ms, id])
        .map_err(db_err)?;
    let last = std::cell::Cell::new(std::time::Instant::now());
    let events = tools.scan(&path, || {
        if last.get().elapsed() < Duration::from_millis(900) {
            return false;
        }
        last.set(std::time::Instant::now());
        windows::game().running
    })?;
    let mut a = state.lock().unwrap();
    a.db.complete(id, &events)?;
    a.scanning = None;
    a.note("ready");
    Ok(())
}
#[tauri::command]
fn snapshot(state: State<Shared>) -> Value {
    let mut a = state.lock().unwrap();
    let cpu = windows::cpu(&mut a.cpu);
    let active = a.capture.as_ref().map(
        |(id, r)| json!({"id":id,"seconds":r.started.elapsed().as_secs(),"bytes":length(&r.path)}),
    );
    json!({"game":windows::game(),"cpu":cpu,"memory":windows::memory(),"disk":windows::disk(&a.cfg.folder),"config":a.cfg,"checking":a.checking,
 "encoder":a.tools.as_ref().map(|t|if a.cfg.cpu{"libx264"}else{&t.encoder}),"active":active,"paused":a.paused.is_some(),"scanning":a.scanning,"version":a.version,"notice":a.notice.take()})
}
#[tauri::command]
fn history(state: State<Shared>) -> Res<Vec<Value>> {
    state.lock().unwrap().db.list()
}
#[tauri::command]
async fn control(
    state: State<'_, Shared>,
    action: String,
    target: Option<Target>,
    consent: bool,
) -> Res<()> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut a = state.lock().unwrap();
        match action.as_str() {
            "start" if consent => a.start(target.ok_or("window")?, false),
            "pause" if a.capture.is_some() => a.finish(true),
            "resume" => {
                let t = a.paused.clone().ok_or("window")?;
                a.start(t, true)
            }
            "stop" => a.finish(false),
            _ => Err("consent".into()),
        }
    })
    .await
    .map_err(|_| "capture")?
}
#[tauri::command]
fn save(state: State<Shared>, mut config: Config) -> Res<()> {
    let mut a = state.lock().unwrap();
    if a.busy() {
        return Err("busy".into());
    }
    config.folder = a.cfg.folder.clone();
    if !config.valid() {
        return Err("settings".into());
    }
    a.db.save(&config)?;
    a.cfg = config;
    a.note("settings_saved");
    Ok(())
}
#[tauri::command]
async fn folder(state: State<'_, Shared>) -> Res<Option<PathBuf>> {
    let picked = tauri::async_runtime::spawn_blocking(|| rfd::FileDialog::new().pick_folder())
        .await
        .map_err(|_| "folder")?;
    if let Some(p) = &picked {
        if !p.is_absolute() || p.to_string_lossy().starts_with(r"\\") || windows::disk(p).is_none()
        {
            return Err("folder".into());
        }
        let mut a = state.lock().unwrap();
        if a.busy() {
            return Err("busy".into());
        }
        let mut c = a.cfg.clone();
        c.folder = p.clone();
        a.db.save(&c)?;
        a.cfg = c;
        a.note("folder_changed");
    }
    Ok(picked)
}
#[tauri::command]
async fn import_recording(state: State<'_, Shared>) -> Res<Option<i64>> {
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(source) = rfd::FileDialog::new()
            .add_filter("MP4", &["mp4"])
            .pick_file()
        else {
            return Ok(None);
        };
        if windows::game().running || source.to_string_lossy().starts_with(r"\\") {
            return Err("busy".into());
        }
        let metadata = source.symlink_metadata().map_err(|_| "missing")?;
        if !metadata.is_file()
            || metadata.file_type().is_symlink()
            || source.extension().is_none_or(|e| !e.to_string_lossy().eq_ignore_ascii_case("mp4"))
            || metadata.len() == 0
        {
            return Err("damaged".into());
        }
        let (folder, tools) = {
            let a = shared.lock().map_err(|_| "busy")?;
            if a.busy() || a.scanning.is_some() || a.checking {
                return Err("busy".into());
            }
            let free = windows::disk(&a.cfg.folder).ok_or("space")?.0;
            let used = a.db.total()?;
            if free <= metadata.len().saturating_add(GB)
                || used.saturating_add(metadata.len()) > a.cfg.quota as u64 * GB
            {
                return Err("space".into());
            }
            (a.cfg.folder.clone(), a.tools.clone().ok_or("tools")?)
        };
        let dest = folder.join(format!("CLUTCH-import-{}-{}.mp4", now(), std::process::id()));
        if dest.exists() {
            return Err("folder".into());
        }
        let temp = dest.with_extension("partial");
        let imported = (|| -> Res<i64> {
            use std::io::Read;
            let mut input = fs::File::open(&source).map_err(|_| "missing")?;
            let mut output = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temp)
                .map_err(|_| "folder")?;
            let mut buffer = [0u8; 1024 * 1024];
            let mut copied = 0u64;
            loop {
                if windows::game().running {
                    return Err("deferred".into());
                }
                let count = input.read(&mut buffer).map_err(|_| "damaged")?;
                if count == 0 {
                    break;
                }
                output.write_all(&buffer[..count]).map_err(|_| "space")?;
                copied += count as u64;
            }
            output.sync_all().map_err(|_| "space")?;
            drop(output);
            if copied != metadata.len() || windows::game().running {
                return Err("deferred".into());
            }
            let duration = tools.duration(&temp)?;
            if dest.exists() {
                return Err("folder".into());
            }
            fs::rename(&temp, &dest).map_err(|_| "folder")?;
            let saved = (|| -> Res<i64> {
                let mut a = shared.lock().map_err(|_| "busy")?;
                let stamp = now();
                a.db.0.execute("INSERT INTO segments(session,started,path,encoder,quality,status,duration,bytes) VALUES(?,?,?,?,?,'pending',?,?)", params![stamp,stamp,dest.to_str().ok_or("folder")?,"import","External MP4",duration,copied]).map_err(db_err)?;
                let id = a.db.0.last_insert_rowid();
                a.note("import_recording");
                Ok(id)
            })();
            if saved.is_err() {
                let _ = fs::remove_file(&dest);
            }
            saved
        })();
        if imported.is_err() {
            let _ = fs::remove_file(&temp);
        }
        imported.map(Some)
    })
    .await
    .map_err(|_| "busy")?
}
#[tauri::command]
fn video(app: tauri::AppHandle, state: State<Shared>, id: i64) -> Res<Value> {
    let a = state.lock().unwrap();
    let p = a.db.path(id)?;
    if !p.is_file() || a.capture.as_ref().is_some_and(|(i, _)| *i == id) {
        return Err("missing".into());
    }
    app.asset_protocol_scope()
        .allow_file(&p)
        .map_err(|_| "folder")?;
    Ok(json!({"path":p,"events":a.db.events(id)?}))
}
#[tauri::command]
fn review(state: State<Shared>, id: i64, ms: i64, kind: String, score: i32) -> Res<()> {
    if !(-1..=1).contains(&score) || kind.len() > 40 || kind.is_empty() {
        return Err("settings".into());
    }
    let mut a = state.lock().unwrap();
    let changed =
        a.db.0
            .execute(
                "UPDATE events SET review=? WHERE segment=? AND ms=? AND kind=?",
                params![score, id, ms, kind],
            )
            .map_err(db_err)?;
    if changed != 1 {
        return Err("missing".into());
    }
    a.note("review");
    Ok(())
}
#[tauri::command]
fn remove(state: State<Shared>, id: i64) -> Res<()> {
    let mut a = state.lock().unwrap();
    if a.busy() || a.scanning == Some(id) {
        return Err("busy".into());
    }
    let p = a.db.path(id)?;
    if p.try_exists().map_err(|_| "folder")? {
        fs::remove_file(p).map_err(|_| "folder")?;
    }
    a.db.0
        .execute("DELETE FROM segments WHERE id=?", [id])
        .map_err(db_err)?;
    a.note("deleted");
    Ok(())
}
#[tauri::command]
async fn export_data(state: State<'_, Shared>) -> Res<bool> {
    let data = {
        let a = state.lock().unwrap();
        let mut list = a.db.list()?;
        for row in &mut list {
            row["events"] = json!(a.db.events(row["id"].as_i64().ok_or("database")?)?)
        }
        json!({"schema":1,"recordings":list})
    };
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(p) = rfd::FileDialog::new()
            .set_file_name("CLUTCH.json")
            .add_filter("JSON", &["json"])
            .save_file()
        {
            let mut f = fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(p.with_extension("json"))
                .map_err(|_| "export")?;
            serde_json::to_writer_pretty(&mut f, &data).map_err(|_| "export")?;
            Ok(true)
        } else {
            Ok(false)
        }
    })
    .await
    .map_err(|_| "export")?
}
#[tauri::command]
async fn install_media(state: State<'_, Shared>) -> Res<()> {
    let state = state.inner().clone();
    {
        let mut a = state.lock().unwrap();
        if a.busy() || a.scanning.is_some() || a.checking || windows::game().running {
            return Err("busy".into());
        }
        a.checking = true;
    }
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        let existing = Tools::find();
        let found = if existing.is_some() {
            existing
        } else {
            let winget = PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default())
                .join("Microsoft/WindowsApps/winget.exe");
            let result = std::process::Command::new(winget)
                .creation_flags(0x08000000)
                .args([
                    "install",
                    "--id",
                    "Gyan.FFmpeg",
                    "--exact",
                    "--source",
                    "winget",
                    "--scope",
                    "user",
                    "--silent",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                    "--disable-interactivity",
                ])
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .and_then(|mut child| {
                    let job = windows::guard(&mut child).inspect_err(|_| {
                        let _ = child.kill();
                        let _ = child.wait();
                    })?;
                    let started = Instant::now();
                    let status = loop {
                        if windows::game().running || started.elapsed() >= Duration::from_secs(180)
                        {
                            let _ = child.kill();
                            let _ = child.wait();
                            break false;
                        }
                        if let Some(status) = child.try_wait()? {
                            break status.success();
                        }
                        thread::sleep(Duration::from_millis(250));
                    };
                    drop(job);
                    Ok(status)
                });
            if result.is_ok_and(|ok| ok) {
                Tools::find()
            } else {
                None
            }
        };
        let mut a = state.lock().unwrap();
        a.checking = false;
        a.tools = found;
        a.note("media_setup");
        if a.tools.is_some() {
            Ok(())
        } else {
            Err("tools".into())
        }
    })
    .await
    .map_err(|_| "tools")?
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Portable builds need a per-user protocol registration as well.
            // Installers register the scheme separately during installation.
            let _ = app.deep_link().register_all();
            let home = app.path().app_local_data_dir()?;
            fs::create_dir_all(&home)?;
            let db = Db::open(&home.join("clutch.sqlite"))?;
            let cfg = if let Some(c) = db.config()? {
                c
            } else {
                let dir = app
                    .path()
                    .video_dir()
                    .unwrap_or(home.clone())
                    .join("CLUTCH");
                fs::create_dir_all(&dir)?;
                Config::new(dir)
            };
            let state = Arc::new(Mutex::new(App {
                db,
                cfg,
                log: home.join("diagnostic.log"),
                tools: None,
                checking: true,
                capture: None,
                paused: None,
                session: 0,
                scanning: None,
                cpu: None,
                notice: None,
                version: 1,
            }));
            app.manage(state.clone());
            let handle = app.handle().clone();
            thread::spawn(move || worker(handle, state));
            Ok(())
        })
        .on_window_event(|w, e| {
            if matches!(e, tauri::WindowEvent::CloseRequested { .. }) {
                let _ = w.state::<Shared>().lock().unwrap().finish(false);
            }
        })
        .invoke_handler(tauri::generate_handler![
            register_auth_protocol,
            auth_read,
            auth_write,
            open_auth,
            snapshot,
            history,
            control,
            save,
            folder,
            import_recording,
            video,
            review,
            remove,
            export_data,
            save_loadout,
            loadout_history,
            delete_loadout,
            save_match,
            annotate,
            delete_observation,
            journal,
            forget_match,
            save_practice,
            practice_history,
            delete_practice,
            chat_history,
            save_chat,
            clear_chat,
            ai_model_status,
            ai_model_install,
            ai_model_cancel,
            ai_model_remove,
            ai_respond,
            ai_visual_templates,
            ai_visual_add_template,
            ai_visual_create_template,
            ai_visual_remove_template,
            ai_visual_scan,
            create_challenge,
            challenge_history,
            export_cloud_json,
            import_cloud_training,
            export_clip,
            export_match_clips,
            export_match_report,
            backup,
            install_media
        ])
        .run(tauri::generate_context!())
        .expect("CLUTCH initialization failed");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn storage_limits() {
        assert!(!capacity(None, 0, 50));
        assert!(!capacity(Some((GB, 3 * GB)), 0, 50));
        assert!(!capacity(Some((5 * GB, 8 * GB)), GB, 1));
        assert!(capacity(Some((5 * GB, 8 * GB)), 0, 1))
    }
    #[test]
    fn settings_ranges() {
        let mut c = Config::new(".".into());
        assert!(c.valid());
        c.fps = 240;
        assert!(!c.valid());
        c.fps = 30;
        c.mbps = 0;
        assert!(!c.valid())
    }
}
