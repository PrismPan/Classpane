param(
    [switch]$SkipBuild,
    [string]$Version,
    [string]$OutDir = "release-dist"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not $Version) {
    $pkgPath = Join-Path $root "ui\package.json"
    $pkg = Get-Content -Path $pkgPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pkg.displayVersion) {
        $Version = [string]$pkg.displayVersion
    } else {
        $Version = "v$($pkg.version)"
    }
}

if (-not $SkipBuild) {
    Write-Host "[Package] Running full UI + test + native build..." -ForegroundColor Cyan
    & "$PSScriptRoot\build-native.ps1"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$exePath = Join-Path $root "native\build\Classpane.exe"
$uiDistPath = Join-Path $root "native\build\ui"
if (-not (Test-Path $exePath)) {
    throw "Missing compiled binary: $exePath"
}
if (-not (Test-Path (Join-Path $uiDistPath "index.html"))) {
    throw "Missing compiled UI bundle: $uiDistPath"
}

$outRoot = if ([System.IO.Path]::IsPathRooted($OutDir)) { $OutDir } else { Join-Path $root $OutDir }
$stageName = "Classpane-$Version-win-x64"
$stageDir = Join-Path $outRoot $stageName
$zipName = "$stageName-portable.zip"
$zipPath = Join-Path $outRoot $zipName
$checksumPath = Join-Path $outRoot "SHA256SUMS.txt"

if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

Copy-Item -Path $exePath -Destination (Join-Path $stageDir "Classpane.exe") -Force
Copy-Item -Recurse -Force -Path $uiDistPath -Destination (Join-Path $stageDir "ui")

foreach ($doc in @("LICENSE", "THIRD_PARTY_NOTICES.md", "README.md")) {
    $srcDoc = Join-Path $root $doc
    if (Test-Path $srcDoc) {
        Copy-Item -Path $srcDoc -Destination (Join-Path $stageDir $doc) -Force
    }
}

Compress-Archive -Path $stageDir -DestinationPath $zipPath -CompressionLevel Optimal -Force

$hash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$checksumLine = "$hash  $zipName"
Set-Content -Path $checksumPath -Value $checksumLine -Encoding ASCII

$zipInfo = Get-Item $zipPath
Write-Host ""
Write-Host "Portable release package created:" -ForegroundColor Green
Write-Host "  Archive : $($zipInfo.FullName) ($([math]::Round($zipInfo.Length / 1MB, 2)) MB)"
Write-Host "  SHA256  : $hash"
Write-Host "  Checksums: $checksumPath"
