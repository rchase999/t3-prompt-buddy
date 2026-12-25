@echo off
title Prompt buddy
set "BUDDY=%USERPROFILE%\T3 Prompt Buddy"
set "BOX=%TEMP%\t3-prompt-buddy.tgz"
rem Already here? Then just open him: he updates himself, and changed files stay.
if exist "%BUDDY%\open.mjs" if exist "%BUDDY%\.installed.json" goto open
echo Fetching your buddy...
if not exist "%BUDDY%" mkdir "%BUDDY%"
"%SystemRoot%\System32\curl.exe" -fsSL -o "%BOX%" https://codeload.github.com/rchase999/t3-prompt-buddy/tar.gz/HEAD || goto failed
"%SystemRoot%\System32\tar.exe" -xzf "%BOX%" -C "%BUDDY%" --strip-components=1 || goto failed
del "%BOX%"
:open
call "%BUDDY%\Open T3 Code with Buddy.cmd"
exit /b
:failed
echo I could not get here. Is the internet on? Close this window and double-click me again.
pause
