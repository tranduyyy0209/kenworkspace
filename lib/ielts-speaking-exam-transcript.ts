import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";

export type SpeakingExamTranscriptLog = {
  fullText: string;
  bySegmentKey: Map<string, string>;
  activeSegmentKey: string | null;
};

export function createSpeakingExamTranscriptLog(): SpeakingExamTranscriptLog {
  return {
    fullText: "",
    bySegmentKey: new Map(),
    activeSegmentKey: null,
  };
}

function questionPreview(text: string, max = 120): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  return `${one.slice(0, max - 1)}…`;
}

/** Begin a recording segment — adds a labeled block to the unified log. */
export function beginSpeakingExamSegment(
  log: SpeakingExamTranscriptLog,
  seg: ExamSegment,
): void {
  log.activeSegmentKey = seg.segmentKey;
  if (!log.bySegmentKey.has(seg.segmentKey)) {
    log.bySegmentKey.set(seg.segmentKey, "");
  }
  const header = `\n\n── ${seg.progressLabel} ──\n${questionPreview(seg.question.text)}\n`;
  if (!log.fullText.includes(header.trim())) {
    log.fullText = `${log.fullText}${header}`.trimStart();
  }
}

export function endSpeakingExamSegment(log: SpeakingExamTranscriptLog): void {
  log.activeSegmentKey = null;
}

export function appendSpeakingExamSpeech(
  log: SpeakingExamTranscriptLog,
  chunk: string,
): boolean {
  const spoken = chunk.trim();
  if (!spoken || !log.activeSegmentKey) return false;
  const key = log.activeSegmentKey;
  const prev = log.bySegmentKey.get(key) ?? "";
  const next = prev ? `${prev} ${spoken}` : spoken;
  log.bySegmentKey.set(key, next);
  log.fullText = log.fullText.trimEnd()
    ? `${log.fullText.trimEnd()} ${spoken}`
    : spoken;
  return true;
}

export function segmentTranscriptText(
  log: SpeakingExamTranscriptLog,
  segmentKey: string,
): string {
  return log.bySegmentKey.get(segmentKey)?.trim() ?? "";
}
