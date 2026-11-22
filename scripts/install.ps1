# ==============================================================================
# SUPERGENCE — Sovereign Desktop & CLI Installer (Windows)
# Usage:
#   irm https://silisleek.com/install.ps1 | iex
#   or:
#   irm http://localhost:3009/install.ps1 | iex
# ==============================================================================

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "  =======================================================" -ForegroundColor DarkGray
Write-Host "    S U P E R G E N C E" -ForegroundColor DarkYellow
Write-Host "    Autonomous AI Operating Environment (v1.0.0)" -ForegroundColor Gray
Write-Host "  =======================================================" -ForegroundColor DarkGray
Write-Host ""

$Version = "1.0.0"
$BinaryName = "Supergence-Portable.exe"
$LocalOrigin = if ($env:SUPERGENCE_HOST) { $env:SUPERGENCE_HOST } else { "http://127.0.0.1:3009" }
$RemoteOrigin = "https://silisleek.com/downloader"
$FallbackOrigin = "https://github.com/supergence/supergence/releases/download/v$Version"

$Urls = @(
    "$LocalOrigin/downloader/$BinaryName",
    "$LocalOrigin/release/Supergence-Portable-1.0.0.exe",
    "$RemoteOrigin/$BinaryName",
    "$FallbackOrigin/Supergence-Portable-$Version.exe"
)

$installDir = Join-Path $env:LOCALAPPDATA "Supergence"
$exePath = Join-Path $installDir "supergence.exe"
$cmdWrapper = Join-Path $installDir "supergence.cmd"

if (!(Test-Path $installDir)) {
    New-Item -ItemType Directory -Path $installDir -Force | Out-Null
}

Write-Host "  Downloading Supergence Sovereign Binary..." -ForegroundColor Yellow

$downloadOk = $false
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13

foreach ($url in $Urls) {
    try {
        Write-Host "  Connecting to $url ..." -ForegroundColor DarkGray
        $webclient = New-Object System.Net.WebClient
        $webclient.DownloadFile($url, $exePath)
        if ((Test-Path $exePath) -and ((Get-Item $exePath).Length -gt 1000000)) {
            $downloadOk = $true
            break
        }
    } catch {
        # Try next endpoint
    }
}

if ($downloadOk) {
    $sizeMb = [math]::Round((Get-Item $exePath).Length / 1MB, 1)
    Write-Host "  ✔ Download verified ($sizeMb MB)." -ForegroundColor Green

    # Create terminal CLI wrapper
    "@echo off`r`nstart """" `"$exePath`" %*" | Set-Content -Path $cmdWrapper -Encoding ASCII

    # Add to user PATH if not present
    $currentPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($currentPath -notlike "*$installDir*") {
        [Environment]::SetEnvironmentVariable("Path", "$currentPath;$installDir", "User")
        $env:Path = "$env:Path;$installDir"
        Write-Host "  ✔ Added '$installDir' to your user PATH." -ForegroundColor Green
    }

    Write-Host "`n  =======================================================" -ForegroundColor DarkGray
    Write-Host "  ✔ Supergence installed successfully!" -ForegroundColor Green
    Write-Host "  Run 'supergence' in any terminal window to launch." -ForegroundColor White
    Write-Host "  =======================================================`n" -ForegroundColor DarkGray

    Write-Host "  Launching Supergence now..." -ForegroundColor DarkYellow
    Start-Process -FilePath $exePath
} else {
    Write-Host "`n  [!] Could not download Supergence binary. Please check connection or visit:" -ForegroundColor Red
    Write-Host "      https://silisleek.com/installer" -ForegroundColor Yellow
}
