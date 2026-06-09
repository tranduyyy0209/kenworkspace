#!/usr/bin/env bash
# Verify /preply-chats serves a bundle that includes the lesson voice UI.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
BASE="${1:-http://127.0.0.1:3000}"

echo "== Preply chats UI bundle check =="
echo "Server: $BASE"

if ! curl -sf --max-time 120 "$BASE/api/dev-build-stamp" >/tmp/dev-stamp.json 2>/dev/null; then
  echo "FAIL: dev server not reachable at $BASE"
  exit 1
fi
echo "Build stamp API:"
cat /tmp/dev-stamp.json
echo ""

echo "Compiling /preply-chats..."
curl -sf --max-time 120 "$BASE/preply-chats" -o /dev/null

echo "Searching .next for voice UI..."
FOUND=0
for needle in \
  "Bật voice buổi học" \
  "Start lesson voice" \
  "dolphinOpenProfileTutorVoiceGender" \
  "Giọng gia sư (audio buổi học)" \
  "Tutor voice (lesson audio)"; do
  if rg -q "$needle" .next 2>/dev/null; then
    echo "  OK  found: $needle"
    FOUND=1
  fi
done

if [ "$FOUND" -eq 0 ]; then
  echo "FAIL: voice UI strings not found in .next — run: npm run dev:fresh"
  exit 1
fi

echo ""
echo "PASS: fresh preply-chats bundle includes lesson voice controls."
