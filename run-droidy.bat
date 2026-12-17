@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo   Starting Droidy...
echo ========================================

if not exist "node_modules" (
    echo [1/2] Installing frontend dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo [RUN] Launching Droidy (Tauri Dev)...
call npm run tauri dev

if errorlevel 1 (
    echo.
    echo [ERROR] Droidy exited with an error.
    pause
)
