@echo off
setlocal DisableDelayedExpansion
if not exist "%~dp0App\resources\portable-v1" goto missing
if not exist "%~dp0App\USB Client.exe" goto missing
if not exist "%~dp0Data\" goto missing
set "ELECTRON_RUN_AS_NODE="
set "NODE_OPTIONS="
set "NODE_PATH="
set "ELECTRON_ENABLE_LOGGING="
set "ELECTRON_LOG_FILE="
set "T3CODE_PORTABLE=true"
set "T3CODE_HOME=%~dp0Data"
set "T3CODE_DESKTOP_USER_DATA_DIR=%~dp0Data\profile"
set "T3CODE_DISABLE_AUTO_UPDATE=true"
cd /d "%~dp0App" || exit /b 1
start "" "%~dp0App\USB Client.exe"
exit /b %errorlevel%
:missing
echo USB Client - App ou Data absent. Extraire le ZIP complet. 1>&2
pause
exit /b 1
