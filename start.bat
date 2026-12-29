@echo off
rem Optional Windows convenience launcher. Cross-platform: npm install && npm start
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 22.13+ is required: https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing dependencies...
  call npm install --omit=dev
)

if not defined PORT set "PORT=3000"
start "" /b cmd /c "ping 127.0.0.1 -n 3 >nul & start http://localhost:%PORT%"
call npm start
pause
