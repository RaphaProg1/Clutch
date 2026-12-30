$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot 'apps/desktop')
try {
  npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
  npm.cmd run tauri build
  if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed' }
} finally { Pop-Location }
