@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1
title nyanpen301 - Local Study Server

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "SERVE_DIR="

if exist "%ROOT_DIR%\dist\index.html" (
  set "SERVE_DIR=%ROOT_DIR%\dist"
) else if exist "%ROOT_DIR%\index.html" (
  set "SERVE_DIR=%ROOT_DIR%"
) else if exist "%ROOT_DIR%\package.json" (
  echo [nyanpen301] Chua thay thu muc dist\. Dang tu dong build...
  pushd "%ROOT_DIR%"
  call npm run build
  popd
  if exist "%ROOT_DIR%\dist\index.html" set "SERVE_DIR=%ROOT_DIR%\dist"
)

if not defined SERVE_DIR (
  echo [LOI] Khong tim thay index.html hoac dist\index.html trong "%ROOT_DIR%".
  pause
  exit /b 1
)

set "PORT=4173"
set "PORT_FOUND=0"
for /l %%P in (4173,1,4190) do (
  if "!PORT_FOUND!"=="0" (
    netstat -ano -p tcp 2>nul | findstr /r /c:":%%P .*LISTENING" >nul
    if errorlevel 1 (
      set "PORT=%%P"
      set "PORT_FOUND=1"
    )
  )
)

set "URL=http://127.0.0.1:%PORT%/"
set "RUNTIME="
where py >nul 2>&1
if not errorlevel 1 set "RUNTIME=py"
if not defined RUNTIME (
  where python >nul 2>&1
  if not errorlevel 1 set "RUNTIME=python"
)
if not defined RUNTIME (
  where node >nul 2>&1
  if not errorlevel 1 set "RUNTIME=node"
)
if not defined RUNTIME (
  where powershell >nul 2>&1
  if not errorlevel 1 set "RUNTIME=powershell"
)

if not defined RUNTIME (
  echo [LOI] Khong tim thay Python, Node.js hoac PowerShell de khoi chay local server.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   nyanpen301 - PEN301 Study App (Windows Local Server)
echo   Thu muc : %SERVE_DIR%
echo   Dia chi : %URL%
echo   Runtime : %RUNTIME%
echo   (Nhan Ctrl+C trong cua so nay de dung server)
echo ============================================================
echo.

if not "%NYAN_NO_BROWSER%"=="1" start "" "%URL%"

if "%RUNTIME%"=="py" py -3 -m http.server %PORT% --bind 127.0.0.1 --directory "%SERVE_DIR%"
if "%RUNTIME%"=="python" python -m http.server %PORT% --bind 127.0.0.1 --directory "%SERVE_DIR%"
if "%RUNTIME%"=="node" node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(process.argv[1]),port=Number(process.argv[2]);const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};http.createServer((req,res)=>{const u=decodeURIComponent((req.url||'/').split('?')[0]);const rel=u==='/'?'index.html':u.replace(/^\/+/, '');const fp=path.resolve(root,rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':mime[path.extname(fp).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(fp).pipe(res);}).listen(port,'127.0.0.1',()=>console.log('Server running at http://127.0.0.1:'+port+'/'));" "%SERVE_DIR%" "%PORT%"
if "%RUNTIME%"=="powershell" powershell -NoProfile -ExecutionPolicy Bypass -Command "$root=(Resolve-Path $env:SERVE_DIR).Path; $p=[int]$env:PORT; $l=New-Object System.Net.HttpListener; $l.Prefixes.Add('http://127.0.0.1:'+$p+'/'); $l.Start(); Write-Host ('Server running at http://127.0.0.1:'+$p+'/'); $m=@{'.html'='text/html; charset=utf-8';'.js'='application/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.json'='application/json; charset=utf-8';'.woff2'='font/woff2';'.svg'='image/svg+xml';'.png'='image/png';'.jpg'='image/jpeg';'.ico'='image/x-icon'}; try{while($l.IsListening){$ctx=$l.GetContext(); $rel=[Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/')); if(-not $rel){$rel='index.html'}; $fp=Join-Path $root $rel; if(Test-Path $fp -PathType Leaf){$b=[IO.File]::ReadAllBytes($fp); $ext=[IO.Path]::GetExtension($fp).ToLower(); $ctx.Response.ContentType=if($m.ContainsKey($ext)){$m[$ext]}else{'application/octet-stream'}; $ctx.Response.OutputStream.Write($b,0,$b.Length)}else{$ctx.Response.StatusCode=404}; $ctx.Response.Close()}}finally{$l.Stop()}"
exit /b 0
