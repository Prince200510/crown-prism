param(
  [Parameter(Mandatory = $true)]
  [string]$SpaceRepoUrl
)
$ErrorActionPreference = 'Stop'

$stage = Join-Path $env:TEMP "crownprism-hf-space"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage | Out-Null

Copy-Item "infrastructure/huggingface/app.py" (Join-Path $stage "app.py")
Copy-Item "infrastructure/huggingface/packages.txt" (Join-Path $stage "packages.txt")
Copy-Item "infrastructure/huggingface/requirements.txt" (Join-Path $stage "requirements.txt")
Copy-Item "infrastructure/huggingface/README.md" (Join-Path $stage "README.md")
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
  git commit -m "Deploy CrownPrism API to Hugging Face Free Gradio Space"
  git push --force space main
} finally {
  Pop-Location
  Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
}
