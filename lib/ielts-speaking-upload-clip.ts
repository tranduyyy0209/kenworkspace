/** Upload a recorded speaking clip to Supabase (transcript already known). */

import { getIeltsGuestOrAuthHeaders } from "@/lib/ielts-guest-fetch";

export type UploadSpeakingClipCloudResult = {
  audioPath?: string;
  shareId?: string;
  persistFailed: boolean;
};

export async function uploadSpeakingClipToCloud(input: {
  blob: Blob;
  blobMime: string;
  fileExt: string;
  questionId: string;
  questionText: string;
  part: "1" | "2" | "3";
  topicName?: string;
  clipText: string;
  priorTranscript?: string;
}): Promise<UploadSpeakingClipCloudResult> {
  const clipText = input.clipText.trim();
  if (!clipText) return { persistFailed: true };

  const formData = new FormData();
  const audioFile = new File([input.blob], `answer.${input.fileExt}`, {
    type: input.blobMime,
  });
  formData.append("audio", audioFile);
  formData.append("questionId", input.questionId);
  formData.append("questionText", input.questionText);
  formData.append("part", input.part);
  formData.append("clipText", clipText);
  formData.append("skipTranscribe", "true");
  formData.append("persist", "true");
  if (input.topicName) formData.append("topicName", input.topicName);
  if (input.priorTranscript?.trim()) {
    formData.append("transcript", input.priorTranscript.trim());
  }

  try {
    const res = await fetch("/api/ielts-speaking/audio", {
      method: "POST",
      headers: getIeltsGuestOrAuthHeaders(),
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      return { persistFailed: true };
    }
    const persistFailed = Boolean(data.persistFailed) || !data.audioPath;
    return {
      audioPath:
        typeof data.audioPath === "string" ? data.audioPath : undefined,
      shareId: typeof data.shareId === "string" ? data.shareId : undefined,
      persistFailed,
    };
  } catch {
    return { persistFailed: true };
  }
}
