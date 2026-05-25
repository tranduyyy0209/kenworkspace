/** Shared microphone capture for short voice clips (diary dictate, IELTS practice, etc.). */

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

export async function acquireMicrophoneStream(): Promise<MediaStream> {
  return withSingleMicAcquisition(async () => {
    const gUM = (c: MediaStreamConstraints) =>
      navigator.mediaDevices.getUserMedia(c);
    const tries: MediaStreamConstraints[] = [
      { audio: true },
      { audio: {} },
      {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      },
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
        /* fall through */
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
  });
}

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
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      return {
        recorder,
        blobMime: mime.split(";")[0]!,
        fileExt: ext,
      };
    } catch {
      /* try next */
    }
  }
  const recorder = new MediaRecorder(stream);
  const mt = recorder.mimeType || "audio/webm";
  const fileExt = mt.includes("mp4")
    ? "m4a"
    : mt.includes("ogg")
      ? "ogg"
      : "webm";
  return { recorder, blobMime: mt, fileExt };
}

export function micErrorMessage(
  err: unknown,
  t: {
    micNotFound: string;
    micPermissionDenied: string;
    couldNotStartMic: string;
  },
): string {
  const name =
    err instanceof DOMException
      ? err.name
      : err && typeof err === "object" && "name" in err
        ? String((err as { name: string }).name)
        : "";
  if (name === "NotFoundError") return t.micNotFound;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return t.micPermissionDenied;
  }
  return t.couldNotStartMic;
}
