@echo off
chcp 65001 >nul
cd /d %~dp0
echo Starting Attention Rehab System...
python run.py
pause
