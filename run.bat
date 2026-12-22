@echo off
setlocal
title Armory Forge - Dev Server
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js/npm not found. Install from https://nodejs.org and retry.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [SETUP] node_modules missing - running npm install...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo [RUN] Checking for an existing Armory Forge dev server...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\stop_dev_server.ps1"
if errorlevel 1 (
  echo [ERROR] Could not stop the existing dev server.
  pause
  exit /b 1
)

echo [RUN] Starting Armory Forge (browser opens automatically; default http://localhost:5173) ...
echo       Close this window or press Ctrl+C to stop.
call npm run dev -- --open
pause
