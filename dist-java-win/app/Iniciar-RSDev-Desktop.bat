@echo off
title RSDev ColetorPro Desktop
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale o Node.js LTS em https://nodejs.org
  pause
  exit /b 1
)
node scripts\desktop-server.mjs
