@echo off
rem Remove o ajudante do Maestro.
chcp 65001 >nul
title Maestro - remover ajudante
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0desinstalar.ps1"
echo.
echo Pode fechar esta janela.
pause >nul
