# One-time Windows setup for lesson voice → VB-Cable virtual mic.
# Usage: npm run lesson-audio:setup  (or run this script directly)

$ErrorActionPreference = "Stop"

Write-Host "==> Checking ffmpeg..."
$ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpeg) {
  Write-Host "    ffmpeg not in PATH."
  Write-Host "    Install: winget install Gyan.FFmpeg  OR  choco install ffmpeg"
} else {
  Write-Host "    ffmpeg: $($ffmpeg.Source)"
}

Write-Host ""
Write-Host "==> Checking VB-Audio Virtual Cable (WASAPI)..."
$list = & ffmpeg -hide_banner -list_devices true -f wasapi -i dummy 2>&1 | Out-String
$cableIn = $list -match "CABLE Input"
$cableOut = $list -match "CABLE Output"

if ($cableIn -and $cableOut) {
  Write-Host "    OK: CABLE Input + CABLE Output detected."
} else {
  Write-Host "    VB-Cable not found."
  Write-Host ""
  Write-Host "    1. Download: https://vb-audio.com/Cable/"
  Write-Host "    2. Run VBCABLE_Setup_x64.exe as Administrator"
  Write-Host "    3. Reboot Windows"
  Write-Host "    4. Re-run: npm run lesson-audio:setup"
  Write-Host ""
  Start-Process "https://vb-audio.com/Cable/"
}

Write-Host ""
Write-Host "=== Dolphin / Preply (one-time) ==="
Write-Host "    Microphone → CABLE Output (VB-Audio Virtual Cable)"
Write-Host ""
Write-Host "=== .env (optional) ==="
Write-Host "    LESSON_VIRTUAL_AUDIO=1"
Write-Host ""
Write-Host "=== One-click start (after npm run dev) ==="
Write-Host "    App → Dolphin lesson → Start (same as Mac)"
Write-Host "    Or: npm run blackhole:lesson-voice-trial"
