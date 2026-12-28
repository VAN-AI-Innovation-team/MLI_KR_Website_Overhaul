@echo off
setlocal
cd /d "%~dp0backend" || exit /b 1
title MLI - Ctrl+C to stop
echo Opening MLI at http://127.0.0.1:8793/
echo Keep this window open while using the site.
if not exist "..\frontend\dist\site\index.html" (
  call npm.cmd --prefix ..\frontend run build
  if errorlevel 1 goto failed
)
if not exist ".build\worker.js" (
  call node_modules\.bin\wrangler.cmd deploy --dry-run --outdir .build
  if errorlevel 1 goto failed
)
set "openFlag=--open"
if "%~1"=="--no-open" set "openFlag="
node scripts/website-demo.mjs 8793 --reuse %openFlag%
if errorlevel 1 goto failed
exit /b 0
:failed
echo The preview could not start. See the error above and the setup steps in README.md.
pause
exit /b 1
