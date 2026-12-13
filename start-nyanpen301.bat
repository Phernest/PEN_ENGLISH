: << 'NYAN_WINDOWS_BLOCK'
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
echo   nyanpen301 - PEN301 Study App (Local Folder Edition)
echo   Thu muc : %SERVE_DIR%
echo   Dia chi : %URL%
echo   Runtime : %RUNTIME%
echo   (Nhan Ctrl+C trong cua so nay de dung server)
echo ============================================================
echo.

if not "%NYAN_NO_BROWSER%"=="1" start "" "%URL%"

if "%RUNTIME%"=="py" py -3 -m http.server %PORT% --bind 127.0.0.1 --directory "%SERVE_DIR%"
if "%RUNTIME%"=="python" python -m http.server %PORT% --bind 127.0.0.1 --directory "%SERVE_DIR%"
if "%RUNTIME%"=="node" node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(process.argv[1]),port=Number(process.argv[2]);const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};http.createServer((req,res)=>{const u=decodeURIComponent((req.url||'/').split('?')[0]);const rel=u==='/'?'index.html':u.replace(/^\/+/,'');const fp=path.resolve(root,rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':mime[path.extname(fp).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(fp).pipe(res);}).listen(port,'127.0.0.1',()=>console.log('Server running at http://127.0.0.1:'+port+'/'));" "%SERVE_DIR%" "%PORT%"
if "%RUNTIME%"=="powershell" powershell -NoProfile -ExecutionPolicy Bypass -Command "$root=(Resolve-Path $env:SERVE_DIR).Path; $p=[int]$env:PORT; $l=New-Object System.Net.HttpListener; $l.Prefixes.Add('http://127.0.0.1:'+$p+'/'); $l.Start(); Write-Host ('Server running at http://127.0.0.1:'+$p+'/'); $m=@{'.html'='text/html; charset=utf-8';'.js'='application/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.json'='application/json; charset=utf-8';'.woff2'='font/woff2';'.svg'='image/svg+xml';'.png'='image/png';'.jpg'='image/jpeg';'.ico'='image/x-icon'}; try{while($l.IsListening){$ctx=$l.GetContext(); $rel=[Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/')); if(-not $rel){$rel='index.html'}; $fp=Join-Path $root $rel; if(Test-Path $fp -PathType Leaf){$b=[IO.File]::ReadAllBytes($fp); $ext=[IO.Path]::GetExtension($fp).ToLower(); $ctx.Response.ContentType=if($m.ContainsKey($ext)){$m[$ext]}else{'application/octet-stream'}; $ctx.Response.OutputStream.Write($b,0,$b.Length)}else{$ctx.Response.StatusCode=404}; $ctx.Response.Close()}}finally{$l.Stop()}"
exit /b 0
NYAN_WINDOWS_BLOCK

# ============================================================
# LINUX / MACOS LAUNCHER (POSIX sh / bash / zsh compatible)
# Run with: ./start-nyanpen301.bat  OR  bash start-nyanpen301.bat
# ============================================================
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
SERVE_DIR=""

if [ -f "$ROOT_DIR/dist/index.html" ]; then
  SERVE_DIR="$ROOT_DIR/dist"
elif [ -f "$ROOT_DIR/index.html" ]; then
  SERVE_DIR="$ROOT_DIR"
elif [ -f "$ROOT_DIR/package.json" ] && command -v npm >/dev/null 2>&1; then
  printf '[nyanpen301] Chua thay thu muc dist/. Dang tu dong build...\n'
  (cd "$ROOT_DIR" && npm run build)
  if [ -f "$ROOT_DIR/dist/index.html" ]; then
    SERVE_DIR="$ROOT_DIR/dist"
  fi
fi

if [ -z "$SERVE_DIR" ]; then
  printf '[LOI] Khong tim thay index.html hoac dist/index.html trong "%s".\n' "$ROOT_DIR" >&2
  exit 1
fi

RUNTIME=""
if command -v python3 >/dev/null 2>&1; then
  RUNTIME="python3"
elif command -v python >/dev/null 2>&1; then
  RUNTIME="python"
elif command -v node >/dev/null 2>&1; then
  RUNTIME="node"
else
  printf '[LOI] Can cai dat python3 hoac node de khoi chay local server.\n' >&2
  exit 1
fi

find_free_port() {
  if [ "$RUNTIME" = "python3" ] || [ "$RUNTIME" = "python" ]; then
    "$RUNTIME" -c '
import socket
for p in range(4173, 4191):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(("127.0.0.1", p))
        print(p)
        s.close()
        break
    except OSError:
        s.close()
'
  else
    node -e '
const net = require("net");
(async () => {
  for (let p = 4173; p <= 4190; p++) {
    const ok = await new Promise(res => {
      const s = net.createServer();
      s.once("error", () => res(false));
      s.once("listening", () => s.close(() => res(true)));
      s.listen(p, "127.0.0.1");
    });
    if (ok) { console.log(p); return; }
  }
  console.log(4173);
})();
'
  fi
}

PORT="$(find_free_port)"
[ -n "$PORT" ] || PORT="4173"
URL="http://127.0.0.1:$PORT/"

printf '\n============================================================\n'
printf '  nyanpen301 - PEN301 Study App (Local Folder Edition)\n'
printf '  Thu muc : %s\n' "$SERVE_DIR"
printf '  Dia chi : %s\n' "$URL"
printf '  Runtime : %s\n' "$RUNTIME"
printf '  (Nhan Ctrl+C de dung server)\n'
printf '============================================================\n\n'

if [ "${NYAN_NO_BROWSER:-0}" != "1" ]; then
  (
    sleep 0.6
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$URL" >/dev/null 2>&1 &
    elif command -v open >/dev/null 2>&1; then
      open "$URL" >/dev/null 2>&1 &
    fi
  ) &
fi

if [ "$RUNTIME" = "python3" ] || [ "$RUNTIME" = "python" ]; then
  exec "$RUNTIME" -m http.server "$PORT" --bind 127.0.0.1 --directory "$SERVE_DIR"
else
  exec node -e '
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve(process.argv[1]), port = Number(process.argv[2]);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};
http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = u === "/" ? "index.html" : u.replace(/^\/+/, "");
  const fp = path.resolve(root, rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
    res.writeHead(404);
    return res.end("Not found");
  }
  res.writeHead(200, {
    "Content-Type": mime[path.extname(fp).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-cache"
  });
  fs.createReadStream(fp).pipe(res);
}).listen(port, "127.0.0.1", () => console.log("Server running at http://127.0.0.1:" + port + "/"));
' "$SERVE_DIR" "$PORT"
fi
