@echo off
chcp 65001 >nul
title InsureCore
cd /d "%~dp0"

echo.
echo  ==========================================
echo   InsureCore - insurance management system
echo  ==========================================
echo.

REM 1) Node.js is what runs everything; without it nothing else can start.
where node >nul 2>nul
if errorlevel 1 (
  echo  [!] Node.js is not installed on this machine.
  echo      Install the LTS version from https://nodejs.org then run this file again.
  echo      It is a normal installer: Next, Next, Finish. No options to change.
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo  Node.js found: %%v

REM 2) No database server, no password, no .env needed in this build: the data
REM    lives in data\insurecore.sqlite and is created automatically below.
echo  Database: SQLite file, nothing to install.
echo.

REM 3) Packages. Only needed once, and only this step needs internet.
if not exist "node_modules" (
  echo  Installing packages for the first time (needs internet, one time only)...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo  [!] npm install failed. Check the internet connection and run this file again.
    pause
    exit /b 1
  )
)

REM 3) The database file: created only if it is not there yet, so data is never wiped.
echo  Checking the database...
node scripts\ensure-db.js
if errorlevel 1 (
  echo.
  echo  [!] The database could not be prepared. The message above says why.
  pause
  exit /b 1
)

REM 4) The application. The browser opens once the server answers.
echo.
echo  Starting... the browser will open at http://localhost:4000
start "" cmd /c "timeout /t 4 >nul & start http://localhost:4000"
node server.js

echo.
echo  The server stopped. Press any key to close this window.
pause >nul
