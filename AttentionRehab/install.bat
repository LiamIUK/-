@echo off
chcp 65001 >nul
cd /d %~dp0
echo ============================================
echo   Installing dependencies...
echo ============================================
python -m pip install -r requirements.txt
if errorlevel 1 (
  echo.
  echo Default source failed, trying Tsinghua mirror...
  python -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
)
if errorlevel 1 (
  echo.
  echo [ERROR] Install failed. Check Python installation and network.
) else (
  echo.
  echo [OK] Dependencies installed. Double-click start.bat to run.
)
pause
