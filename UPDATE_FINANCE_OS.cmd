@echo off
setlocal
cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed yet.
  echo Install Git for Windows from https://git-scm.com/download/win
  echo Then reopen this folder and run UPDATE_FINANCE_OS.cmd again.
  pause
  exit /b 1
)

if not exist ".git" (
  echo This copy was installed from a ZIP and is not connected to GitHub yet.
  echo Follow docs\GITHUB_UPDATES.md once to convert it safely.
  pause
  exit /b 1
)

for /f "delims=" %%i in ('git status --porcelain --untracked-files=no') do (
  echo Finance OS source files have local changes, so the update was stopped.
  echo Your .env.local and .finance-os data are ignored and do not cause this warning.
  echo Review the source changes before updating.
  pause
  exit /b 1
)

echo Downloading the latest reviewed Finance OS source...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo The source update did not complete. No financial data was changed.
  pause
  exit /b 1
)

echo Refreshing locked dependencies...
call npm ci
if errorlevel 1 (
  echo.
  echo The source updated, but dependency installation needs attention.
  pause
  exit /b 1
)

echo.
echo Finance OS is updated. Your credentials, databases, and encryption keys were preserved.
pause
