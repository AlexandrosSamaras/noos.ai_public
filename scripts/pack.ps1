$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $repoRoot "manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$version = $manifest.version

$distDir = Join-Path $repoRoot "dist"
if (-not (Test-Path -LiteralPath $distDir)) {
    New-Item -ItemType Directory -Path $distDir | Out-Null
}

$zipPath = Join-Path $distDir "NoosAI_v${version}_PRO.zip"
if (Test-Path -LiteralPath $zipPath) {
    Remove-Item -LiteralPath $zipPath -Force
}

$stageDir = Join-Path $distDir "_stage_v${version}"
if (Test-Path -LiteralPath $stageDir) {
    Remove-Item -LiteralPath $stageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $stageDir | Out-Null

$runtimeFiles = @(
    "manifest.json",
    "background.js",
    "content.js",
    "content.css",
    "content_utils.js",
    "live_hud.js",
    "options.html",
    "options.css",
    "options.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "welcome.html",
    "welcome.js",
    "icon16.png",
    "icon32.png",
    "icon48.png",
    "icon128.png"
)

foreach ($file in $runtimeFiles) {
    $src = Join-Path $repoRoot $file
    if (-not (Test-Path -LiteralPath $src)) {
        throw "Missing required runtime file: $file"
    }
    Copy-Item -LiteralPath $src -Destination (Join-Path $stageDir $file) -Force
}

Compress-Archive -Path (Join-Path $stageDir "*") -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item -LiteralPath $stageDir -Recurse -Force

Write-Host "Packaged successfully: $zipPath" -ForegroundColor Green
