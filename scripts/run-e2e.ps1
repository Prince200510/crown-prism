$ErrorActionPreference = 'Stop'
$api = $null
$web = $null
$apiReady = $false
$env:NEXT_DIST_DIR = ".next-e2e"

if (-not (Test-Path ".\apps\web\.next-e2e\BUILD_ID")) {
  pnpm --filter @crownprism/web build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

try {
  $r = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing -TimeoutSec 2
  if ($r.StatusCode -eq 200) { $apiReady = $true }
} catch {}

if (-not $apiReady) {
  $api = Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "-m", "uvicorn", "apps.api.main:app", "--host", "127.0.0.1", "--port", "8000" -PassThru -WindowStyle Hidden
}

$webPort = 3010
$nextBin = (Resolve-Path ".\apps\web\node_modules\.bin\next.cmd").Path
$web = Start-Process -FilePath $nextBin -WorkingDirectory ".\apps\web" -ArgumentList "start", "-H", "127.0.0.1", "-p", "$webPort" -PassThru -WindowStyle Hidden

try {
  $webReady = $false
  for ($i = 0; $i -lt 40; $i++) {
    if (-not $apiReady) {
      try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $apiReady = $true }
      } catch {}
    }
    if (-not $webReady) {
      try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$webPort/" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { $webReady = $true }
      } catch {}
    }
    if ($apiReady -and $webReady) { break }
    Start-Sleep -Milliseconds 500
  }

  if (-not ($apiReady -and $webReady)) {
    throw "Servers failed to start cleanly (API=$apiReady, WEB=$webReady)"
  }

  $env:CROWNPRISM_E2E_URL = "http://127.0.0.1:$webPort"
  pnpm exec playwright test
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  if ($api -and !$api.HasExited) { & taskkill /PID $api.Id /T /F | Out-Null }
  if ($web -and !$web.HasExited) { & taskkill /PID $web.Id /T /F | Out-Null }
  Remove-Item Env:NEXT_DIST_DIR -ErrorAction SilentlyContinue
}
