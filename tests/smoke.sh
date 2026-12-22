#!/bin/sh
# tests/smoke.sh TERNTS: a packaged binary runs, compiles, and serves an app with the files beside it.
set -eu
BIN="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
D="$(mktemp -d)"
trap 'kill $PID 2>/dev/null || true; rm -rf "$D"' EXIT
PID=
"$BIN" --version
"$BIN" --help | grep -q "ternts serve"
mkdir "$D/node_modules" "$D/node_modules/tailwindcss"
echo '{"name":"tailwindcss","version":"4.0.0","style":"index.css"}' > "$D/node_modules/tailwindcss/package.json"
echo '@theme { --spacing: 4px; } @tailwind utilities;' > "$D/node_modules/tailwindcss/index.css"
echo '<div id="root"></div><script type="module" src="/main.ts"></script>' > "$D/index.html"
echo '@import "tailwindcss";' > "$D/a.css"
echo 'import "./a.css"; const n: number = 41; document.body.className = "p-[7px]"; console.log(n + 1);' > "$D/main.ts"
"$BIN" "$D/main.ts" | grep -q "const n = 41"
"$BIN" serve "$D" --port 5397 > "$D/log" 2>&1 &
PID=$!
i=0
until curl -sf http://localhost:5397/ > "$D/page"; do i=$((i + 1)); [ $i -lt 100 ] || { cat "$D/log"; exit 1; }; sleep 0.1; done
grep -q "/@ternts/client.js" "$D/page"
curl -sf http://localhost:5397/@ternts/client.js | grep -q "__def"
curl -sf http://localhost:5397/@b/0 > "$D/b"
grep -q "const n = 41" "$D/b"
grep -q "padding: 7px" "$D/b"
echo "smoke: ok"
