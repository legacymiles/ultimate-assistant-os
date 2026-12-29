@echo off
rem The music studio on 127.0.0.1:3393, kept running.
rem start-hidden.vbs runs this with no window at sign-in (install-autostart.ps1).
rem Any exit but 0 (a crash, or the process being killed, which leaves a
rem negative code) is logged and restarted after 15 seconds. A clean exit 0
rem (stopped, or already running) ends the loop.
rem The wait is ping, not timeout: timeout quits at once with no console attached.
cd /d "%~dp0"
if not exist out mkdir out
:again
echo %date% %time% starting music-local>> "out\music-local.log"
node "%~dp0server.mjs" >> "out\music-local.log" 2>&1
if "%errorlevel%"=="0" goto :eof
echo %date% %time% music-local stopped with code %errorlevel%, starting again in 15 s>> "out\music-local.log"
ping -n 16 127.0.0.1 >nul
goto again
