#!/usr/bin/env bash
# Phát âm vào BlackHole 2ch (mic ảo). Cần: brew install blackhole-2ch ffmpeg
set -euo pipefail

DEVICE="${BLACKHOLE_DEVICE:-BlackHole 2ch}"
INPUT="${1:-}"

if [[ -n "$INPUT" ]]; then
  if [[ ! -f "$INPUT" ]]; then
    echo "Không thấy file: $INPUT" >&2
    exit 1
  fi
  exec ffmpeg -hide_banner -loglevel warning -re -stream_loop -1 -i "$INPUT" -f audiotoolbox "$DEVICE"
fi

echo "Không có file → phát pink noise (Ctrl+C dừng) → $DEVICE"
exec ffmpeg -hide_banner -loglevel warning -re \
  -f lavfi -i "anoisesrc=color=pink:amplitude=0.22:sample_rate=48000" \
  -f audiotoolbox "$DEVICE"
