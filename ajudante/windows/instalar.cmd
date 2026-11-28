@echo off
rem Instala o ajudante do Maestro (Spotify e outros apps do computador).
rem Basta dar dois cliques neste arquivo.
chcp 65001 >nul
title Maestro - instalar ajudante
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1"
echo.
echo Pode fechar esta janela.
pause >nul
