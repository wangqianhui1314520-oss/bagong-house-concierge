@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where python.exe >nul 2>nul
if errorlevel 1 (
 echo Please install Python 3.10+ and add python.exe to PATH.
 pause
 exit /b 1
)
python -B -X utf8 server.py --open
if errorlevel 1 pause
