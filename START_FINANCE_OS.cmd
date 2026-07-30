@echo off
setlocal
cd /d "%~dp0"
set "FINANCE_OS_DATA_MODE=sandbox"

where node >nul 2>nul
if errorlevel 1 (
  echo Finance OS needs Node.js 24.
  echo Download the LTS installer from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing Finance OS for the first time...
  call npm ci
  if errorlevel 1 (
    echo.
    echo Installation failed. Keep this window open and share the error text.
    pause
    exit /b 1
  )
)

if not exist ".env.local" (
  call npm run setup
)

:check_credentials
findstr /R /C:"^PLAID_CLIENT_ID=." ".env.local" >nul
if errorlevel 1 goto configure
findstr /R /C:"^PLAID_SANDBOX_SECRET=." ".env.local" >nul
if not errorlevel 1 goto run
findstr /R /C:"^PLAID_SECRET=." ".env.local" >nul
if not errorlevel 1 goto run
goto configure

:configure
echo.
echo Add your Plaid Client ID and Sandbox secret, save the file, then close Notepad.
echo Existing installs may keep using PLAID_SECRET. New installs should use PLAID_SANDBOX_SECRET.
start /wait notepad ".env.local"
goto check_credentials

:run
echo.
echo Starting Finance OS in SANDBOX mode.
echo Your existing fake-account database will remain separate from real data.
echo Open http://127.0.0.1:3000/setup
echo Press Ctrl+C here when you want to stop it.
call npm run dev
