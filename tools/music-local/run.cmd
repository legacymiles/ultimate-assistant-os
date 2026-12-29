@echo off
rem The music studio on 127.0.0.1:3393, kept running.
rem start-hidden.vbs runs this with no window at sign-in (install-autostart.ps1).
rem A crash (exit code 1) is logged and restarted after 15 seconds; a clean exit
rem (exit 0: stopped, or already running) ends the loop.
cd /d "%~dp0"
if not exist out mkdir out
:again
echo %date% %time% starting music-local>> "out\music-local.log"
node "%~dp0server.mjs" >> "out\music-local.log" 2>&1
if errorlevel 1 (
  echo %date% %time% music-local stopped with an error, starting again in 15 s>> "out\music-local.log"
  timeout /t 15 /nobreak >nul
  goto again
)
