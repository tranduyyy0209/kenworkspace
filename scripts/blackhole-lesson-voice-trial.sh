#!/usr/bin/env bash
# Trial 25 phút: AI chat đúng môn → TTS tutor/student (KHÔNG pink noise).
# Cần: npm run dev, OPENAI_API_KEY, BlackHole + switchaudio-osx.
#
#   npm run blackhole:lesson-voice-trial
#   PREPLY_TEST_SUBJECT=math npm run blackhole:lesson-voice-trial
#   curl -X DELETE http://127.0.0.1:3000/api/local-mac-audio-on   # dừng
set -euo pipefail

ORIGIN="${KFC_DEV_ORIGIN:-http://127.0.0.1:3000}"
SUBJECT="${PREPLY_TEST_SUBJECT:-english_general}"
TUTOR_GENDER="${PREPLY_TUTOR_VOICE_GENDER:-male}"

if ! curl -sS -m 3 -o /dev/null "$ORIGIN/api/local-mac-audio-on" 2>/dev/null; then
  echo "Lỗi: không kết nối $ORIGIN — chạy «npm run dev» ở terminal khác trước." >&2
  exit 1
fi

echo "==> 1/2 Sinh chat trial 25 phút (môn: $SUBJECT)..."
THREAD_JSON=$(curl -sS -m 180 -X POST "$ORIGIN/api/preply-chat-pair" \
  -H "Content-Type: application/json" \
  -d "{\"kind\":\"trial\",\"subject\":\"$SUBJECT\"}") || {
  echo "Lỗi: không gọi được /api/preply-chat-pair (dev server tắt?)" >&2
  exit 1
}

PAYLOAD=$(echo "$THREAD_JSON" | python3 -c '
import json, sys, time
try:
    t = json.load(sys.stdin)
except json.JSONDecodeError:
    print(json.dumps({"__error": "API trả về không phải JSON — npm run dev đang chạy?"}))
    sys.exit(0)
if t.get("error"):
    print(json.dumps({"__error": t["error"]}))
    sys.exit(0)
msgs = t.get("messages") or []
if len(msgs) < 2:
    print(json.dumps({"__error": "Chat thread quá ngắn"}))
    sys.exit(0)
dur = int(t.get("durationSec") or 25 * 60)
segs = t.get("voiceSegments") or []
gender = sys.argv[1] if len(sys.argv) > 1 else "male"
if gender not in ("male", "female"):
    gender = "male"
print(json.dumps({
    "voice": {
        "messages": msgs,
        "durationSec": dur,
        "lessonStartMs": int(time.time() * 1000),
        "tutorGender": gender,
    },
    "__meta": {"durationSec": dur, "messageCount": len(msgs), "voiceSegmentCount": len(segs), "tutorGender": gender},
}))
' "$TUTOR_GENDER")

if echo "$PAYLOAD" | python3 -c "import json,sys; d=json.load(sys.stdin); sys.exit(0 if '__error' in d else 1)" 2>/dev/null; then
  ERR=$(echo "$PAYLOAD" | python3 -c "import json,sys; print(json.load(sys.stdin).get('__error','unknown'))")
  echo "Lỗi: $ERR" >&2
  exit 1
fi

META=$(echo "$PAYLOAD" | python3 -c "import json,sys; print(json.dumps(json.load(sys.stdin)['__meta']))")
VOICE_BODY=$(echo "$PAYLOAD" | python3 -c "import json,sys; d=json.load(sys.stdin); print(json.dumps({'voice': d['voice']}))")

echo "    $META"
echo ""
echo "==> 2/2 Bật lesson voice (TTS, timeline 25 phút — không phải tiếng ù)..."
echo "    Dolphin/Preply mic → BlackHole 2ch. Nghe trên loa Mac."
echo "    (TTS ~20–90s cho nhiều đoạn — đợi, không phải lỗi treo)"
RESP=$(curl -sS -m 600 -X POST "$ORIGIN/api/local-mac-audio-on" \
  -H "Content-Type: application/json" \
  -d "$VOICE_BODY")

echo "$RESP" | python3 -m json.tool 2>/dev/null || echo "$RESP"

MODE=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin).get('mode','?'))" 2>/dev/null || echo "?")
if [[ "$MODE" == "pink_noise" ]]; then
  VERR=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin).get('voiceError',''))" 2>/dev/null || true)
  echo "" >&2
  echo "CẢNH BÁO: đang pink noise (ù), không phải giọng nói." >&2
  if [[ -n "$VERR" ]]; then
    echo "Voice lỗi: $VERR" >&2
  fi
  echo "Kiểm tra OPENAI_API_KEY trong .env.local và restart npm run dev." >&2
  exit 1
fi

if [[ "$MODE" != "voice" ]]; then
  echo "" >&2
  echo "Không bật được voice (mode=$MODE). Xem JSON phía trên." >&2
  exit 1
fi

SEG=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin).get('segmentCount','?'))" 2>/dev/null || echo "?")
echo ""
echo "OK — mode=voice, ~$SEG đoạn TTS, trải trên 25 phút (đoạn đầu sau ~30–60s render)."
echo "Dừng: curl -X DELETE $ORIGIN/api/local-mac-audio-on"
