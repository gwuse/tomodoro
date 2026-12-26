@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [Tomodoro] Starting local offline Pomodoro studio at http://127.0.0.1:8080 ...
    node "%~dp0bin\tomodoro.mjs" serve --port 8080 --open
) else (
    echo [Tomodoro] Node.js not found, opening index.html directly in browser...
    start "" "%~dp0index.html"
)
