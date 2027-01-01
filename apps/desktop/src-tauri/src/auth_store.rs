//! Session and PKCE storage encrypted for the current Windows user using DPAPI.
use crate::Res;
use std::{
    fs,
    io::Write,
    os::windows::ffi::OsStrExt,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::Manager;
use windows_sys::Win32::Storage::FileSystem::{
    MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
};
use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::*};
static ACCESS: Mutex<()> = Mutex::new(());
fn valid_key(key: &str) -> bool {
    if matches!(
        key,
        "clutch-auth"
            | "clutch-auth-code-verifier"
            | "clutch-auth-flows-code-verifier"
            | "clutch-auth-user"
            | "clutch-auth-pending"
    ) {
        return true;
    }
    key.strip_prefix("clutch-auth-flow-")
        .and_then(|part| part.strip_suffix("-code-verifier"))
        .is_some_and(|flow| {
            (8..=64).contains(&flow.len())
                && flow
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
        })
}
fn path(app: &tauri::AppHandle, key: &str) -> Res<PathBuf> {
    if !valid_key(key) {
        return Err("auth_storage".into());
    }
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "auth_storage")?
        .join("auth");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("auth_storage_dir:{}", e.raw_os_error().unwrap_or(0)))?;
    Ok(dir.join(format!("{key}.dpapi")))
}
fn protect(input: &[u8], encrypt: bool) -> Res<Vec<u8>> {
    if input.len() > 262144 {
        return Err("auth_storage".into());
    }
    let source = CRYPT_INTEGER_BLOB {
        cbData: input.len() as u32,
        pbData: input.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    unsafe {
        let ok = if encrypt {
            CryptProtectData(
                &source,
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &source,
                std::ptr::null_mut(),
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(format!(
                "auth_storage_dpapi:{}",
                std::io::Error::last_os_error().raw_os_error().unwrap_or(0)
            ));
        }
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        // Zero the native decrypted buffer before releasing it.
        std::ptr::write_bytes(output.pbData, 0, output.cbData as usize);
        LocalFree(output.pbData as *mut _);
        Ok(bytes)
    }
}
fn replace_private_file(from: &Path, to: &Path) -> Res<()> {
    let source: Vec<u16> = from
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let destination: Vec<u16> = to
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let ok = unsafe {
        MoveFileExW(
            source.as_ptr(),
            destination.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if ok == 0 {
        Err(format!(
            "auth_storage_replace:{}",
            std::io::Error::last_os_error().raw_os_error().unwrap_or(0)
        ))
    } else {
        Ok(())
    }
}
#[tauri::command]
pub fn auth_read(app: tauri::AppHandle, key: String) -> Res<Option<String>> {
    let _lock = ACCESS.lock().map_err(|_| "auth_storage")?;
    let p = path(&app, &key)?;
    read_private_file(&p)
}
fn read_private_file(p: &Path) -> Res<Option<String>> {
    if !p.exists() {
        return Ok(None);
    }
    let metadata = fs::metadata(p).map_err(|_| "auth_storage")?;
    if metadata.len() > 262144 {
        return Err("auth_storage".into());
    }
    let data = fs::read(p).map_err(|_| "auth_storage")?;
    String::from_utf8(protect(&data, false)?)
        .map(Some)
        .map_err(|_| "auth_storage".into())
}
#[tauri::command]
pub fn auth_write(app: tauri::AppHandle, key: String, value: Option<String>) -> Res<()> {
    let _lock = ACCESS.lock().map_err(|_| "auth_storage")?;
    let p = path(&app, &key)?;
    write_private_file(&p, value.as_deref())
}
fn write_private_file(p: &Path, value: Option<&str>) -> Res<()> {
    if let Some(value) = value {
        let data = protect(value.as_bytes(), true)?;
        let tmp = p.with_extension("tmp");
        let mut f = fs::File::create(&tmp)
            .map_err(|e| format!("auth_storage_create:{}", e.raw_os_error().unwrap_or(0)))?;
        f.write_all(&data)
            .and_then(|_| f.sync_all())
            .map_err(|e| format!("auth_storage_write:{}", e.raw_os_error().unwrap_or(0)))?;
        // Close the temporary file before asking Windows to rename it.
        drop(f);
        if let Err(error) = replace_private_file(&tmp, p) {
            let _ = fs::remove_file(&tmp);
            return Err(error);
        }
    } else if p.exists() {
        fs::remove_file(p).map_err(|_| "auth_storage")?;
    }
    Ok(())
}
fn valid_oauth_url(url: &str) -> Res<()> {
    let u = tauri::Url::parse(url).map_err(|_| "auth_callback")?;
    if u.scheme() != "https"
        || u.host_str() != Some(env!("CLUTCH_SUPABASE_HOST"))
        || u.path() != "/auth/v1/authorize"
        || u.port().is_some()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.fragment().is_some()
    {
        return Err("auth_callback".into());
    }
    let mut q = std::collections::HashMap::new();
    for (key, value) in u.query_pairs() {
        if q.insert(key, value).is_some() {
            return Err("auth_callback".into());
        }
    }
    if q.get("redirect_to").map(|v| v.as_ref()) != Some("clutch://auth/callback")
        || q.get("code_challenge_method")
            .is_none_or(|v| !v.eq_ignore_ascii_case("s256"))
        || q.get("code_challenge").is_none_or(|v| v.len() != 43)
        || !matches!(
            q.get("provider").map(|v| v.as_ref()),
            Some("google" | "discord")
        )
    {
        return Err("auth_callback".into());
    }
    Ok(())
}
#[tauri::command]
pub fn open_auth(app: tauri::AppHandle, url: String) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    valid_oauth_url(&url)?;
    use tauri_plugin_deep_link::DeepLinkExt;
    app.deep_link()
        .register_all()
        .map_err(|_| "auth_protocol")?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| "auth_browser".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn roundtrip() {
        let bytes = protect(b"test session", true).unwrap();
        assert_ne!(bytes, b"test session");
        assert_eq!(protect(&bytes, false).unwrap(), b"test session");
        assert!(protect(b"invalid blob", false).is_err());
    }
    #[test]
    fn restrict_keys() {
        assert!(!valid_key("../secret"));
        assert!(valid_key("clutch-auth-code-verifier"));
        assert!(valid_key("clutch-auth-flows-code-verifier"));
        assert!(valid_key(
            "clutch-auth-flow-0123456789abcdef0123456789abcdef-code-verifier"
        ));
        assert!(!valid_key("clutch-auth-flow-short-code-verifier"));
        assert!(!valid_key(
            "clutch-auth-flow-01234567/../../secret-code-verifier"
        ));
        assert!(!valid_key("clutch-auth-flow-01234567.code-verifier"));
        assert!(!valid_key("token.txt"));
    }
    #[test]
    fn secure_file_lifecycle_for_pkce_slot() {
        let dir = tempfile::tempdir().unwrap();
        let key = "clutch-auth-flow-0123456789abcdef0123456789abcdef-code-verifier";
        assert!(valid_key(key));
        let file = dir.path().join(format!("{key}.dpapi"));
        assert_eq!(read_private_file(&file).unwrap(), None);
        write_private_file(&file, Some("first verifier")).unwrap();
        assert_ne!(fs::read(&file).unwrap(), b"first verifier");
        assert_eq!(
            read_private_file(&file).unwrap().as_deref(),
            Some("first verifier")
        );
        write_private_file(&file, Some("replacement verifier")).unwrap();
        assert_eq!(
            read_private_file(&file).unwrap().as_deref(),
            Some("replacement verifier")
        );
        assert!(!file.with_extension("tmp").exists());
        write_private_file(&file, None).unwrap();
        assert_eq!(read_private_file(&file).unwrap(), None);
    }
    #[test]
    fn oauth_url_rejects_duplicate_security_parameters() {
        let valid = format!("https://{}/auth/v1/authorize?provider=google&redirect_to=clutch%3A%2F%2Fauth%2Fcallback&code_challenge_method=s256&code_challenge=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ",env!("CLUTCH_SUPABASE_HOST"));
        assert!(valid_oauth_url(&valid).is_ok());
        assert!(
            valid_oauth_url(&format!("{valid}&redirect_to=https%3A%2F%2Fexample.com")).is_err()
        );
        assert!(valid_oauth_url(&valid.replace("provider=google", "provider=unknown")).is_err());
    }
    #[test]
    fn private_file_replaces_previous_value() {
        let dir = tempfile::tempdir().unwrap();
        let to = dir.path().join("session.dpapi");
        let from = dir.path().join("session.tmp");
        fs::write(&to, protect(b"old", true).unwrap()).unwrap();
        fs::write(&from, protect(b"new", true).unwrap()).unwrap();
        replace_private_file(&from, &to).unwrap();
        assert!(!from.exists());
        assert_eq!(protect(&fs::read(to).unwrap(), false).unwrap(), b"new");
    }
}

#[tauri::command]
pub fn register_auth_protocol(app: tauri::AppHandle) -> Res<()> {
    use tauri_plugin_deep_link::DeepLinkExt;
    app.deep_link()
        .register_all()
        .map_err(|_| "auth_protocol".into())
}
