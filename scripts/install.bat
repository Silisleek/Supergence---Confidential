@echo off
setlocal
title Supergence Installer (v1.0.0)

echo.
echo =======================================================
echo   S U P E R G E N C E
echo   Autonomous AI Operating Environment (v1.0.0)
echo =======================================================
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13; if (Test-Path '%~dp0install.ps1') { & '%~dp0install.ps1' } else { $remote = if ($env:SUPERGENCE_HOST) { \"$($env:SUPERGENCE_HOST)/download/install.ps1\" } else { 'https://silisleek.com/supergence/install.ps1' }; irm $remote | iex } }"

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [!] Direct PowerShell installer encountered an error.
    echo Trying to launch local portable or node launcher...
    if exist "%~dp0..\release\Supergence-Portable-1.0.0.exe" (
        start "" "%~dp0..\release\Supergence-Portable-1.0.0.exe"
    ) else if exist "%~dp0..\bin\supergence.mjs" (
        node "%~dp0..\bin\supergence.mjs" start
    )
)

echo.
pause
