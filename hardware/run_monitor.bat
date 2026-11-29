@echo off
rem Convenience copy for running from inside hardware\; the real launcher is ..\run_monitor.bat.
call "%~dp0..\run_monitor.bat" %*
exit /b %ERRORLEVEL%
