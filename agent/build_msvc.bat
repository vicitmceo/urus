@echo off
setlocal
set ROOT=%~dp0
if "%ROOT:~-1%"=="\" set ROOT=%ROOT:~0,-1%

set VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe
if not exist "%VSWHERE%" (
    echo vswhere not found — install Visual Studio with C++ workload
    exit /b 1
)

for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set VSROOT=%%i
if not exist "%VSROOT%" (
    echo Visual Studio C++ tools not found
    exit /b 1
)

call "%VSROOT%\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 exit /b 1

set BUILD=%ROOT%\build-msvc
if not exist "%BUILD%" mkdir "%BUILD%"
cd /d "%BUILD%"

cmake -G "Ninja" -DAGENT_USE_MASM=ON "%ROOT%"
if errorlevel 1 exit /b 1
cmake --build . --config Release
if errorlevel 1 exit /b 1

if exist "%BUILD%\cfmd_agent.exe" (
    copy /Y "%BUILD%\cfmd_agent.exe" "%ROOT%\cfmd_agent.exe" >nul
    echo OK: %ROOT%\cfmd_agent.exe ^(MSVC + MASM^)
) else (
    echo exe not found
    exit /b 1
)
endlocal
