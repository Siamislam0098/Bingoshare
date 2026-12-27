@echo off
cd /d "%~dp0"
node src\cleanup.js >> cleanup.log 2>&1