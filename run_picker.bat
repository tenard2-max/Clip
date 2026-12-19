@echo off
setlocal
title Armory Forge - Character Picker
cd /d "%~dp0"

where py >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python launcher 'py' not found. Install Python 3 from https://www.python.org and retry.
  pause
  exit /b 1
)

py -3 -c "import streamlit" >nul 2>nul
if errorlevel 1 (
  echo [SETUP] Installing streamlit...
  py -3 -m pip install --user streamlit
  if errorlevel 1 (
    echo [ERROR] streamlit install failed.
    pause
    exit /b 1
  )
)

echo [RUN] Starting Character Picker at http://localhost:8501 ...
echo       Close this window or press Ctrl+C to stop.
py -3 -m streamlit run tools\character_picker\app.py --server.port 8501
pause
