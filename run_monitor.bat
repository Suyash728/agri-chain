@echo off
rem ==============================================================================
rem AgriChain ESP32 Edge Node: flash sync + live telemetry dashboard (Windows 10/11)
rem Usage: run_monitor.bat [--port COM3] [--skip-sync] [--clear] [--batch BAT-APL-903]
rem The ESP32's COM port is detected automatically; pass --port to choose one.
rem ==============================================================================
setlocal EnableExtensions

chcp 65001 >nul
cd /d "%~dp0"
set "PROJECT_DIR=%~dp0"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"

call "%PROJECT_DIR%scripts\windows\find_python.bat"
if errorlevel 1 (
    pause
    exit /b 1
)

%PYTHON_CMD% -c "import serial, rich" >nul 2>nul
if errorlevel 1 (
    echo [ERROR] The monitor needs pyserial and rich in %PYTHON_CMD%.
    echo         Install them with:
    echo           %PYTHON_CMD% -m pip install -r hardware\requirements.txt
    pause
    exit /b 1
)

echo ========================================================
echo   AgriChain Edge Telemetry ^& LittleFS Sync Control
echo   ESP32 at 115200 baud ^(COM port auto-detected^)
echo   Keys: [S] sync  [B] link batch  [P] pause  [Q] quit
echo ========================================================

%PYTHON_CMD% "%PROJECT_DIR%hardware\monitor_live.py" %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
