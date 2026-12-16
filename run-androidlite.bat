@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo   Starting AndroidLite...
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

echo [RUN] Launching AndroidLite (Tauri Dev)...
call npm run tauri dev

if errorlevel 1 (
    echo.
    echo [ERROR] AndroidLite exited with an error.
    pause
)
