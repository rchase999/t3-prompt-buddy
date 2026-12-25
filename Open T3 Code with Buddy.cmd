@echo off
if not exist "%~dp0open.mjs" (
  echo Please unzip the whole folder first, then open me from there.
  pause
  exit /b
)
set ELECTRON_RUN_AS_NODE=1
for /d %%D in ("%LOCALAPPDATA%\Programs\*t3*") do for %%F in ("%%D\T3 Code*.exe") do (
  start "" "%%F" "%~dp0open.mjs"
  exit /b
)
echo I could not find T3 Code on this computer.
pause
