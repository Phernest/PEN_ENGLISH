#!/usr/bin/env sh
set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
SERVE_DIR=""

if [ -f "$ROOT_DIR/dist/index.html" ]; then
  SERVE_DIR="$ROOT_DIR/dist"
elif [ -f "$ROOT_DIR/index.html" ]; then
  SERVE_DIR="$ROOT_DIR"
elif [ -f "$ROOT_DIR/package.json" ] && command -v npm >/dev/null 2>&1; then
  printf "[nyanpen301] Chua thay thu muc dist/. Dang tu dong build...\n"
  (cd "$ROOT_DIR" && npm run build)
  if [ -f "$ROOT_DIR/dist/index.html" ]; then SERVE_DIR="$ROOT_DIR/dist"; fi
fi

if [ -z "$SERVE_DIR" ]; then
  printf "[LOI] Khong tim thay index.html hoac dist/index.html trong %s\n" "$ROOT_DIR" >&2
  exit 1
fi

RUNTIME=""
if command -v python3 >/dev/null 2>&1; then RUNTIME="python3"
elif command -v python >/dev/null 2>&1; then RUNTIME="python"
elif command -v node >/dev/null 2>&1; then RUNTIME="node"
else printf "[LOI] Can cai python3 hoac node de khoi chay local server.\n" >&2; exit 1; fi

PORT="4173"
if [ "$RUNTIME" = "python3" ] || [ "$RUNTIME" = "python" ]; then
  PORT="$("$RUNTIME" -c "import socket
for p in range(4173, 4191):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(('127.0.0.1', p)); print(p); s.close(); break
    except OSError:
        s.close()")"
fi
[ -n "$PORT" ] || PORT="4173"
URL="http://127.0.0.1:$PORT/"

printf "\n============================================================\n"
printf "  nyanpen301 - PEN301 Study App (macOS / Linux Server)\n"
printf "  Thu muc : %s\n" "$SERVE_DIR"
printf "  Dia chi : %s\n" "$URL"
printf "  Runtime : %s\n" "$RUNTIME"
printf "  (Nhan Ctrl+C de dung server)\n"
printf "============================================================\n\n"

if [ "${NYAN_NO_BROWSER:-0}" != "1" ]; then
  (sleep 0.5; if command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 & elif command -v open >/dev/null 2>&1; then open "$URL" >/dev/null 2>&1 & fi) &
fi

if [ "$RUNTIME" = "python3" ] || [ "$RUNTIME" = "python" ]; then
  exec "$RUNTIME" -m http.server "$PORT" --bind 127.0.0.1 --directory "$SERVE_DIR"
else
  exec node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve(process.argv[1]),port=Number(process.argv[2]);const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};http.createServer((req,res)=>{const u=decodeURIComponent((req.url||'/').split('?')[0]);const rel=u==='/'?'index.html':u.replace(/^\/+/, '');const fp=path.resolve(root,rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||!fs.statSync(fp).isFile()){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':mime[path.extname(fp).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(fp).pipe(res);}).listen(port,'127.0.0.1',()=>console.log('Server running at http://127.0.0.1:'+port+'/'));" "$SERVE_DIR" "$PORT"
fi
