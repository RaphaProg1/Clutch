$ErrorActionPreference = 'Stop'
$rustBin = 'D:\DevStorage\User.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
if (-not (Test-Path (Join-Path $rustBin 'cargo.exe'))) {
  $rustBin = Join-Path $env:USERPROFILE '.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
}
if (-not (Test-Path (Join-Path $rustBin 'cargo.exe'))) { throw 'Rust toolchain not found' }
$env:Path = "$rustBin;$env:Path"
$env:CARGO_BUILD_JOBS = '1'
if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'clutch-build-alpha' }
Push-Location (Join-Path $PSScriptRoot 'apps/desktop')
try {
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  npm.cmd run tauri build
  if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed' }
} finally { Pop-Location }
