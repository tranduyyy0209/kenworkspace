/** Shared mic + MediaRecorder helpers for speaking practice and exam runner. */

import { getIeltsGuestOrAuthHeaders } from "@/lib/ielts-guest-fetch";
/** No boost: the browser already levels the voice, and 2× cut off the loud parts of real recordings. */
export const DEFAULT_MIC_GAIN = 1;

let micUserMediaGate: Promise<void> = Promise.resolve();

async function withSingleMicAcquisition<T>(fn: () => Promise<T>): Promise<T> {
  await micUserMediaGate;
  let release!: () => void;
  micUserMediaGate = new Promise<void>((r) => {
    release = r;
  });
  try {
    return await fn();
  } finally {
    release();
  }
}

const BLUETOOTH_MIC_LABEL =
  /airpods|bluetooth|beats|buds|headset|hands-?free|\bbt\b/i;
const BUILT_IN_MIC_LABEL = /built-?in|macbook|internal|microphone array|imac/i;

/** True when the OS default input looks like a Bluetooth headset (e.g. AirPods). */
let defaultMicIsBluetooth = false;

/**
 * True when we recorded from a non-Bluetooth mic because the default is
 * Bluetooth. Callers should then avoid APIs that grab the default mic
 * (SpeechRecognition), or AirPods drop into low-quality call mode.
 */
export function shouldAvoidDefaultMicConsumers(stream: MediaStream | null): boolean {
  if (!defaultMicIsBluetooth || !stream) return false;
  const label = stream.getAudioTracks()[0]?.label ?? "";
  return !BLUETOOTH_MIC_LABEL.test(label);
}

/**
 * Opening a Bluetooth headset mic (AirPods) forces it into hands-free mode:
 * playback becomes muffled mono and the mic often records near-silence.
 * Prefer the built-in mic when the default input is Bluetooth so AirPods stay
 * in high-quality playback mode.
 */
async function preferredNonBluetoothMicId(): Promise<string | null> {
  try {
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput",
    );
    if (!inputs.some((d) => d.label)) return null; // no permission yet
    const def =
      inputs.find((d) => d.deviceId === "default") ?? inputs[0] ?? null;
    defaultMicIsBluetooth = Boolean(def && BLUETOOTH_MIC_LABEL.test(def.label));
    if (!defaultMicIsBluetooth) return null;
    const builtIn =
      inputs.find(
        (d) =>
          d.deviceId !== "default" &&
          d.deviceId !== "communications" &&
          BUILT_IN_MIC_LABEL.test(d.label) &&
          !BLUETOOTH_MIC_LABEL.test(d.label),
      ) ?? null;
    return builtIn?.deviceId ?? null;
  } catch {
    return null;
  }
}

/**
 * Default input is Bluetooth and a built-in mic exists → keep Chrome
 * SpeechRecognition (which always uses the default mic) off, so AirPods
 * stay in high-quality playback mode. Server-side transcription is used instead.
 */
export async function shouldAvoidBrowserSpeechRecognition(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) return false;
  return (await preferredNonBluetoothMicId()) !== null;
}

async function openMicDevice(deviceId: string): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch {
    return null;
  }
}

/** Raw microphone from getUserMedia (no software gain). */
async function acquireMicrophoneStream(): Promise<MediaStream> {
  return withSingleMicAcquisition(async () => {
    // Permission already granted → labels are visible; skip Bluetooth up front.
    const preferredId = await preferredNonBluetoothMicId();
    if (preferredId) {
      const stream = await openMicDevice(preferredId);
      if (stream) return stream;
    }
    const stream = await acquireDefaultMicrophoneStream();
    // First-ever grant: labels only appear now. Swap off Bluetooth if possible.
    if (!preferredId && BLUETOOTH_MIC_LABEL.test(stream.getAudioTracks()[0]?.label ?? "")) {
      const retryId = await preferredNonBluetoothMicId();
      if (retryId) {
        const better = await openMicDevice(retryId);
        if (better) {
          releaseMicrophoneStream(stream);
          return better;
        }
      }
    }
    return stream;
  });
}

