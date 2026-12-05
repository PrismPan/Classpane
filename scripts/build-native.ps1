param(
    [switch]$SkipUiBuild,
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not $SkipUiBuild) {
    Write-Host "[1/3] Building flagship React + Liquid Glass UI..." -ForegroundColor Cyan
    pnpm --dir "$root\ui" run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not $SkipTests) {
    Write-Host "[2/3] Running core Vitest suite..." -ForegroundColor Cyan
    pnpm --dir "$root\ui" run test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "[3/3] Compiling Native C++20 Win32/WinRT + WebView2 host..." -ForegroundColor Cyan
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path $vswhere)) {
    throw "Visual Studio Installer (vswhere.exe) not found. Please install Visual Studio 2022 with C++ Desktop Development tools."
}
$vsPath = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | Select-Object -First 1)
if (-not $vsPath) {
    $vsPath = (& $vswhere -latest -products * -property installationPath | Select-Object -First 1)
}
if (-not $vsPath) {
    throw "No Visual Studio C++ toolchain installation found."
}
$vsPath = $vsPath.Trim()
$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
$cmake  = Join-Path $vsPath "Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe"
$ninja  = Join-Path $vsPath "Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe"

$nativeSrc = Join-Path $root "native"
$nativeBuild = Join-Path $root "native\build"
$wv2Header = Join-Path $nativeSrc "third_party\webview2\build\native\include\WebView2.h"
$wv2StaticLib = Join-Path $nativeSrc "third_party\webview2\build\native\x64\WebView2LoaderStatic.lib"
if (-not (Test-Path $wv2Header) -or -not (Test-Path $wv2StaticLib)) {
    Write-Host "Fetching Microsoft.Web.WebView2 1.0.3179.45 native SDK headers..." -ForegroundColor Yellow
    $wv2Dir = Join-Path $nativeSrc "third_party\webview2"
    New-Item -ItemType Directory -Force -Path $wv2Dir | Out-Null
    $tmpZip = Join-Path $env:TEMP "webview2_sdk_1.0.3179.45.zip"
    $prevProgress = $ProgressPreference
    $ProgressPreference = "SilentlyContinue"
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3179.45/microsoft.web.webview2.1.0.3179.45.nupkg" -OutFile $tmpZip
        Expand-Archive -Path $tmpZip -DestinationPath $wv2Dir -Force
    } finally {
        $ProgressPreference = $prevProgress
        if (Test-Path $tmpZip) { Remove-Item $tmpZip -Force }
    }
    if (-not (Test-Path $wv2Header) -or -not (Test-Path $wv2StaticLib)) {
        throw "Failed to extract Microsoft.Web.WebView2 SDK headers/libs to $wv2Dir."
    }
}
if (Test-Path (Join-Path $nativeBuild "CMakeCache.txt")) { Remove-Item -Force (Join-Path $nativeBuild "CMakeCache.txt") }

$cmd = "`"$vcvars`" >nul && `"$cmake`" -G Ninja -DCMAKE_MAKE_PROGRAM=`"$ninja`" -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_DEFAULT_CMP0141=NEW -DCMAKE_MSVC_DEBUG_INFORMATION_FORMAT=Embedded -S `"$nativeSrc`" -B `"$nativeBuild`" && `"$cmake`" --build `"$nativeBuild`" --config Release"
cmd.exe /c $cmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Stage compiled UI next to Classpane.exe so the build folder is 100% portable
$exeUiDir = Join-Path $nativeBuild "ui"
if (Test-Path $exeUiDir) { Remove-Item -Recurse -Force $exeUiDir }
Copy-Item -Recurse -Force (Join-Path $root "ui\dist") $exeUiDir

$exe = Join-Path $nativeBuild "Classpane.exe"
Write-Host "Native build succeeded: $exe" -ForegroundColor Green
Get-Item $exe | Select-Object FullName, Length, LastWriteTime
