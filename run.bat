@echo off
setlocal

cd /d "%~dp0"

if not exist ".env" (
    echo ERROR: .env file not found.
    echo.
    echo Copy .env.example to .env and fill in your Supabase credentials.
    echo See RUN.md for step-by-step instructions.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo npm install failed. Check your Node.js installation.
        pause
        exit /b 1
    )
)

echo Starting Bike Map dev server...
echo The browser will open automatically when the server is ready.
echo Press Ctrl+C to stop.
echo.

call npm run dev -- --open
