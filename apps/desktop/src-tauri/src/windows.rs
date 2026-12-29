use serde::Serialize;
use std::{
    mem::{size_of, zeroed},
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    path::Path,
    process::Child,
    ptr::null_mut,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, FILETIME, HWND, INVALID_HANDLE_VALUE, LPARAM},
    Storage::FileSystem::GetDiskFreeSpaceExW,
    System::{Diagnostics::ToolHelp::*, JobObjects::*, SystemInformation::*, Threading::*},
    UI::WindowsAndMessaging::*,
};

#[derive(Serialize, Default)]
pub struct Game {
    pub running: bool,
    pub windows: Vec<Target>,
    #[serde(skip)]
    pids: Vec<u32>,
}
#[derive(Clone, Serialize, serde::Deserialize, PartialEq, Debug)]
pub struct Target {
    pub hwnd: usize,
    pub pid: u32,
}
fn allowed(exe: &[u16]) -> bool {
    let end = exe.iter().position(|&x| x == 0).unwrap_or(exe.len());
    String::from_utf16_lossy(&exe[..end]).eq_ignore_ascii_case("FortniteClient-Win64-Shipping.exe")
}
unsafe extern "system" fn visit(hwnd: HWND, param: LPARAM) -> i32 {
    let game = &mut *(param as *mut Game);
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if game.pids.contains(&pid) && IsWindowVisible(hwnd) != 0 && IsIconic(hwnd) == 0 {
        let mut title = [0; 128];
        let mut class = [0; 64];
        let n = GetWindowTextW(hwnd, title.as_mut_ptr(), 128);
        let m = GetClassNameW(hwnd, class.as_mut_ptr(), 64);
        if n > 0
            && m > 0
            && String::from_utf16_lossy(&title[..n as usize]).starts_with("Fortnite")
            && String::from_utf16_lossy(&class[..m as usize]) == "UnrealWindow"
        {
            game.windows.push(Target {
                hwnd: hwnd as usize,
                pid,
            });
        }
    }
    1
}
pub fn game() -> Game {
    let mut game = Game::default();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            game.running = true;
            return game;
        }
        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snap, &mut entry);
        while ok != 0 {
            if allowed(&entry.szExeFile) {
                game.pids.push(entry.th32ProcessID)
            }
            ok = Process32NextW(snap, &mut entry);
        }
        CloseHandle(snap);
        game.running = !game.pids.is_empty();
        if game.running {
            EnumWindows(Some(visit), &mut game as *mut _ as isize);
        }
    }
    game
}
pub fn same_owner(t: &Target) -> bool {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(t.hwnd as HWND, &mut pid) != 0 && pid == t.pid
    }
}
pub fn disk(path: &Path) -> Option<(u64, u64)> {
    let w: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
    let (mut free, mut total) = (0, 0);
    unsafe {
        (GetDiskFreeSpaceExW(w.as_ptr(), &mut free, &mut total, null_mut()) != 0)
            .then_some((free, total))
    }
}
pub fn memory() -> Option<(u64, u64)> {
    unsafe {
        let mut m: MEMORYSTATUSEX = zeroed();
        m.dwLength = size_of::<MEMORYSTATUSEX>() as u32;
        (GlobalMemoryStatusEx(&mut m) != 0)
            .then_some((m.ullTotalPhys - m.ullAvailPhys, m.ullTotalPhys))
    }
}
pub fn cpu(prev: &mut Option<(u64, u64)>) -> Option<f64> {
    unsafe {
        let (mut idle, mut kernel, mut user) = (zeroed(), zeroed(), zeroed());
        if GetSystemTimes(&mut idle, &mut kernel, &mut user) == 0 {
            return None;
        }
        let time = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) + f.dwLowDateTime as u64;
        let all = time(kernel) + time(user);
        let idle = time(idle);
        let (a, i) = prev.replace((all, idle))?;
        (all > a).then(|| {
            (100. - 100. * idle.saturating_sub(i) as f64 / (all - a) as f64).clamp(0., 100.)
        })
    }
}
pub fn guard(child: &mut Child) -> std::io::Result<OwnedHandle> {
    unsafe {
        let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if h.is_null() {
            return Err(std::io::Error::last_os_error());
        }
        let handle = OwnedHandle::from_raw_handle(h);
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            h,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            size_of_val(&info) as u32,
        ) == 0
            || AssignProcessToJobObject(h, child.as_raw_handle()) == 0
        {
            return Err(std::io::Error::last_os_error());
        }
        Ok(handle)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_client() {
        for name in [
            "Fortnite.exe",
            "FortniteClient-Win64-Shipping.exe.bak",
            "EpicGamesLauncher.exe",
        ] {
            assert!(!allowed(&name.encode_utf16().collect::<Vec<_>>()))
        }
        assert!(allowed(
            &"FortniteClient-Win64-Shipping.exe"
                .encode_utf16()
                .collect::<Vec<_>>()
        ))
    }
    #[test]
    fn telemetry() {
        assert!(disk(Path::new(".")).is_some());
        assert!(memory().unwrap().1 > 0);
    }
}
