@echo off
setlocal
title Supergence Installer (v1.0.0)

echo.
echo =======================================================
echo   S U P E R G E N C E
echo   Autonomous AI Operating Environment (v1.0.0)
echo =======================================================
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13; if (Test-Path '%~dp0downloader\install.ps1') { & '%~dp0downloader\install.ps1' } else { irm http://localhost:3009/download/install.ps1 | iex } }"

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [!] Direct PowerShell installer encountered an error.
    echo Trying to launch local portable or node launcher...
    if exist "%~dp0release\Supergence-Portable-1.0.0.exe" (
        start "" "%~dp0release\Supergence-Portable-1.0.0.exe"
    ) else if exist "%~dp0bin\supergence.mjs" (
        node "%~dp0bin\supergence.mjs" start
    )
)

echo.
pause
