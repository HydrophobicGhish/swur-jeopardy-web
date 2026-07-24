@echo off
setlocal

set "PROJECT_ROOT=%~dp0.."
set "APP_URL=http://localhost:5173"
cd /d "%PROJECT_ROOT%"

if not exist "node_modules\vite\bin\vite.js" (
    echo Could not find the installed SWuR Jeopardy dependencies.
    echo.
    echo Run setup first:
    echo   npm.cmd install
    echo.
    pause
    exit /b 1
)

curl.exe --silent --fail --output NUL "%APP_URL%" >NUL 2>&1
if not errorlevel 1 (
    start "" "%APP_URL%"
    exit /b 0
)

echo Starting SWuR Jeopardy...
npm.cmd run dev -- --host localhost --port 5173 --strictPort --open
