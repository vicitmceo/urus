@echo off
setlocal enabledelayedexpansion

set ROOT=%~dp0
if "%ROOT:~-1%"=="\" set ROOT=%ROOT:~0,-1%
set BUILD=%ROOT%\build
set OUT=%ROOT%\cfmd_agent.exe
set SYNC=%~1

if not exist "%BUILD%" mkdir "%BUILD%"
cd /d "%BUILD%"

set CMAKE=cmake
where cmake >nul 2>&1
if errorlevel 1 set CMAKE=C:\w64devkit\bin\cmake.exe

set GEN=-G "MinGW Makefiles"
set CXX=g++
where g++ >nul 2>&1
if errorlevel 1 set CXX=C:\w64devkit\bin\g++.exe

if not exist "%ROOT%\config.h" (
    copy /Y "%ROOT%\config.example.h" "%ROOT%\config.h" >nul
    echo Created config.h from config.example.h — edit AGENT_SYNC_URL or run tools/gen_bot_agent_config.php
)

"%CMAKE%" %GEN% -DCMAKE_CXX_COMPILER="%CXX%" "%ROOT%"
if errorlevel 1 exit /b 1

"%CMAKE%" --build . --config Release
if errorlevel 1 exit /b 1

if exist "%BUILD%\cfmd_agent.exe" (
    copy /Y "%BUILD%\cfmd_agent.exe" "%OUT%" >nul
    echo OK: %OUT%
) else if exist "%BUILD%\Release\cfmd_agent.exe" (
    copy /Y "%BUILD%\Release\cfmd_agent.exe" "%OUT%" >nul
    echo OK: %OUT%
) else (
    echo Build finished but exe not found
    exit /b 1
)

endlocal
