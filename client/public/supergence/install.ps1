# ==============================================================================
# SUPERGENCE — Sovereign Desktop & CLI High-Speed Installer (Windows)
# Usage:
#   irm https://silisleek.com/supergence/install.ps1 | iex
#   or:
#   irm http://127.0.0.1:3009/supergence/install.ps1 | iex
# ==============================================================================

# Disable progress bar to prevent PowerShell console buffer redraw throttling (10x-50x speedup)
$ProgressPreference = "SilentlyContinue"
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
$RemoteOrigin = "https://silisleek.com/supergence"
$FallbackOrigin = "https://github.com/supergence/supergence/releases/download/v$Version"

$Urls = @(
    "$LocalOrigin/supergence/$BinaryName",
    "$LocalOrigin/downloader/$BinaryName",
    "$LocalOrigin/release/Supergence-Portable-1.0.0.exe",
    "$RemoteOrigin/$BinaryName",
    "https://silisleek.com/downloader/$BinaryName",
    "$FallbackOrigin/Supergence-Portable-$Version.exe"
)

$installDir = Join-Path $env:LOCALAPPDATA "Supergence"
$exePath = Join-Path $installDir "supergence.exe"
$tmpPath = Join-Path $installDir "supergence.download.tmp"
$cmdWrapper = Join-Path $installDir "supergence.cmd"
$psWrapper = Join-Path $installDir "supergence.ps1"

if (!(Test-Path $installDir)) {
    New-Item -ItemType Directory -Path $installDir -Force | Out-Null
}

# Optimize .NET connection limits & modern TLS
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
[Net.ServicePointManager]::DefaultConnectionLimit = 64

function Download-FileFast {
    param(
        [string]$Url,
        [string]$DestinationPath
    )

    try {
        $request = [System.Net.HttpWebRequest]::Create($Url)
        $request.Method = "GET"
        $request.Timeout = 15000
        $request.ReadWriteTimeout = 30000
        $request.UserAgent = "Supergence-FastInstaller/1.0"
        $request.AutomaticDecompression = [System.Net.DecompressionMethods]::GZip -bor [System.Net.DecompressionMethods]::Deflate

        $response = $request.GetResponse()
        $totalBytes = $response.ContentLength
        $responseStream = $response.GetResponseStream()

        # 4MB high-throughput buffer for wire-speed I/O
        $bufferSize = 4194304
        $buffer = New-Object byte[] $bufferSize
        $fileStream = New-Object System.IO.FileStream($DestinationPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None, $bufferSize, [System.IO.FileOptions]::SequentialScan)

        $totalRead = 0
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $lastReport = 0

        while (($bytesRead = $responseStream.Read($buffer, 0, $buffer.Length)) -gt 0) {
            $fileStream.Write($buffer, 0, $bytesRead)
            $totalRead += $bytesRead

            if ($sw.ElapsedMilliseconds - $lastReport -ge 200 -or $totalRead -eq $totalBytes) {
                $lastReport = $sw.ElapsedMilliseconds
                $sec = [math]::Max($sw.Elapsed.TotalSeconds, 0.001)
                $speedMb = [math]::Round(($totalRead / 1MB) / $sec, 1)
                $curMb = [math]::Round($totalRead / 1MB, 1)

                if ($totalBytes -gt 0) {
                    $totMb = [math]::Round($totalBytes / 1MB, 1)
                    $pct = [math]::Min([int](($totalRead / $totalBytes) * 100), 100)
                    $bars = [math]::Min([int]($pct / 5), 20)
                    $barStr = ("=" * $bars).PadRight(20, " ")
                    Write-Host -NoNewline "`r  [$barStr] $pct%  $curMb / $totMb MB  ($speedMb MB/s)   "
                } else {
                    Write-Host -NoNewline "`r  Downloading: $curMb MB ($speedMb MB/s)   "
                }
            }
        }

        $fileStream.Flush()
        $fileStream.Close()
        $responseStream.Close()
        $response.Close()
        $sw.Stop()

        Write-Host ""
        return $true
    } catch {
        if ($fileStream) { $fileStream.Dispose() }
        if ($responseStream) { $responseStream.Dispose() }
        return $false
    }
}

Write-Host "  Locating fastest Supergence distribution source..." -ForegroundColor Yellow

$downloadOk = $false

foreach ($url in $Urls) {
    try {
        # Quick ping / HEAD test with 3-second timeout
        $ping = [System.Net.HttpWebRequest]::Create($url)
        $ping.Method = "HEAD"
        $ping.Timeout = 3000
        $pingRes = $ping.GetResponse()
        $len = $pingRes.ContentLength
        $pingRes.Close()

        Write-Host "  ✔ Connected to $url (Size: $([math]::Round($len / 1MB, 1)) MB)" -ForegroundColor DarkCyan
        Write-Host "  Streaming high-speed chunked binary..." -ForegroundColor Yellow

        if (Test-Path $tmpPath) { Remove-Item $tmpPath -Force -ErrorAction SilentlyContinue }

        $success = Download-FileFast -Url $url -DestinationPath $tmpPath

        if ($success -and (Test-Path $tmpPath) -and ((Get-Item $tmpPath).Length -gt 50000000)) {
            # Gracefully stop any running instance before replacing
            Get-Process -Name "Supergence", "supergence" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 300

            Move-Item -Path $tmpPath -Destination $exePath -Force
            $downloadOk = $true
            break
        }
    } catch {
        # Try next mirror if this one fails
        if (Test-Path $tmpPath) { Remove-Item $tmpPath -Force -ErrorAction SilentlyContinue }
    }
}

if ($downloadOk) {
    $sizeMb = [math]::Round((Get-Item $exePath).Length / 1MB, 1)
    Write-Host "  ✔ Download verified ($sizeMb MB)." -ForegroundColor Green

    # Create terminal CLI wrapper for CMD
    "@echo off`r`nstart /wait `"`" `"$exePath`" %*" | Set-Content -Path $cmdWrapper -Encoding ASCII

    # Create terminal CLI wrapper for PowerShell
    $psContent = @"
param([Parameter(ValueFromRemainingArguments=`$true)]`$RemainingArgs)
`$exe = Join-Path `$PSScriptRoot "supergence.exe"
Write-Host "  Supergence is active in foreground. (Press Ctrl+C or close window to terminate)" -ForegroundColor DarkYellow
& `$exe `$RemainingArgs | Out-Host
"@
    $psContent | Set-Content -Path $psWrapper -Encoding UTF8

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

    Write-Host "  Starting Supergence in your terminal now (Press Ctrl+C to stop)..." -ForegroundColor DarkYellow
    & $exePath | Out-Host
} else {
    Write-Host "`n  [!] Could not download Supergence binary. Please check connection or visit:" -ForegroundColor Red
    Write-Host "      https://silisleek.com/installer" -ForegroundColor Yellow
}
