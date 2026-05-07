@echo off
setlocal
cd /d "%~dp0"

echo.
echo  Demarrage DevPulse...
echo.

set "BACK_BAT=%~dp0backend\launch_backend.bat"
set "FRONT_BAT=%~dp0frontend\launch_frontend.bat"

if not exist "%BACK_BAT%" (
  echo ERREUR : introuvable %BACK_BAT%
  pause
  exit /b 1
)
if not exist "%FRONT_BAT%" (
  echo ERREUR : introuvable %FRONT_BAT%
  pause
  exit /b 1
)

start "DevPulse API [8765]" cmd /k call "%BACK_BAT%"
start "DevPulse Frontend [5500]" cmd /k call "%FRONT_BAT%"

echo Attente du demarrage des serveurs (4 secondes)...
timeout /t 4 /nobreak >nul

start "" "http://127.0.0.1:5500"

echo.
echo  Navigateur ouvert sur http://127.0.0.1:5500
echo  Deux fenetres restent ouvertes : API ^(8765^) et Frontend ^(5500^) — logs visibles.
echo  Pour arreter : fermez ces fenetres ou voir stop_devpulse.md
echo.
pause
endlocal
