@echo off
rem ==============================================================================
rem Shared helper for the Windows launchers: sets PYTHON_CMD to a working Python 3.10+.
rem   call scripts\windows\find_python.bat   ->  errorlevel 0 and PYTHON_CMD set, or errorlevel 1
rem Order: repo .venv, repo venv, the "py" launcher, then "python" on PATH.
rem Every candidate is actually run, because on Windows 11 "python" may be the Microsoft Store
rem alias stub, which exists on PATH but only prints an install hint (exit code 9009).
rem No setlocal here on purpose: PYTHON_CMD must survive into the calling script.
rem ==============================================================================

set "PYTHON_CMD="
set "_AGRI_ROOT=%~dp0..\..\"
set "_AGRI_CHECK=import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"

if exist "%_AGRI_ROOT%.venv\Scripts\python.exe" (
    "%_AGRI_ROOT%.venv\Scripts\python.exe" -c "%_AGRI_CHECK%" >nul 2>nul
    if not errorlevel 1 set PYTHON_CMD="%_AGRI_ROOT%.venv\Scripts\python.exe"
)
if not defined PYTHON_CMD if exist "%_AGRI_ROOT%venv\Scripts\python.exe" (
    "%_AGRI_ROOT%venv\Scripts\python.exe" -c "%_AGRI_CHECK%" >nul 2>nul
    if not errorlevel 1 set PYTHON_CMD="%_AGRI_ROOT%venv\Scripts\python.exe"
)
if not defined PYTHON_CMD (
    py -3 -c "%_AGRI_CHECK%" >nul 2>nul
    if not errorlevel 1 set "PYTHON_CMD=py -3"
)
if not defined PYTHON_CMD (
    python -c "%_AGRI_CHECK%" >nul 2>nul
    if not errorlevel 1 set "PYTHON_CMD=python"
)

set "_AGRI_ROOT="
set "_AGRI_CHECK="

if not defined PYTHON_CMD (
    echo [ERROR] Python 3.10 or newer was not found.
    echo         Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^)
    echo         or run:  winget install Python.Python.3.12
    echo         Then create the environment from the project folder:
    echo           py -3 -m venv .venv
    echo           .venv\Scripts\pip install -r backend\requirements.txt -r trust-layer\requirements.txt -r hardware\requirements.txt
    exit /b 1
)
exit /b 0
