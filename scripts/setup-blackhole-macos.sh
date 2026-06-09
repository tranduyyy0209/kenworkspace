#!/usr/bin/env bash
# Cài BlackHole + ffmpeg trên macOS (Ken Workspace). Cần sudo khi brew cài driver.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEVICE_NAME="BlackHole 2ch"

echo "==> Kiểm tra Homebrew..."
if ! command -v brew >/dev/null 2>&1; then
  echo "Chưa có Homebrew. Cài: https://brew.sh" >&2
  exit 1
fi

echo "==> Cài ffmpeg (nếu thiếu)..."
if ! command -v ffmpeg >/dev/null 2>&1; then
  brew install ffmpeg
else
  echo "    ffmpeg: $(command -v ffmpeg)"
fi

echo "==> Cài SwitchAudioSource (switchaudio-osx)..."
if ! command -v SwitchAudioSource >/dev/null 2>&1; then
  brew install switchaudio-osx
else
  echo "    SwitchAudioSource: $(command -v SwitchAudioSource)"
fi

echo "==> Cài BlackHole 2ch (cask — sẽ hỏi mật khẩu macOS)..."
if ! pkgutil --pkgs 2>/dev/null | grep -q "audio.existential.BlackHole2ch"; then
  brew install --cask blackhole-2ch
else
  echo "    Package audio.existential.BlackHole2ch đã có."
  if [[ ! -d "/Library/Audio/Plug-Ins/HAL/BlackHole2ch.driver" ]]; then
    echo "    Driver thiếu — chạy lại: brew reinstall --cask blackhole-2ch"
    brew reinstall --cask blackhole-2ch || true
  fi
fi

if [[ -d "/Library/Audio/Plug-Ins/HAL/BlackHole2ch.driver" ]]; then
  echo "    HAL driver: OK"
else
  echo "    HAL driver: CHƯA có — cần brew install --cask blackhole-2ch + mật khẩu admin"
fi

echo ""
echo "==> Thiết bị audio (system_profiler)..."
system_profiler SPAudioDataType 2>/dev/null | grep -i blackhole || echo "    (chưa thấy BlackHole — thường cần REBOOT hoặc approve System Extension)"

echo ""
echo "==> ffmpeg devices..."
ffmpeg -hide_banner -f avfoundation -list_devices true -i "" 2>&1 | grep -i black || echo "    (chưa thấy trong avfoundation)"

chmod +x "$ROOT/scripts/blackhole-feed.sh"
chmod +x "$ROOT/scripts/blackhole-voice-test.sh"

echo ""
echo "=== Xong phần script ==="
echo "1. Nếu chưa thấy BlackHole: System Settings → Privacy → Microphone (bật Terminal/iTerm/Anty)"
echo "2. REBOOT Mac mini (brew cảnh báo bắt buộc sau cài BlackHole)"
echo "3. Pink noise (mic ảo only — không phải giọng tutor):"
echo "   $ROOT/scripts/blackhole-feed.sh"
echo "4. Test giọng trial 25p (không ù): npm run dev → npm run blackhole:lesson-voice-trial"
echo "5. Trong app: Dolphin lesson → Start (tự bật voice), Stop (tự tắt)"
echo "6. Dolphin Anty (tutor + student) → mic → \"$DEVICE_NAME\""
