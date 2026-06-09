#!/usr/bin/env bash
# Test lesson voice: tutor + student TTS → BlackHole mic + Mac speakers.
# Requires: npm run dev, OPENAI_API_KEY, brew install switchaudio-osx
set -euo pipefail

ORIGIN="${KFC_DEV_ORIGIN:-http://127.0.0.1:3000}"

echo "==> POST $ORIGIN/api/preply-lesson-voice/test (50p AI lecture, ~3–8 phút prep)"
echo "    Mở Preply classroom trước, Dolphin mic = BlackHole 2ch"
curl -sS -X POST "$ORIGIN/api/preply-lesson-voice/test" \
  -H "Content-Type: application/json" \
  -d '{"durationSec":3000}' | python3 -m json.tool 2>/dev/null || curl -sS -X POST "$ORIGIN/api/preply-lesson-voice/test" -H "Content-Type: application/json" -d '{"durationSec":3000}'

echo ""
echo "==> Nghe liên tục — buổi 50p ≈ ~250 phút giọng (5×, xem segmentCount trong JSON)."
echo "    Test nhanh 12 đoạn: curl -X POST ... -d '{\"maxSegments\":12,\"quick\":true}'"
echo "    Dừng: curl -X DELETE $ORIGIN/api/preply-lesson-voice/test"
