@echo off
setlocal
cd /d "%~dp0"
set "BAGONG_EN_VOICE=system"
python -B -X utf8 server.py --port 8932 --open
if errorlevel 1 pause
