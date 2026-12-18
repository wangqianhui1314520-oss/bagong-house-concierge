@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
python -B -X utf8 accounts.py --setup-code
pause
