@echo off
setlocal
cd /d "%~dp0"
title Supergence Launcher (v1.0.0)

echo =======================================================
echo   S U P E R G E N C E
echo   Autonomous AI Operating Environment
echo =======================================================
echo.

if exist "%~dp0release\Supergence-Portable-1.0.0.exe" (
    echo [OK] Launching Supergence Portable Standalone...
    start "" "%~dp0release\Supergence-Portable-1.0.0.exe"
    exit /b 0
)

if exist "%~dp0release\win-unpacked\Supergence.exe" (
    echo [OK] Launching Supergence Native Desktop...
    start "" "%~dp0release\win-unpacked\Supergence.exe"
    exit /b 0
)

where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [OK] Launching Supergence Engine via Node.js...
    start "" http://localhost:3009/
    node bin\supergence.mjs start
    exit /b 0
)

echo [!] Neither compiled desktop binary nor Node.js runtime was detected.
echo Opening Installer Guide to get set up...
start "" "https://github.com/supergence/supergence"
pause
