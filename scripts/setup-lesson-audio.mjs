#!/usr/bin/env node
/**
 * One-time virtual mic setup — macOS (BlackHole) or Windows (VB-Cable).
 *   npm run lesson-audio:setup
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: root, ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (process.platform === "darwin") {
  console.log("==> macOS: BlackHole + ffmpeg + SwitchAudioSource\n");
  run("bash", [path.join(root, "scripts/setup-blackhole-macos.sh")]);
  console.log("\nDone. Reboot Mac if BlackHole is new. Dolphin mic → BlackHole 2ch.");
  process.exit(0);
}

if (process.platform === "win32") {
  console.log("==> Windows: VB-Audio Virtual Cable + ffmpeg\n");
  run(
    "powershell",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(root, "scripts/setup-lesson-audio-windows.ps1"),
    ],
    { shell: true },
  );
  console.log(
    "\nDone. Dolphin mic → CABLE Output. Add LESSON_VIRTUAL_AUDIO=1 to .env if needed.",
  );
  process.exit(0);
}

console.error("Unsupported OS for lesson-audio:setup");
process.exit(1);
