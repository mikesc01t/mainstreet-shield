@echo off
setlocal
REM Build Beacon Agent MSI (WiX 3.x). Run on Windows.
REM Prereqs: WiX Toolset 3.11+ (or WiX 3.x) installed; candle.exe + light.exe on PATH.
REM   choco install wixtoolset -y
REM Place next to this .bat (or pass paths): beacon-agent.exe, guide.pdf, <name>.wxs, enrollment-bootstrap.json
REM The .wxs and enrollment-bootstrap.json are emitted by: node carrier-mint.js --mode wxs ...

set NAME=%1
if "%NAME%"=="" set NAME=BeaconAgent

echo == Beacon MSI build (%NAME%) ==
if not exist "%NAME%.wxs" (
  echo ERROR: %NAME%.wxs not found next to this script.
  echo Mint it first: node carrier-mint.js --mode wxs --token ^<TOKEN^> --server ^<URL^> --name %NAME% --out .
  exit /b 1
)
if not exist "beacon-agent.exe" (echo ERROR: beacon-agent.exe missing.& exit /b 1)
if not exist "guide.pdf" (echo ERROR: guide.pdf missing.& exit /b 1)
if not exist "enrollment-bootstrap.json" (echo ERROR: enrollment-bootstrap.json missing.& exit /b 1)

candle.exe -nologo -arch x64 -out "%NAME%.wixobj" "%NAME%.wxs"
if errorlevel 1 exit /b 1
light.exe -nologo -ext WixUtilExtension -out "%NAME%.msi" "%NAME%.wixobj"
if errorlevel 1 exit /b 1

echo OK: %NAME%.msi
endlocal
