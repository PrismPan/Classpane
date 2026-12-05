$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "native\build\Classpane.exe"
if (-not (Test-Path $exe)) {
    & "$PSScriptRoot\build-native.ps1" -SkipTests
}
if ($args.Count -gt 0) {
    Start-Process -FilePath $exe -ArgumentList $args
} else {
    Start-Process -FilePath $exe
}
