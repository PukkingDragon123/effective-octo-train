@echo off
set /p STEAMUSER=Steam user name: 
builder\steamcmd.exe +login %STEAMUSER% +run_app_build ..\scripts\app_build.vdf +quit
pause
