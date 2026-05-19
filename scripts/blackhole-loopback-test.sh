#!/usr/bin/env bash
# Kiểm tra BlackHole output → input có tín hiệu không.
set -euo pipefail

DEVICE="${BLACKHOLE_DEVICE:-BlackHole 2ch}"
echo "==> Phát pink noise 3s vào OUTPUT: $DEVICE"

pkill -f "anoisesrc.*${DEVICE}" 2>/dev/null || true
sleep 0.3

ffmpeg -hide_banner -loglevel error -f lavfi \
  -i "anoisesrc=color=pink:amplitude=0.5:sample_rate=48000" -ac 2 -t 3 \
  -f audiotoolbox "$DEVICE" &
PID=$!
sleep 1

echo "==> Đo INPUT (avfoundation)..."
OUT=$(ffmpeg -hide_banner -f avfoundation -i ":$DEVICE" -t 2 -af volumedetect -f null - 2>&1) || true
wait "$PID" 2>/dev/null || true

echo "$OUT" | grep -E "mean_volume|max_volume" || echo "(không đọc được volume)"

MEAN=$(echo "$OUT" | sed -n 's/.*mean_volume: \([-0-9.]*\) dB.*/\1/p' | head -1)
if [[ -z "$MEAN" ]]; then
  echo "FAIL: không đo được input."
  exit 1
fi

# -91 dB ≈ im lặng; -40 dB trở lên = có tín hiệu
if awk -v m="$MEAN" 'BEGIN { exit !(m > -50) }'; then
  echo "OK: loopback hoạt động (mean ${MEAN} dB)."
  exit 0
fi

echo "FAIL: loopback KHÔNG hoạt động (mean ${MEAN} dB)."
echo "    → System Settings → Sound → Input → $DEVICE: thanh có nhảy không?"
echo "    → Thử: brew reinstall --cask blackhole-2ch && sudo killall coreaudiod"
echo "    → Hoặc reboot Mac; hoặc dùng mic thật (Ken/External)."
exit 1
