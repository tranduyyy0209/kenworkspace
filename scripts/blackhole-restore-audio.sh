#!/usr/bin/env bash
# Khôi phục mic/loa Mac sau lesson voice (AirPods, Mac Speakers, …).
set -euo pipefail
ORIGIN="${KFC_DEV_ORIGIN:-http://127.0.0.1:3000}"

if curl -sS -m 3 -o /dev/null "$ORIGIN/api/local-mac-audio-on" 2>/dev/null; then
  echo "==> DELETE $ORIGIN/api/local-mac-audio-on"
  curl -sS -X DELETE "$ORIGIN/api/local-mac-audio-on" | python3 -m json.tool 2>/dev/null || true
else
  echo "Dev server không chạy — dùng SwitchAudioSource trực tiếp."
fi

if command -v SwitchAudioSource >/dev/null 2>&1; then
  AIRPODS=$(SwitchAudioSource -t input -a 2>/dev/null | grep -i airpods | head -1 || true)
  if [[ -n "$AIRPODS" ]]; then
    echo "==> Input → $AIRPODS"
    SwitchAudioSource -t input -s "$AIRPODS"
    SwitchAudioSource -s "$AIRPODS" 2>/dev/null || true
  else
    REAL=$(SwitchAudioSource -t input -a 2>/dev/null | grep -vi blackhole | head -1 || true)
    if [[ -n "$REAL" ]]; then
      echo "==> Input → $REAL"
      SwitchAudioSource -t input -s "$REAL"
    fi
  fi
  echo "    Hiện tại: output=$(SwitchAudioSource -c) input=$(SwitchAudioSource -t input -c)"
fi

rm -f /tmp/blackhole_audio_restore.json 2>/dev/null || true
echo "Xong. Nếu AirPods vẫn lỗi: System Settings → Sound → Input → Ken's AirPods, hoặc ngắt/kết nối lại AirPods."
