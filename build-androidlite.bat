@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo   Building AndroidLite Installer...
echo ========================================

if not exist "node_modules" (
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

call npm run tauri build

if errorlevel 1 (
    echo.
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo.
echo [DONE] Build artifacts:
echo   src-tauri\target\release\bundle\
explorer "src-tauri\target\release\bundle"
pause
