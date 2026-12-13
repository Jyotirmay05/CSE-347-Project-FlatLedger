@echo off
title FlatLedger
cd /d "%~dp0"
echo.
echo   FlatLedger - starting...
echo   (Make sure MySQL is started in the XAMPP Control Panel first.)
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo   Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b
)
if not exist node_modules (
  echo   First run: installing packages, please wait...
  call npm install
)
start "" http://localhost:3000
call npm start
pause
