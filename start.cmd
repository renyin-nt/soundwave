@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node"
if defined NODE_EXE goto run
if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if defined NODE_EXE goto run
echo.
echo   Node.js 22.13 or newer was not found.
echo   Please install Node.js, then run start.cmd again.
echo.
pause
exit /b 1

:run
"%NODE_EXE%" server.js
if errorlevel 1 pause
endlocal
