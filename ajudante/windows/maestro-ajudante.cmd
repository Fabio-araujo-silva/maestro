@echo off
rem Chamado pelo Chrome (Native Messaging). Nao precisa abrir este arquivo.
powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0maestro-ajudante.ps1"
