@echo off
setlocal
cd /d "%~dp0"
rem Use the separate desktop executable to reopen the UI when the host is already running.
start "Lighten012-Sunshine host" /min "%~dp0sunshine.exe"
start "" "%~dp0desktop\Lighten012-Sunshine.exe"
endlocal
