/** Shared mic + MediaRecorder helpers for speaking practice and exam runner. */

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
    const gUM = (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c);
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
      return await attempt();
    }
  });
}

export function releaseMicrophoneStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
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
      return { recorder, blobMime: mime.split(";")[0]!, fileExt: ext };
    } catch {
      /* try next */
    }
  }
  const recorder = new MediaRecorder(stream);
  const mt = recorder.mimeType || "audio/webm";
  const fileExt = mt.includes("mp4") ? "m4a" : mt.includes("ogg") ? "ogg" : "webm";
  return { recorder, blobMime: mt, fileExt };
}

export type UploadSpeakingClipResult = {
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
  /** When false, only upload + transcribe (practice modal multi-take). Default true. */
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
  if (input.priorTranscript?.trim()) {
    formData.append("transcript", input.priorTranscript.trim());
  }

  const res = await fetch("/api/ielts-speaking/audio", {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (!res.ok || !data?.text) {
    throw new Error(data?.error || "upload_failed");
  }

  const accumulated =
    typeof data.transcript === "string" && data.transcript
      ? data.transcript
      : input.priorTranscript?.trim()
        ? `${input.priorTranscript.trim()} ${data.text}`
        : (data.text as string);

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
        recorder.onerror = () => reject(new Error("recorder_error"));
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: blobMime });
          if (blob.size < 500) {
            reject(new Error("recording_too_short"));
            return;
          }
          resolve({ blob, blobMime, fileExt });
        };
        if (recorder.state === "inactive") {
          reject(new Error("recorder_inactive"));
          return;
        }
        try {
          recorder.stop();
        } catch (e) {
          reject(e);
        }
      },
    );

  return { recorder, stop };
}
