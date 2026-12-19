@echo off
setlocal
chcp 65001 >nul
title Bagong House - Reset Staff Password
cd /d "%~dp0"

rem Keep this file ASCII-only: cmd.exe mis-parses non-ASCII lines after chcp 65001.
rem Chinese instructions live in reset-staff-help.txt and are printed with "type".

set "PY="
if exist "C:\Python314\python.exe" set "PY=C:\Python314\python.exe"
if not defined PY (
  where python.exe >nul 2>nul
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo Python not found. Install Python 3.10+ and tick "Add python.exe to PATH".
  pause
  exit /b 1
)

if exist "reset-staff-help.txt" type "reset-staff-help.txt"
echo.
"%PY%" -B -X utf8 accounts.py --reset-staff
echo.
pause
