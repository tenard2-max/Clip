@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Armory Forge

where node >nul 2>&1
if errorlevel 1 goto :no_node
where npm >nul 2>&1
if errorlevel 1 goto :no_node

if not exist "node_modules\vite\" (
  echo 처음 실행이라 필요한 파일을 설치합니다. 잠시만 기다려 주세요.
  call npm install
  if errorlevel 1 goto :install_fail
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/' -TimeoutSec 2; if ($r.StatusCode -ge 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 (
  echo 이미 실행 중입니다. 브라우저를 엽니다.
  start "" "http://localhost:5173/"
  exit /b 0
)

echo Armory Forge를 시작합니다.
echo 이 창을 닫으면 게임이 종료됩니다.
echo 주소: http://localhost:5173/
call npm run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
if errorlevel 1 (
  echo.
  echo 시작하지 못했습니다. 5173 포트가 다른 프로그램에 쓰이고 있으면 그 프로그램을 끄고 다시 실행하세요.
  pause
  exit /b 1
)
exit /b 0

:no_node
echo Node.js가 설치되어 있지 않습니다.
echo https://nodejs.org 에서 LTS 버전을 설치한 뒤 이 파일을 다시 실행하세요.
pause
exit /b 1

:install_fail
echo 설치에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 실행하세요.
pause
exit /b 1
