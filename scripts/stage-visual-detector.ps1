$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$ai = Join-Path $root 'ai\visual_events.py'
$dest = Join-Path $root 'apps\desktop\src-tauri\resources\vision'
$work = Join-Path $root 'local\pyinstaller-build'
$spec = Join-Path $root 'local\pyinstaller-spec'
New-Item -ItemType Directory -Force $dest,$work,$spec | Out-Null
python -m PyInstaller --noconfirm --clean --onedir --console --name clutch-vision-events --distpath $dest --workpath $work --specpath $spec $ai
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath (Join-Path $dest 'clutch-vision-events\clutch-vision-events.exe'))) { throw 'OpenCV detector build failed' }
