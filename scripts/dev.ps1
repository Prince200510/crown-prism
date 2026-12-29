$ErrorActionPreference = 'Stop'
$apiProc = Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "-m", "uvicorn", "apps.api.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload" -PassThru
Write-Host "Started CrownPrism API on http://localhost:8000 (PID $($apiProc.Id))"
try {
  pnpm --filter @crownprism/web dev
} finally {
  if ($apiProc -and !$apiProc.HasExited) {
    Stop-Process -Id $apiProc.Id -Force
  }
}
