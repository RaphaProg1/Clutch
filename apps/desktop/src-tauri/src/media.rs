use crate::{windows, Config, Res};
use clutch_vision::{Detector, Event, PIXELS};
use std::{
    io::{Read, Write},
    os::windows::{io::OwnedHandle, process::CommandExt},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    time::{Duration, Instant},
};

#[derive(Clone)]
pub struct Tools {
    ffmpeg: PathBuf,
    probe: PathBuf,
    pub encoder: String,
}
fn tool(name: &str) -> Option<PathBuf> {
    let links = PathBuf::from(std::env::var_os("LOCALAPPDATA")?)
        .join("Microsoft/WinGet/Links")
        .join(name);
    if links.is_file() {
        return Some(links);
    }
    std::env::split_paths(&std::env::var_os("PATH")?)
        .filter(|p| p.is_absolute())
        .map(|p| p.join(name))
        .find(|p| p.is_file())
}
fn cmd(path: &Path) -> Command {
    let mut cmd = Command::new(path);
    cmd.creation_flags(0x08000000)
        .args(["-hide_banner", "-loglevel", "error"])
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    cmd
}
impl Tools {
    pub fn find() -> Option<Self> {
        let ffmpeg = tool("ffmpeg.exe")?;
        let probe = tool("ffprobe.exe")?;
        let help = cmd(&ffmpeg)
            .args(["-h", "filter=gfxcapture"])
            .output()
            .ok()?;
        if !String::from_utf8_lossy(&help.stdout).contains("hwnd")
            || !cmd(&probe).arg("-version").output().ok()?.status.success()
        {
            return None;
        }
        let encoder = ["h264_nvenc", "h264_qsv", "h264_amf", "libx264"]
            .into_iter()
            .find(|name| {
                cmd(&ffmpeg)
                    .args([
                        "-f",
                        "lavfi",
                        "-i",
                        "color=s=640x360",
                        "-frames:v",
                        "2",
                        "-c:v",
                        name,
                        "-f",
                        "null",
                        "-",
                    ])
                    .status()
                    .is_ok_and(|s| s.success())
            })?;
        Some(Self {
            ffmpeg,
            probe,
            encoder: encoder.to_string(),
        })
    }
    pub fn duration(&self, path: &Path) -> Res<i64> {
        let result = cmd(&self.probe)
            .args([
                "-protocol_whitelist",
                "file",
                "-f",
                "mov",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=duration",
                "-of",
                "csv=p=0",
            ])
            .arg(path)
            .output()
            .map_err(|_| "tools")?;
        let ms = (String::from_utf8_lossy(&result.stdout)
            .trim()
            .parse::<f64>()
            .map_err(|_| "damaged")?
            * 1000.)
            .round() as i64;
        if ms > 0 && result.status.success() {
            Ok(ms)
        } else {
            Err("damaged".into())
        }
    }
    pub fn start(&self, target: &windows::Target, cfg: &Config, path: &Path) -> Res<Running> {
        let codec = if cfg.cpu { "libx264" } else { &self.encoder };
        let mut source=format!("gfxcapture=hwnd={}:display_border=1:capture_cursor=0:max_framerate={}:width={}:height={}:resize_mode=scale_aspect",target.hwnd,cfg.fps,cfg.height*16/9,cfg.height);
        if codec != "h264_nvenc" {
            source.push_str(",hwdownload,format=bgra,format=yuv420p")
        }
        let mut command = cmd(&self.ffmpeg);
        command.args(["-n", "-filter_complex", &source, "-an", "-c:v", codec]);
        if codec == "libx264" {
            command.args(["-preset", "ultrafast", "-threads", "3"]);
        }
        command
            .args([
                "-b:v",
                &format!("{}M", cfg.mbps),
                "-g",
                &cfg.fps.to_string(),
                "-movflags",
                "+frag_keyframe+empty_moov+default_base_moof",
                "-flush_packets",
                "1",
            ])
            .arg(path)
            .stdin(Stdio::piped());
        if !windows::game().windows.contains(target) {
            return Err("window".into());
        }
        let mut child = command.spawn().map_err(|_| "tools")?;
        let job = guard(&mut child)?;
        Ok(Running {
            child,
            _job: job,
            started: Instant::now(),
            path: path.into(),
            target: target.clone(),
        })
    }
    pub fn clip(&self, path: &Path, destination: &Path, start: i64, end: i64) -> Res<()> {
        let temporary = destination.with_extension(format!("{}.partial", crate::now()));
        if temporary.exists() {
            return Err("export".into());
        }
        let reserve = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(destination)
            .map_err(|_| "export")?;
        drop(reserve);
        let result = (|| {
            let mut child = cmd(&self.ffmpeg)
                .args([
                    "-n",
                    "-threads",
                    "2",
                    "-protocol_whitelist",
                    "file",
                    "-f",
                    "mov",
                    "-ss",
                    &format!("{:.3}", start as f64 / 1000.),
                    "-i",
                ])
                .arg(path)
                .args([
                    "-t",
                    &format!("{:.3}", (end - start) as f64 / 1000.),
                    "-an",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "fast",
                    "-threads",
                    "2",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    "-f",
                    "mp4",
                ])
                .arg(&temporary)
                .spawn()
                .map_err(|_| "tools")?;
            let _job = guard(&mut child)?;
            loop {
                if windows::game().running {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err("deferred".into());
                }
                if let Some(status) = child.try_wait().map_err(|_| "capture")? {
                    if !status.success() {
                        return Err("capture".into());
                    }
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
            }
            let measured = self.duration(&temporary)?;
            if (measured - (end - start)).abs() > 500 {
                return Err("damaged".into());
            }
            std::fs::copy(&temporary, destination).map_err(|_| "export")?;
            Ok(())
        })();
        let _ = std::fs::remove_file(&temporary);
        if result.is_err() {
            let _ = std::fs::remove_file(destination);
        }
        result
    }
    pub fn scan(&self, path: &Path, interrupted: impl Fn() -> bool) -> Res<Vec<Event>> {
        let mut child = cmd(&self.ffmpeg)
            .creation_flags(0x08004000)
            .args([
                "-xerror",
                "-threads",
                "2",
                "-protocol_whitelist",
                "file",
                "-f",
                "mov",
                "-i",
            ])
            .arg(path)
            .args([
                "-an",
                "-vf",
                "fps=4:start_time=0:round=up,scale=96:54:flags=area,format=gray",
                "-threads",
                "1",
                "-f",
                "rawvideo",
                "pipe:1",
            ])
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|_| "tools")?;
        let _job = guard(&mut child)?;
        let mut pipe = child.stdout.take().ok_or("tools")?;
        let mut detector = Detector::default();
        let mut frame = [0; PIXELS];
        let mut events = vec![];
        let mut frames = 0;
        while pipe.read_exact(&mut frame).is_ok() {
            if interrupted() {
                let _ = child.kill();
                let _ = child.wait();
                return Err("deferred".into());
            }
            if let Some(event) = detector.push(&frame) {
                events.push(event)
            }
            frames += 1;
        }
        if !child.wait().is_ok_and(|s| s.success()) || frames == 0 {
            return Err("damaged".into());
        }
        Ok(events)
    }
}
fn guard(child: &mut Child) -> Res<OwnedHandle> {
    windows::guard(child).map_err(|_| {
        let _ = child.kill();
        let _ = child.wait();
        "job".into()
    })
}
pub struct Running {
    child: Child,
    _job: OwnedHandle,
    pub started: Instant,
    pub path: PathBuf,
    pub target: windows::Target,
}
impl Running {
    pub fn exited(&mut self) -> bool {
        !matches!(self.child.try_wait(), Ok(None))
    }
    pub fn stop(mut self) -> bool {
        if let Some(mut input) = self.child.stdin.take() {
            let _ = input.write_all(b"q\n");
        }
        for _ in 0..40 {
            if let Ok(Some(s)) = self.child.try_wait() {
                return s.success();
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
        false
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "requires FFmpeg 8.1 with gfxcapture"]
    fn local_clip() {
        let t = Tools::find().unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("test.mp4");
        assert!(cmd(&t.ffmpeg)
            .args([
                "-f",
                "lavfi",
                "-i",
                "color=white:s=640x360:d=3",
                "-vf",
                "drawbox=color=black:t=fill:enable='between(t,1.03,2.1)'",
                "-c:v",
                &t.encoder,
                "-g",
                "25",
                "-movflags",
                "+frag_keyframe+empty_moov+default_base_moof"
            ])
            .arg(&path)
            .status()
            .unwrap()
            .success());
        assert!((2900..=3200).contains(&t.duration(&path).unwrap()));
        let events = t.scan(&path, || false).unwrap();
        assert!(events.iter().any(|e| e.kind == "dark" && e.ms == 1250));
        assert!(t.scan(&path, || true).is_err());
        let output = tmp.path().join("clip.mp4");
        t.clip(&path, &output, 500, 2000).unwrap();
        assert!((1400..=1600).contains(&t.duration(&output).unwrap()));
        assert!(t.clip(&path, &output, 500, 2000).is_err());
        assert!(output.exists());
    }
}
