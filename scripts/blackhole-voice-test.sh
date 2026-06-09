#!/usr/bin/env bash
# Test lesson voice: tutor + student TTS → BlackHole mic + Mac speakers.
# Requires: npm run dev, OPENAI_API_KEY, brew install switchaudio-osx
set -euo pipefail

ORIGIN="${KFC_DEV_ORIGIN:-http://127.0.0.1:3000}"

echo "==> POST $ORIGIN/api/preply-lesson-voice/test"
echo "    (Mở Preply classroom trước, Dolphin mic = BlackHole 2ch)"
curl -sS -X POST "$ORIGIN/api/preply-lesson-voice/test" \
  -H "Content-Type: application/json" \
  -d '{}' | python3 -m json.tool 2>/dev/null || curl -sS -X POST "$ORIGIN/api/preply-lesson-voice/test" -H "Content-Type: application/json" -d '{}'

echo ""
echo "==> Nghe ~1–2 phút tutor/student xen kẽ trên loa + mic ảo."
echo "    Dừng: curl -X DELETE $ORIGIN/api/preply-lesson-voice/test"
