@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Please install Node.js to continue.
  pause
  exit /b 1
)
set "PORT=0"
node.exe "%~dp0server.mjs" --open
if errorlevel 1 pause
