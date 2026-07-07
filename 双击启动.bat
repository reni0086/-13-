@echo off
setlocal EnableExtensions
chcp 65001 >nul

cd /d "%~dp0"

echo.
echo Jiangsu Railway Map - Quick Start
echo Project folder: %cd%
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found.
  echo Please install Node.js 20 or later first:
  echo https://nodejs.org/
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Please reinstall Node.js.
  echo.
  pause
  exit /b 1
)

echo Node version:
node -v
echo.

if not exist "package.json" (
  echo [ERROR] package.json was not found.
  echo Please put this script in the project root folder.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies. This may take a few minutes...
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

set "PORT=5173"
set "URL=http://127.0.0.1:%PORT%"

powershell -NoProfile -Command "try { $c = Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo Service is already running: %URL%
  start "" "%URL%"
  echo.
  echo Browser opened. If the page is blank, wait a moment and refresh.
  pause
  exit /b 0
)

echo Starting local web server...
start "Jiangsu Railway Map Server" /min cmd /c "npm run dev -- --port %PORT%"

echo Waiting for server...
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing '%URL%' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
  if not errorlevel 1 goto READY
  timeout /t 1 /nobreak >nul
)

echo.
echo [ERROR] Server did not start in time.
echo Please run this command manually in the project folder:
echo npm run dev
echo.
pause
exit /b 1

:READY
echo.
echo Started successfully: %URL%
start "" "%URL%"
echo.
echo Browser opened. Keep the server window running while using the page.
pause
