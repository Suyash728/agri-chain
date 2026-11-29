@echo off
rem ==============================================================================
rem AgriChain Full-Stack Runner (Windows 10/11 Command Prompt or double-click)
rem Usage: run.bat [--no-browser] [--simulator] [--no-seed] [--kill-ports]
rem ==============================================================================
setlocal EnableExtensions

chcp 65001 >nul
cd /d "%~dp0"
set "PROJECT_DIR=%~dp0"
rem Child Python processes log to files; UTF-8 mode keeps emoji / rupee signs from crashing them.
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"

call "%PROJECT_DIR%scripts\windows\find_python.bat"
if errorlevel 1 (
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    echo         Install Node.js 20+ from https://nodejs.org ^(or: winget install OpenJS.NodeJS.LTS^)
    pause
    exit /b 1
)

%PYTHON_CMD% "%PROJECT_DIR%run.py" %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
