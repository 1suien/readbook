#!/usr/bin/env bash
# 一键运行三套 E2E：核心链路 / 功能与备份 / 导入与格式
# 需要先 npm run build；本脚本会自动起 127.0.0.1:4173 的静态服务（若尚未运行）。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"

# 本环境里 Chromium 需要补齐的共享库与字体配置
if [ -f "$ROOT/tools/browser-env.sh" ]; then
  # shellcheck disable=SC1090
  source "$ROOT/tools/browser-env.sh"
fi

node scripts/build-fixtures.mjs

if ! curl -sf -o /dev/null http://127.0.0.1:4173/; then
  echo "[run-e2e] 启动静态服务 http://127.0.0.1:4173/"
  python3 -m http.server 4173 --bind 127.0.0.1 -d dist >/tmp/readbook-e2e-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill $SERVER_PID 2>/dev/null || true' EXIT
  for _ in $(seq 1 40); do
    curl -sf -o /dev/null http://127.0.0.1:4173/ && break
    sleep 0.25
  done
fi

node tests/e2e-core.mjs
node tests/e2e-features.mjs
node tests/e2e-formats.mjs
