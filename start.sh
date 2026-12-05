#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
ROOT="$(pwd)"

echo "[start] Installing dependencies"
if [ -f package-lock.json ]; then
  /usr/bin/time -p npm ci --no-audit --no-fund
else
  /usr/bin/time -p npm install --no-audit --no-fund
fi

echo "[start] Building static site"
/usr/bin/time -p npm run build

echo "[start] Declaring deployment output"
OUT="{\"project\":\"$ROOT\",\"directory\":\"$ROOT/dist\"}"
printf '%s\n' "$OUT" > "$ROOT/deployment-output.json"
if [ -n "${OPENCODE_WEB_DIR:-}" ]; then
  printf '%s\n' "$OUT" > "$OPENCODE_WEB_DIR/deployment-output.json"
fi

echo "[start] Serving $ROOT/dist on port $PORT"
export PORT
/usr/bin/time -p node scripts/serve.mjs