async function acquireDefaultMicrophoneStream(): Promise<MediaStream> {
  const gUM = (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
  const tries: MediaStreamConstraints[] = [
    {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    },
    { audio: true },
    { audio: {} },
  ];
  let last: unknown = new Error("getUserMedia");
  const attempt = async () => {
    for (const constraints of tries) {
      try {
        return await gUM(constraints);
      } catch (e) {
        last = e;
      }
    }
    throw last;
  };
  try {
    return await attempt();
  } catch {
    await new Promise((r) => setTimeout(r, 350));
    try {
      return await attempt();
    } catch {
      /* try per-device below */
    }
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  for (const d of devices) {
    if (d.kind !== "audioinput" || !d.deviceId) continue;
    try {
      return await gUM({
        audio: { deviceId: { ideal: d.deviceId } },
      });
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

function releaseMicrophoneStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Mute/unmute mic capture (e.g. while examiner TTS plays on speakers). */
function setMicrophoneTracksEnabled(
  stream: MediaStream,
  enabled: boolean,
): void {
  for (const track of stream.getAudioTracks()) {
    track.enabled = enabled;
  }
}

export function setBoostedMicEnabled(
  session: BoostedMicSession,
  enabled: boolean,
): void {
  setMicrophoneTracksEnabled(session.rawStream, enabled);
  setMicrophoneTracksEnabled(session.stream, enabled);
}

export type BoostedMicSession = {
  /** Stream for MediaRecorder (software gain applied). */
  stream: MediaStream;
  rawStream: MediaStream;
  setGain: (gain: number) => void;
  dispose: () => void;
};

async function wrapMicrophoneWithGain(
  rawStream: MediaStream,
  gain: number,
): Promise<BoostedMicSession> {
  const ctx = new AudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  const source = ctx.createMediaStreamSource(rawStream);
  const gainNode = ctx.createGain();
  gainNode.gain.value = Math.min(3, Math.max(1, gain));
  const dest = ctx.createMediaStreamDestination();
  source.connect(gainNode);
  gainNode.connect(dest);

  return {
    stream: dest.stream,
    rawStream,
    setGain(g: number) {
      gainNode.gain.value = Math.min(3, Math.max(1, g));
    },
    dispose() {
      try {
        source.disconnect();
        gainNode.disconnect();
      } catch {
        /* ignore */
      }
      void ctx.close();
      releaseMicrophoneStream(rawStream);
    },
  };
}

/** Mic through a Web Audio gain. */
export async function acquireBoostedMicrophoneStream(
  gain = DEFAULT_MIC_GAIN,
): Promise<BoostedMicSession> {
  const raw = await acquireMicrophoneStream();
  return wrapMicrophoneWithGain(raw, gain);
}

/**
 * Resolves once the microphone really sends sound. A Bluetooth headset takes a second or two to
 * switch to its mic and sends pure silence meanwhile: words said then are lost.
 */
export async function waitForMicSound(stream: MediaStream, maxMs = 3000): Promise<void> {
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  const until = Date.now() + maxMs;
  try {
    for (let live = 0; live < 3 && Date.now() < until; ) {
      await new Promise((r) => setTimeout(r, 50));
      analyser.getFloatTimeDomainData(buf);
      live = buf.some((x) => x !== 0) ? live + 1 : 0;
    }
  } finally {
    source.disconnect();
    void ctx.close();
  }
}

const SPEECH_AUDIO_BITS_PER_SECOND = 32_000;

export function createAudioMediaRecorder(stream: MediaStream): {
  recorder: MediaRecorder;
  blobMime: string;
  fileExt: string;
} {
  const candidates: { mime: string; ext: string }[] = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/mp4", ext: "m4a" },
    { mime: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  for (const { mime, ext } of candidates) {
    if (!MediaRecorder.isTypeSupported(mime)) continue;
    try {
      // 32 kbps is plenty for speech, keeps uploads small/fast, and matches
      // the server's size-based duration estimate (~4 KB per second).
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        audioBitsPerSecond: SPEECH_AUDIO_BITS_PER_SECOND,
      });
      return { recorder, blobMime: mime.split(";")[0]!, fileExt: ext };
    } catch {
      /* try next */
    }
  }
  const recorder = new MediaRecorder(stream, {
    audioBitsPerSecond: SPEECH_AUDIO_BITS_PER_SECOND,
  });
  const mt = recorder.mimeType || "audio/webm";
  const fileExt = mt.includes("mp4") ? "m4a" : mt.includes("ogg") ? "ogg" : "webm";
  return { recorder, blobMime: mt, fileExt };
}

type UploadSpeakingClipResult = {
  text: string;
  transcript: string;
  audioPath?: string;
  shareId?: string;
  durationSec?: number;
};

export async function uploadSpeakingClip(input: {
  blob: Blob;
  blobMime: string;
  fileExt: string;
  questionId: string;
  questionText: string;
  part: "1" | "2" | "3";
  topicName?: string;
  priorTranscript?: string;
  /** When true, do not append to stored draft (exam / fresh take). */
  replacePrevious?: boolean;
  /** When false, only transcribe (no Supabase). Default: persist to storage + DB. */
  persist?: boolean;
}): Promise<UploadSpeakingClipResult> {
  const formData = new FormData();
  const audioFile = new File([input.blob], `answer.${input.fileExt}`, {
    type: input.blobMime,
  });
  formData.append("audio", audioFile);
  formData.append("questionId", input.questionId);
  formData.append("questionText", input.questionText);
  formData.append("part", input.part);
  if (input.persist === false) {
    formData.append("persist", "false");
  }
  if (input.topicName) formData.append("topicName", input.topicName);
  if (input.replacePrevious) {
    formData.append("replacePrevious", "true");
  }
  const prior = input.priorTranscript?.trim();
  if (prior) {
    formData.append("transcript", prior);
    formData.append("skipTranscribe", "true");
    formData.append("clipText", prior);
  }

  const controller = new AbortController();
  const uploadTimeout = setTimeout(() => controller.abort(), 45_000);
  let res: Response;
  try {
    res = await fetch("/api/ielts-speaking/audio", {
      method: "POST",
      // Login token: cloud transcription (OpenAI) needs a signed-in user.
      headers: getIeltsGuestOrAuthHeaders(),
      body: formData,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(uploadTimeout);
  }
  const data = await res.json();
  // Not written down this time, but the recording is saved: it is heard again when scored.
  if (!res.ok && input.replacePrevious && typeof data?.audioPath === "string") {
    return { text: "", transcript: "", audioPath: data.audioPath, shareId: data.shareId };
  }
  if (!res.ok || !data?.text) {
    throw new Error(data?.error || "upload_failed");
  }

  const freshText = (data.text as string)?.trim() ?? "";
  const serverTranscript =
    typeof data.transcript === "string" ? data.transcript.trim() : "";
  const accumulated = input.replacePrevious
    ? serverTranscript || freshText
    : serverTranscript ||
      (input.priorTranscript?.trim()
        ? `${input.priorTranscript.trim()} ${freshText}`.trim()
        : freshText);

  return {
    text: data.text as string,
    transcript: accumulated,
    audioPath: data.audioPath as string | undefined,
    shareId: data.shareId as string | undefined,
    durationSec: data.durationSec as number | undefined,
  };
}

/** Start recording on an existing stream; call `stop()` when the segment timer ends. */
export function startSegmentRecording(stream: MediaStream): {
  recorder: MediaRecorder;
  stop: () => Promise<{ blob: Blob; blobMime: string; fileExt: string }>;
} {
  const chunks: Blob[] = [];
  const { recorder, blobMime, fileExt } = createAudioMediaRecorder(stream);

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  recorder.start(200);

  const stop = () =>
    new Promise<{ blob: Blob; blobMime: string; fileExt: string }>(
      (resolve, reject) => {
        let settled = false;
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          fn();
        };

        const timer = setTimeout(() => {
          finish(() => reject(new Error("recorder_stop_timeout")));
        }, 12_000);

        recorder.onerror = () => {
          finish(() => reject(new Error("recorder_error")));
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: blobMime });
          if (blob.size < 200) {
            finish(() => reject(new Error("recording_too_short")));
            return;
          }
          finish(() => resolve({ blob, blobMime, fileExt }));
        };

        if (recorder.state === "inactive") {
          finish(() => reject(new Error("recorder_inactive")));
          return;
        }
        try {
          if (typeof recorder.requestData === "function") {
            recorder.requestData();
          }
          recorder.stop();
        } catch (e) {
          finish(() => reject(e));
        }
      },
    );

  return { recorder, stop };
}
