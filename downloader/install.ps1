$ErrorActionPreference = "Stop"
$ProgressPreference = 'SilentlyContinue'

try {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
} catch {}

Write-Host ""
Write-Host "  +--------------------------------------------------------------+" -ForegroundColor DarkCyan
Write-Host "  |                                                              |" -ForegroundColor DarkCyan
Write-Host "  |   S U P E R G E N C E                                        |" -ForegroundColor Cyan
Write-Host "  |   Autonomous Intelligence Operating Environment (v1.0.0)     |" -ForegroundColor White
Write-Host "  |   Sovereign Desktop & Local CLI Runtime                      |" -ForegroundColor DarkGray
Write-Host "  |                                                              |" -ForegroundColor DarkCyan
Write-Host "  +--------------------------------------------------------------+" -ForegroundColor DarkCyan
Write-Host ""

$Version = "1.0.0"
$BinaryName = "Supergence-Portable.exe"
$LocalOrigin = if ($env:SUPERGENCE_HOST) { $env:SUPERGENCE_HOST } else { "http://127.0.0.1:3009" }
$RemoteOrigin = "https://silisleek.com/supergence"
$FallbackOrigin = "https://github.com/supergence/supergence/releases/download/v$Version"

# Canonical professional installation target on Windows
$canonicalDir = "C:\Supergence"
$installDir = try {
    if (!(Test-Path $canonicalDir)) {
        New-Item -ItemType Directory -Path $canonicalDir -Force -ErrorAction Stop | Out-Null
    }
    $canonicalDir
} catch {
    Join-Path $env:LOCALAPPDATA "Supergence"
}

$exePath = Join-Path $installDir "supergence.exe"
$tmpPath = Join-Path $installDir "supergence.download.tmp"
$cmdWrapper = Join-Path $installDir "supergence.cmd"
$psWrapper = Join-Path $installDir "supergence.ps1"
$dataDir = Join-Path $installDir "data"
$workspaceDir = Join-Path $installDir "workspace"
$chatsDir = Join-Path $workspaceDir "chats"

if (!(Test-Path $dataDir)) { New-Item -ItemType Directory -Path $dataDir -Force | Out-Null }
if (!(Test-Path $workspaceDir)) { New-Item -ItemType Directory -Path $workspaceDir -Force | Out-Null }
if (!(Test-Path $chatsDir)) { New-Item -ItemType Directory -Path $chatsDir -Force | Out-Null }

Write-Host "  [1/3] Resolving distribution targets..." -ForegroundColor Cyan

# Check for fast local staging first (if running from repo or local server)
$localCandidates = @()
$cwdPath = (Get-Location).Path
if (-not [string]::IsNullOrEmpty($cwdPath)) {
    $localCandidates += @(
        (Join-Path $cwdPath "downloader\$BinaryName"),
        (Join-Path $cwdPath "release\Supergence-Portable-1.0.0.exe")
    )
}
if (-not [string]::IsNullOrEmpty($PSScriptRoot)) {
    $localCandidates += @(
        (Join-Path $PSScriptRoot "$BinaryName"),
        (Join-Path $PSScriptRoot "..\release\Supergence-Portable-1.0.0.exe"),
        (Join-Path $PSScriptRoot "..\downloader\$BinaryName")
    )
}

$downloadOk = $false

foreach ($candidate in $localCandidates) {
    if ((Test-Path $candidate) -and ((Get-Item $candidate).Length -gt 50000000)) {
        Write-Host "  [2/3] Staging verified local binary: $candidate" -ForegroundColor Cyan
        Copy-Item -Path $candidate -Destination $exePath -Force
        $downloadOk = $true
        break
    }
}

if (-not $downloadOk) {
    Write-Host "  [2/3] Fetching sovereign portable binary..." -ForegroundColor Cyan

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
    } catch {}

    # Check if a previously completed download exists in tmpPath
    if ((Test-Path $tmpPath) -and ((Get-Item $tmpPath).Length -gt 50000000)) {
        Get-Process -Name "Supergence", "supergence" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 300
        Move-Item -Path $tmpPath -Destination $exePath -Force
        $downloadOk = $true
    }
}

