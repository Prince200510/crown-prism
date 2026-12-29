param(
  [Parameter(Mandatory = $true)]
  [string]$SpaceRepoUrl
)
$ErrorActionPreference = 'Stop'

$stage = Join-Path $env:TEMP "crownprism-hf-space"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage | Out-Null

Copy-Item "infrastructure/huggingface/Dockerfile" (Join-Path $stage "Dockerfile")
Copy-Item "infrastructure/huggingface/README.md" (Join-Path $stage "README.md")
Copy-Item "requirements.txt" (Join-Path $stage "requirements.txt")
Copy-Item "engines" (Join-Path $stage "engines") -Recurse
New-Item -ItemType Directory -Path (Join-Path $stage "apps") | Out-Null
Copy-Item "apps/api" (Join-Path $stage "apps/api") -Recurse
Copy-Item "apps/worker" (Join-Path $stage "apps/worker") -Recurse

Get-ChildItem -Path $stage -Directory -Recurse -Filter "__pycache__" | Remove-Item -Recurse -Force

Push-Location $stage
try {
  git init
  git branch -M main
  git remote add space $SpaceRepoUrl
  git add .
  git commit -m "Deploy CrownPrism API to Hugging Face Spaces"
  git push --force space main
} finally {
  Pop-Location
  Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
}
