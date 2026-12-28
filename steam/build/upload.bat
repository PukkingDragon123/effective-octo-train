@echo off
rem Puts the Windows game on Steam. Copy this file and lon-yan-plaithang-windows-x64.zip into
rem the Steamworks SDK folder  sdk\tools\ContentBuilder  and double-click it.
setlocal
cd /d "%~dp0"
if not exist "builder\steamcmd.exe" goto noplace
if not exist "lon-yan-plaithang-windows-x64.zip" goto nozip
set /p APPID=App ID (a number from Steamworks): 
set /a DEPOTID=APPID+1
set /p DEPOTID=Depot ID (press Enter for %DEPOTID%): 
set /p STEAMUSER=Steam user name: 
echo Unpacking the game...
if exist "content\LonYanPlaiThang" rmdir /s /q "content\LonYanPlaiThang"
if not exist "content" mkdir "content"
if not exist "scripts" mkdir "scripts"
if not exist "output" mkdir "output"
tar -xf "lon-yan-plaithang-windows-x64.zip" -C content
if not exist "content\LonYanPlaiThang\LonYanPlaiThang.exe" goto nogame
set F=scripts\lonyan.vdf
>"%F%" echo "AppBuild"
>>"%F%" echo {
>>"%F%" echo   "AppID" "%APPID%"
>>"%F%" echo   "Desc" "Lon Yan Plai Thang, Windows"
>>"%F%" echo   "ContentRoot" "..\content\"
>>"%F%" echo   "BuildOutput" "..\output\"
>>"%F%" echo   "Depots"
>>"%F%" echo   {
>>"%F%" echo     "%DEPOTID%"
>>"%F%" echo     {
>>"%F%" echo       "FileMapping"
>>"%F%" echo       {
>>"%F%" echo         "LocalPath" "LonYanPlaiThang\*"
>>"%F%" echo         "DepotPath" "."
>>"%F%" echo         "Recursive" "1"
>>"%F%" echo       }
>>"%F%" echo     }
>>"%F%" echo   }
>>"%F%" echo }
echo Uploading. Steam asks for your password and the code from Steam Guard.
builder\steamcmd.exe +login "%STEAMUSER%" +run_app_build "%~dp0%F%" +quit
echo.
echo If it says "Successfully finished", open  https://partner.steamgames.com/apps/builds/%APPID%
echo and set this build live on the "default" branch.
pause
exit /b
:noplace
echo Put this file into the SDK folder  sdk\tools\ContentBuilder  first.
pause
exit /b
:nozip
echo Put lon-yan-plaithang-windows-x64.zip next to this file first.
pause
exit /b
:nogame
echo The game could not be unpacked. Unpack the zip by hand into the "content" folder and try again.
pause
exit /b
