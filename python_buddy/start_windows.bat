@echo off
echo ============================================
echo   Buddy — Local Python Open-Source AI Server
echo ============================================

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo Python is not installed yet!
    echo Install Python 3.11+ from https://www.python.org/downloads/ (check "Add Python to PATH")
    pause
    exit /b 1
)

if not exist .venv (
    echo Creating Python virtual environment...
    python -m venv .venv
)

call .venv\Scripts\activate.bat
echo Installing open-source Python packages...
pip install --upgrade pip
pip install -r requirements.txt

echo.
echo Starting Buddy Python Server on http://localhost:8000 ...
python buddy_server.py
pause
