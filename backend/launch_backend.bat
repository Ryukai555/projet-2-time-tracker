@echo off
cd /d "%~dp0"
title DevPulse API [8765]
if exist ".venv\Scripts\activate.bat" (
  call ".venv\Scripts\activate.bat"
)
echo.
echo === DevPulse API (FastAPI / Uvicorn) ===
echo URL : http://127.0.0.1:8765   Docs : http://127.0.0.1:8765/docs
echo Fermez cette fenetre pour arreter le backend.
echo.
python -m uvicorn main:app --host 127.0.0.1 --port 8765 --reload
