#!/usr/bin/env bash
# Kill stale Next on :3000, wipe .next, start dev with a visible build stamp.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "→ Stopping processes on port 3000..."
lsof -ti :3000 | xargs kill -9 2>/dev/null || true
sleep 1

echo "→ Removing .next cache..."
rm -rf .next

export NEXT_PUBLIC_DEV_BUILD_STAMP="$(date +%Y%m%d-%H%M%S)"
echo "→ Build stamp: $NEXT_PUBLIC_DEV_BUILD_STAMP"
echo "→ Open http://127.0.0.1:3000/preply-chats (use 127.0.0.1, not localhost, same tab)"
echo ""

exec npx next dev --webpack --hostname 127.0.0.1
