@echo off
title RUNNALYZE Launcher
cd /d "%~dp0"

if not exist "build\index.html" (
  echo Building RUNNALYZE production bundle for the first time...
  call npm run build
)

echo Starting RUNNALYZE server on http://localhost:4000 ...
start "RUNNALYZE Server" /min node server\index.js
timeout /t 2 /nobreak >nul

REM Open in frameless app window using Edge or Chrome
where msedge >nul 2>nul
if %errorlevel%==0 (
  start msedge --app=http://localhost:4000
  exit /b
)
start http://localhost:4000
