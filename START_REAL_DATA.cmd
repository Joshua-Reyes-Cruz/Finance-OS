@echo off
setlocal
cd /d "%~dp0"
set "FINANCE_OS_DATA_MODE=real"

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
findstr /R /C:"^PLAID_PRODUCTION_SECRET=." ".env.local" >nul
if errorlevel 1 goto configure
findstr /X /C:"FINANCE_OS_REAL_DATA_ACK=I_UNDERSTAND" ".env.local" >nul
if errorlevel 1 goto configure
goto run

:configure
echo.
echo REAL DATA MODE IS LOCKED.
echo Add your Plaid Client ID, Production secret, and this exact line:
echo FINANCE_OS_REAL_DATA_ACK=I_UNDERSTAND
echo.
echo Save the file, then close Notepad. Never paste these values into chat or GitHub.
start /wait notepad ".env.local"
goto check_credentials

:run
echo.
echo Starting Finance OS in REAL DATA mode.
echo Real records use .finance-os\real\finance-os.db and a separate encryption key.
echo Open http://127.0.0.1:3000/setup
echo Press Ctrl+C here when you want to stop it.
call npm run dev