if (-not $downloadOk) {
    $candidateMirrors = @(
        "$LocalOrigin/downloader/$BinaryName",
        "$LocalOrigin/release/Supergence-Portable-$Version.exe",
        "https://silisleek.com/downloader/$BinaryName",
        "$RemoteOrigin/$BinaryName",
        "https://silisleek.com/release/Supergence-Portable-$Version.exe",
        "$FallbackOrigin/Supergence-Portable-$Version.exe",
        "$FallbackOrigin/$BinaryName"
    )

    function Find-FastestMirrors {
        param(
            [string[]]$CandidateUrls,
            [int]$TimeoutSeconds = 3
        )

        Write-Host "        Racing distribution mirrors for lowest latency..." -ForegroundColor DarkGray
        $fastMirrors = @()

        try {
            [System.Reflection.Assembly]::LoadWithPartialName('System.Net.Http') | Out-Null
            $handler = New-Object System.Net.Http.HttpClientHandler
            $client = New-Object System.Net.Http.HttpClient($handler)
            $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSeconds)

            $tasks = @()
            foreach ($url in $CandidateUrls) {
                $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Head, $url)
                $reqTimer = [System.Diagnostics.Stopwatch]::StartNew()
                $t = $client.SendAsync($req, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead)
                $tasks += [PSCustomObject]@{
                    Url = $url
                    Task = $t
                    Timer = $reqTimer
                }
            }

            $results = @()
            foreach ($item in $tasks) {
                try {
                    if ($item.Task.Wait(($TimeoutSeconds * 1000) + 500)) {
                        $item.Timer.Stop()
                        $resp = $item.Task.Result
                        $code = [int]$resp.StatusCode
                        if ($code -ge 200 -and $code -lt 400) {
                            $len = if ($resp.Content.Headers.ContentLength) { $resp.Content.Headers.ContentLength } else { -1 }
                            if ($len -eq -1 -or $len -gt 50000000) {
                                $results += [PSCustomObject]@{
                                    Url = $item.Url
                                    LatencyMs = $item.Timer.ElapsedMilliseconds
                                    StatusCode = $code
                                }
                            }
                        }
                    }
                } catch {}
            }

            if ($results.Count -gt 0) {
                $sorted = $results | Sort-Object LatencyMs
                foreach ($r in $sorted) {
                    Write-Host "        [+] Mirror verified ($($r.LatencyMs) ms): $($r.Url)" -ForegroundColor DarkGray
                    $fastMirrors += $r.Url
                }
            }
        } catch {
            Write-Host "        [-] Mirror probe fallback: using default priority" -ForegroundColor DarkGray
        }

        if ($fastMirrors.Count -eq 0) {
            return $CandidateUrls
        }

        foreach ($u in $CandidateUrls) {
            if ($fastMirrors -notcontains $u) {
                $fastMirrors += $u
            }
        }

        return $fastMirrors
    }

    function Render-Progress {
        param(
            [long]$Downloaded,
            [long]$Total,
            [double]$Speed,
            [int]$Width = 26
        )
        $pct = if ($Total -gt 0) { [math]::Min(100.0, [math]::Max(0.0, [math]::Round(($Downloaded / $Total) * 100, 1))) } else { 0.0 }
        $filled = [math]::Round(($pct / 100.0) * $Width)
        $empty = [math]::Max(0, $Width - $filled)
        $bar = ('=' * $filled) + (' ' * $empty)
        $downMb = [math]::Round($Downloaded / 1MB, 1)
        $totMb = if ($Total -gt 0) { [math]::Round($Total / 1MB, 1) } else { 0.0 }
        $pctStr = "{0,5:F1}%" -f $pct
        $speedStr = "{0,5:F2} MB/s" -f $Speed

        $msg = "`r        [$bar] $pctStr  $downMb / $totMb MB  ($speedStr)  "
        Write-Host -NoNewline $msg
    }

    $rankedMirrors = Find-FastestMirrors -CandidateUrls $candidateMirrors
    $chunkSize = 1024 * 1024 # 1 MB buffered streaming
    $buffer = New-Object byte[] $chunkSize

    foreach ($mirrorUrl in $rankedMirrors) {
        Write-Host "        Connecting to $mirrorUrl ..." -ForegroundColor DarkGray
        $mirrorRetries = 0
        $maxMirrorRetries = 4

        while ($mirrorRetries -lt $maxMirrorRetries -and -not $downloadOk) {
            $currentOffset = if (Test-Path $tmpPath) { (Get-Item $tmpPath).Length } else { 0 }
            $fileStream = $null
            $resp = $null
            $netStream = $null

            try {
                $req = [System.Net.HttpWebRequest]::Create($mirrorUrl)
                $req.Timeout = 15000
                $req.ReadWriteTimeout = 15000
                $req.UserAgent = "Supergence-Installer/1.0"
                $req.AllowAutoRedirect = $true

                if ($currentOffset -gt 0) {
                    $req.AddRange($currentOffset)
                }

                $resp = $req.GetResponse()
                $statusCode = [int]$resp.StatusCode

                if ($statusCode -eq 206) {
                    $cr = $resp.Headers["Content-Range"]
                    $totalBytes = if ($cr -and $cr -match "/(\d+)$") { [long]$Matches[1] } else { $currentOffset + $resp.ContentLength }
                    $fileStream = New-Object System.IO.FileStream($tmpPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
                    $fileStream.Seek($currentOffset, [System.IO.SeekOrigin]::Begin) | Out-Null
                } else {
                    $totalBytes = $resp.ContentLength
                    $currentOffset = 0
                    $fileStream = New-Object System.IO.FileStream($tmpPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::ReadWrite)
                }

                $netStream = $resp.GetResponseStream()
                $downloaded = $currentOffset

                $progressTimer = [System.Diagnostics.Stopwatch]::StartNew()
                $speedTimer = [System.Diagnostics.Stopwatch]::StartNew()
                $speedBytes = $downloaded
                $currentSpeed = 0.0

                while ($true) {
                    $readTask = $netStream.ReadAsync($buffer, 0, $buffer.Length)
                    if (-not $readTask.Wait(15000)) {
                        throw [System.TimeoutException]::new("Chunk read timed out after 15 seconds.")
                    }
                    $read = $readTask.Result
                    if ($read -le 0) {
                        break
                    }
                    $fileStream.Write($buffer, 0, $read)
                    $downloaded += $read

                    if ($speedTimer.ElapsedMilliseconds -ge 300) {
                        $timeSec = $speedTimer.Elapsed.TotalSeconds
                        $delta = $downloaded - $speedBytes
                        $rawSpeed = ($delta / $timeSec) / 1MB
                        $currentSpeed = if ($currentSpeed -eq 0.0) { $rawSpeed } else { ($currentSpeed * 0.3) + ($rawSpeed * 0.7) }
                        $speedBytes = $downloaded
                        $speedTimer.Restart()
                    }

                    if ($progressTimer.ElapsedMilliseconds -ge 100 -or $downloaded -ge $totalBytes) {
                        Render-Progress -Downloaded $downloaded -Total $totalBytes -Speed $currentSpeed
                        $progressTimer.Restart()
                    }
                }

                $fileStream.Flush()
                $fileStream.Close()
                $fileStream.Dispose()
                $fileStream = $null

                if ($netStream) { $netStream.Close(); $netStream.Dispose(); $netStream = $null }
                if ($resp) { $resp.Close(); $resp.Dispose(); $resp = $null }

                Render-Progress -Downloaded $downloaded -Total $totalBytes -Speed $currentSpeed
                Write-Host ""

                if ((Test-Path $tmpPath) -and ((Get-Item $tmpPath).Length -gt 50000000)) {
                    Get-Process -Name "Supergence", "supergence" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
                    Start-Sleep -Milliseconds 300

                    Move-Item -Path $tmpPath -Destination $exePath -Force
                    $downloadOk = $true
                    break
                }
            } catch {
                $errText = $_.ToString() + " " + $_.Exception.ToString()
                $is416 = $errText -like "*(416)*"

                if ($fileStream) { $fileStream.Close(); $fileStream.Dispose(); $fileStream = $null }
                if ($netStream) { $netStream.Close(); $netStream.Dispose(); $netStream = $null }
                if ($resp) { $resp.Close(); $resp.Dispose(); $resp = $null }

                if ($is416 -and (Test-Path $tmpPath) -and ((Get-Item $tmpPath).Length -gt 50000000)) {
                    Get-Process -Name "Supergence", "supergence" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
                    Start-Sleep -Milliseconds 300

                    Move-Item -Path $tmpPath -Destination $exePath -Force
                    $downloadOk = $true
                    break
                }

                $mirrorRetries++
                $currentSize = if (Test-Path $tmpPath) { (Get-Item $tmpPath).Length } else { 0 }
                if ($mirrorRetries -lt $maxMirrorRetries) {
                    Write-Host "`n        [!] Stalled or connection interrupted. Resuming from $([math]::Round($currentSize / 1MB, 1)) MB (attempt $mirrorRetries/$maxMirrorRetries)..." -ForegroundColor Yellow
                    Start-Sleep -Seconds 1
                } else {
                    Write-Host "`n        [-] Mirror failed after $maxMirrorRetries attempts. Switching to next mirror..." -ForegroundColor DarkGray
                }
            } finally {
                if ($fileStream) { $fileStream.Close(); $fileStream.Dispose() }
                if ($netStream) { $netStream.Close(); $netStream.Dispose() }
                if ($resp) { $resp.Close(); $resp.Dispose() }
            }
        }

        if ($downloadOk) { break }
    }
}

