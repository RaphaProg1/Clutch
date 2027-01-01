fn main() {
    println!("cargo:rerun-if-changed=../.env.local");
    println!("cargo:rerun-if-env-changed=VITE_SUPABASE_URL");
    let url = std::env::var("VITE_SUPABASE_URL")
        .ok()
        .or_else(|| {
            std::fs::read_to_string("../.env.local")
                .ok()
                .and_then(|file| {
                    file.lines()
                        .find_map(|line| line.strip_prefix("VITE_SUPABASE_URL=").map(str::to_owned))
                })
        })
        .unwrap_or_default();
    let host = url
        .strip_prefix("https://")
        .and_then(|s| {
            let host = s.trim_end_matches('/');
            (host.ends_with(".supabase.co")
                && host.split('.').all(|part| {
                    !part.is_empty() && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
                }))
            .then_some(host)
        })
        .unwrap_or("unconfigured.supabase.co");
    println!("cargo:rustc-env=CLUTCH_SUPABASE_HOST={host}");
    tauri_build::build()
}
