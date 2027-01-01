param([switch]$SkipDownload)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cache = Join-Path $root 'local\ai'
$dest = Join-Path $root 'apps\desktop\src-tauri\resources\ai'
$sources = @(
  @{ Kind='cpu'; Url='https://github.com/ggml-org/llama.cpp/releases/download/b13868/llama-b13868-bin-win-cpu-x64.zip'; Hash='8c72f30ded5d4c4c75d79067d071652f14f6a452bfc7d51e4bf62e287bfba9be' },
  @{ Kind='vulkan'; Url='https://github.com/ggml-org/llama.cpp/releases/download/b13868/llama-b13868-bin-win-vulkan-x64.zip'; Hash='e937a738b7dcfac47d88114c6001d5a2a3094fede88cb1d5a4b3da45b09ec1d4' }
)
New-Item -ItemType Directory -Force $cache, $dest | Out-Null
Add-Type -AssemblyName System.IO.Compression
foreach ($source in $sources) {
  $kind = $source.Kind
  $zip = Join-Path $cache "llama-$kind.zip"
  if (!(Test-Path -LiteralPath $zip)) {
    if ($SkipDownload) { throw "Missing verified runtime archive: $kind" }
    Invoke-WebRequest -Uri $source.Url -OutFile $zip
  }
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $source.Hash) { throw "Runtime hash mismatch: $kind" }
  $expanded = Join-Path $cache $kind
  if (!(Test-Path -LiteralPath (Join-Path $expanded 'llama-cli.exe'))) {
    $archive = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
      foreach ($entry in $archive.Entries) {
        if ($entry.FullName -match '(^/|^[A-Za-z]:|\.\.)') { throw 'Unsafe archive entry' }
      }
    } finally { $archive.Dispose() }
    Expand-Archive -LiteralPath $zip -DestinationPath $expanded -Force
  }
  $target = Join-Path $dest $kind
  New-Item -ItemType Directory -Force $target | Out-Null
  Get-ChildItem -LiteralPath $expanded -File | Where-Object { $_.Extension -eq '.dll' -or $_.Name -eq 'llama-cli.exe' -or $_.Name -like 'LICENSE*' } | Copy-Item -Destination $target -Force
  if (!(Test-Path -LiteralPath (Join-Path $target 'llama-cli.exe'))) { throw "Runtime incomplete: $kind" }
}
$license = Join-Path $dest 'LICENSE-llama.cpp'
if (!(Test-Path -LiteralPath $license)) {
  Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/ggml-org/llama.cpp/b13868/LICENSE' -OutFile $license
}
if (-not ((Get-Content -LiteralPath $license -TotalCount 1) -eq 'MIT License')) { throw 'llama.cpp license missing' }
