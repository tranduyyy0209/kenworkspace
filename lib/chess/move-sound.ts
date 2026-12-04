/**
 * Chess move sounds synthesised with the Web Audio API (no audio files): a short wooden "tock" for a
 * move, a sharper double knock for a capture, two knocks for castling, a bright ping for check and a
 * small chime for promotion / checkmate. Muted state is kept in localStorage.
 */

export type ChessMoveSoundKind = "move" | "capture" | "castle" | "check" | "promote" | "mate";

const MUTE_KEY = "chess-move-sound-muted";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx || ctx.state === "closed") {
    ctx = new Ctor();
    noise = null;
  }
  return ctx;
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  const len = Math.floor(c.sampleRate * 0.12);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noise = buf;
  return buf;
}

/** One wooden knock: a filtered noise click + a short low body thump. */
function knock(c: AudioContext, at: number, { pitch = 1, gain = 0.5 }: { pitch?: number; gain?: number } = {}) {
  const out = c.createGain();
  out.gain.value = gain;
  out.connect(c.destination);

  // Click (piece hitting the board).
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1700 * pitch;
  bp.Q.value = 2.2;
  const clickEnv = c.createGain();
  clickEnv.gain.setValueAtTime(0.0001, at);
  clickEnv.gain.exponentialRampToValueAtTime(1, at + 0.002);
  clickEnv.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  src.connect(bp).connect(clickEnv).connect(out);
  src.start(at);
  src.stop(at + 0.06);

  // Body (wood resonance).
  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(230 * pitch, at);
  osc.frequency.exponentialRampToValueAtTime(120 * pitch, at + 0.08);
  const bodyEnv = c.createGain();
  bodyEnv.gain.setValueAtTime(0.0001, at);
  bodyEnv.gain.exponentialRampToValueAtTime(0.7, at + 0.004);
  bodyEnv.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  osc.connect(bodyEnv).connect(out);
  osc.start(at);
  osc.stop(at + 0.1);
}

function tone(c: AudioContext, at: number, freq: number, dur: number, gain = 0.12, type: OscillatorType = "sine") {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(env).connect(c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export function isChessSoundMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setChessSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Sound for a move given in SAN (e.g. "Nxe5+", "O-O", "e8=Q#"). */
export function chessSoundKindForSan(san: string): ChessMoveSoundKind {
  if (san.includes("#")) return "mate";
  if (san.includes("+")) return "check";
  if (san.includes("=")) return "promote";
  if (san.startsWith("O-O")) return "castle";
  if (san.includes("x")) return "capture";
  return "move";
}

export async function playChessMoveSound(kind: ChessMoveSoundKind): Promise<void> {
  if (isChessSoundMuted()) return;
  const c = context();
  if (!c) return;
  if (c.state === "suspended") {
    try {
      await c.resume();
    } catch {
      return;
    }
  }
  const t = c.currentTime + 0.005;
  switch (kind) {
    case "move":
      knock(c, t);
      break;
    case "capture":
      knock(c, t, { pitch: 1.25, gain: 0.65 });
      knock(c, t + 0.035, { pitch: 0.85, gain: 0.45 });
      break;
    case "castle":
      knock(c, t);
      knock(c, t + 0.11, { pitch: 0.92 });
      break;
    case "check":
      knock(c, t, { gain: 0.45 });
      tone(c, t + 0.01, 1320, 0.22, 0.07, "triangle");
      break;
    case "promote":
      knock(c, t);
      tone(c, t + 0.03, 880, 0.12, 0.06);
      tone(c, t + 0.12, 1175, 0.2, 0.06);
      break;
    case "mate":
      knock(c, t, { gain: 0.55 });
      tone(c, t + 0.05, 660, 0.3, 0.07, "triangle");
      tone(c, t + 0.18, 880, 0.45, 0.07, "triangle");
      break;
  }
}
