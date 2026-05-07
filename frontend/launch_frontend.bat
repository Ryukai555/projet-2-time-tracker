@echo off
cd /d "%~dp0"
title DevPulse Frontend [5500]
echo.
echo === DevPulse Frontend (serveur HTTP statique) ===
echo URL : http://127.0.0.1:5500
echo Fermez cette fenetre pour arreter le serveur des fichiers.
echo.
python -m http.server 5500