if ($downloadOk) {
    $sizeMb = [math]::Round((Get-Item $exePath).Length / 1MB, 1)
    Write-Host "        [OK] Sovereign binary verified ($sizeMb MB)." -ForegroundColor Green

    Write-Host "  [3/3] Setting up CLI execution wrappers and PATH..." -ForegroundColor Cyan

    # Create terminal CLI wrapper for CMD
    $cmdContent = "@echo off`r`nstart /wait `"`" `"$exePath`" %*"
    Set-Content -Path $cmdWrapper -Value $cmdContent -Encoding ASCII

    # Create terminal CLI wrapper for PowerShell using array join
    $psLines = @(
        'param([Parameter(ValueFromRemainingArguments=$true)]$RemainingArgs)',
        '$exe = Join-Path $PSScriptRoot "supergence.exe"',
        'Write-Host "  Supergence is active in foreground. (Press Ctrl+C to exit)" -ForegroundColor DarkYellow',
        '& $exe $RemainingArgs | Out-Host'
    )
    $psLines -join "`r`n" | Set-Content -Path $psWrapper -Encoding UTF8

    # Add to user PATH if not present
    $currentPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $pathEntries = @($currentPath -split ';' | Where-Object { $_ -and $_.Trim() -ne '' })
    if ($pathEntries -notcontains $installDir) {
        $updatedPath = ($pathEntries + $installDir) -join ';'
        [Environment]::SetEnvironmentVariable("Path", $updatedPath, "User")
        $env:Path = "$env:Path;$installDir"
        Write-Host "        [OK] Added '$installDir' to your user PATH." -ForegroundColor Green
    } else {
        Write-Host "        [OK] User PATH already contains '$installDir'." -ForegroundColor DarkGray
    }

    Write-Host ""
    Write-Host "  +--------------------------------------------------------------+" -ForegroundColor DarkGreen
    Write-Host "  |  [OK] Supergence installed successfully!                     |" -ForegroundColor Green
    Write-Host "  |  Run 'supergence' in any terminal window to launch.          |" -ForegroundColor White
    Write-Host "  +--------------------------------------------------------------+" -ForegroundColor DarkGreen
    Write-Host ""

    Write-Host "  Starting Supergence in your terminal now (Press Ctrl+C to exit)..." -ForegroundColor Cyan
    & $exePath | Out-Host
} else {
    Write-Host ""
    Write-Host "  [!] Could not download Supergence binary. Please check connection or visit:" -ForegroundColor Red
    Write-Host "      https://silisleek.com/supergence" -ForegroundColor Yellow
    Write-Host ""
}
