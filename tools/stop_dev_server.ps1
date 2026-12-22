# Armory Forge 개발 서버가 이미 떠 있으면 종료한다.
# Vite 8은 같은 프로젝트의 두 번째 dev 서버를 막으므로, run.bat 이 다시 띄우기 전에 호출한다.
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$rootSlash = $root.Replace('\', '/')
$lockDir = Join-Path $root 'node_modules\.vite\lock'
$viteMarker = Join-Path $root 'node_modules\vite\bin\vite.js'
$viteMarkerSlash = $viteMarker.Replace('\', '/')

function Test-SameRoot([string]$value) {
  if ([string]::IsNullOrWhiteSpace($value)) { return $false }
  $normalized = $value.Replace('/', '\').TrimEnd('\')
  return $normalized -ieq $root
}

function Add-DevPid([System.Collections.Generic.HashSet[int]]$pids, [int]$processId) {
  if ($processId -gt 0) { [void]$pids.Add($processId) }
}

$pids = New-Object 'System.Collections.Generic.HashSet[int]'

if (Test-Path $lockDir) {
  Get-ChildItem -Path $lockDir -Filter '*.json' -File -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $record = Get-Content -Path $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    } catch {
      return
    }
    if ($record.command -ne 'dev') { return }
    if (-not (Test-SameRoot ([string]$record.root))) { return }
    Add-DevPid $pids ([int]$record.pid)
  }
}

Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $commandLine = $_.CommandLine
  if ([string]::IsNullOrWhiteSpace($commandLine)) { return }
  $ownsVite = $commandLine.IndexOf($viteMarker, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
    $commandLine.IndexOf($viteMarkerSlash, [StringComparison]::OrdinalIgnoreCase) -ge 0
  if (-not $ownsVite) { return }
  if ($commandLine -match '(?i)(^|\s)(preview|build)(\s|$)') { return }
  Add-DevPid $pids ([int]$_.ProcessId)
}

$alive = @($pids | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
if ($alive.Count -eq 0) {
  Write-Host '[RUN] No existing dev server.'
  exit 0
}

foreach ($processId in $alive) {
  Write-Host "[RUN] Stopping existing dev server (PID $processId)..."
  & taskkill.exe /PID $processId /T /F | Out-Null
}

$deadline = (Get-Date).AddSeconds(8)
do {
  $stillAlive = @($alive | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
  if ($stillAlive.Count -eq 0) { break }
  Start-Sleep -Milliseconds 200
} while ((Get-Date) -lt $deadline)

$stillAlive = @($alive | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
if ($stillAlive.Count -gt 0) {
  Write-Host "[ERROR] Existing dev server did not stop (PID $($stillAlive -join ', '))."
  exit 1
}

Write-Host '[RUN] Previous dev server stopped.'
exit 0
