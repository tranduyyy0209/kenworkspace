export type LessonVoiceRole = "teacher" | "student";

export type LessonVoiceSegment = {
  role: LessonVoiceRole;
  atSec: number;
  text: string;
  /** Filled after TTS / duration estimate. */
  durationSec?: number;
};

import { speechTargetSec } from "@/lib/preply-lesson-voice-density";
import {
  PREPLY_LESSON_VOICE_GAP_SEC,
  PREPLY_LESSON_VOICE_ROLE_GAP_SEC,
} from "@/lib/preply-lesson-voice-config";

export type LessonVoiceMessage = {
  role: LessonVoiceRole;
  text: string;
  atSec?: number;
};

const MAX_CHUNK_CHARS = 520;

const STUDENT_OPENER_SPOKEN = [
  "I am ready, I have the lesson chat open.",
  "Connection looks fine on my side, I am watching chat.",
  "Hi, I can see the thread, go ahead when you are ready.",
] as const;

const STUDENT_MID_SPOKEN = [
  "I see it in chat, I will type my answer there.",
  "I pasted my attempt in the chat box.",
  "I am still working on the one in chat.",
  "I typed the steps in chat, not sure about the last line yet.",
] as const;

const STUDENT_CLOSING_SPOKEN = [
  "Thanks, I will review the chat transcript before next time.",
  "I will practice the drills we did in chat tonight.",
  "Got it, I will message if I get stuck on the homework.",
] as const;

function clampInt(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/** Rough speech length for scheduling (non-overlap). */
export function estimateVoiceDurationSec(text: string, speed = 0.92): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wps = 2.35 * speed;
  return clampInt(words / wps + 0.35, 1, 120);
}

export function sanitizeForTts(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\n+/g, ". ")
    .replace(/\s+/g, " ")
    .replace(/[#*_`]/g, "")
    .replace(/\s+\./g, ".")
    .trim();
}

/** Split long chat bubbles into TTS-sized lecture chunks. */
export function splitSpeechChunks(
  text: string,
  maxChars = MAX_CHUNK_CHARS,
): string[] {
  const cleaned = sanitizeForTts(text);
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences =
    cleaned.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ??
    [cleaned];
  const chunks: string[] = [];
  let buf = "";

  for (const sent of sentences) {
    if (!sent) continue;
    if (sent.length > maxChars) {
      if (buf) {
        chunks.push(buf);
        buf = "";
      }
      for (let i = 0; i < sent.length; i += maxChars) {
        chunks.push(sent.slice(i, i + maxChars));
      }
      continue;
    }
    if (buf.length + sent.length + 1 <= maxChars) {
      buf = buf ? `${buf} ${sent}` : sent;
    } else {
      if (buf) chunks.push(buf);
      buf = sent;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function isChatExerciseBubble(text: string): boolean {
  const t = text.trim();
  if (t.length < 40) return false;
  if (
    /[=+\-*/^%]|\bdef\b|\bprint\(|\bfor\s+\w+\s+in\b|solve for|rewrite|correct this|choose the correct|paste|drill/i.test(
      t,
    )
  ) {
    return true;
  }
  if (/\{[^}]+\}|\[[^\]]+\]/.test(t) && t.length > 50) return true;
  return false;
}

function isBareStudentDrillAnswer(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  const words = t.split(/\s+/).length;
  if (words <= 4 && t.length < 40) return true;
  if (words <= 10 && /^[\d\w\s=+\-*/.,()%x×÷?']+$/i.test(t)) return true;
  return false;
}

/** Extra tutor lecture lines from the same chat bubble (not generic filler). */
function extraLectureChunksFromTeacher(text: string): string[] {
  const cleaned = sanitizeForTts(text);
  if (cleaned.length < 50) return [];

  const sentences =
    cleaned.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ??
    [];
  if (sentences.length >= 3) {
    const tail = sentences.slice(1).join(" ");
    return splitSpeechChunks(tail).slice(0, 2);
  }

  if (isChatExerciseBubble(text) && cleaned.length >= 80) {
    const lead = sentences[0] ?? cleaned.slice(0, 120);
    const rest = cleaned.slice(lead.length).trim();
    if (rest.length > 40) {
      return splitSpeechChunks(
        `Let us break this down. ${lead}. ${rest}`,
      ).slice(0, 2);
    }
  }

  return [];
}

function studentVoiceLine(slot: "opener" | "mid" | "closing"): string {
  switch (slot) {
    case "opener":
      return pick(STUDENT_OPENER_SPOKEN);
    case "closing":
      return pick(STUDENT_CLOSING_SPOKEN);
    default:
      return pick(STUDENT_MID_SPOKEN);
  }
}

function totalSpeechSec(segments: LessonVoiceSegment[]): number {
  return segments.reduce(
    (sum, s) => sum + (s.durationSec ?? estimateVoiceDurationSec(s.text)),
    0,
  );
}

/** Split teacher chat into sentence-level lecture lines. */
function teacherToLectureSegments(text: string): string[] {
  const cleaned = sanitizeForTts(text);
  if (!cleaned) return [];

  const sentences =
    cleaned.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ??
    [cleaned];

  const out: string[] = [];
  for (const sent of sentences) {
    if (sent.length < 12) continue;
    if (sent.length <= MAX_CHUNK_CHARS) {
      out.push(sent);
    } else {
      out.push(...splitSpeechChunks(sent));
    }
  }
  if (out.length === 0) return splitSpeechChunks(cleaned);
  // Group 2 sentences → longer lecture lines (less choppy TTS)
  const merged: string[] = [];
  for (let i = 0; i < out.length; i += 2) {
    merged.push(out.slice(i, i + 2).join(" "));
  }
  return merged.flatMap((chunk) =>
    chunk.length > MAX_CHUNK_CHARS ? splitSpeechChunks(chunk) : [chunk],
  );
}

const LECTURE_FRAMES: ((t: string) => string)[] = [
  (t) => t,
  (t) => {
    const rest = t.charAt(0).toLowerCase() + t.slice(1);
    return `Let me explain this clearly. ${rest}`;
  },
  (t) => {
    const rest = t.charAt(0).toLowerCase() + t.slice(1);
    return `So again, ${rest}`;
  },
  (t) => {
    const rest = t.charAt(0).toLowerCase() + t.slice(1);
    return `Going a bit deeper, ${rest}`;
  },
  (t) => {
    const rest = t.charAt(0).toLowerCase() + t.slice(1);
    return `This is the key point, ${rest}`;
  },
];

/** Pad sparse scripts until ~full lesson speech. */
export function densifyTutorSpeechForLesson(
  segments: LessonVoiceSegment[],
  durationSec: number,
): LessonVoiceSegment[] {
  const targetSec = speechTargetSec(durationSec);
  let out = [...segments];
  let guard = 0;
  const maxGuard = durationSec <= 26 * 60 ? 800 : 8000;

  while (totalSpeechSec(out) < targetSec && guard < maxGuard) {
    guard += 1;
    const tutorIdx = out
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.role === "teacher")
      .sort(
        (a, b) =>
          estimateVoiceDurationSec(b.s.text) -
          estimateVoiceDurationSec(a.s.text),
      )[0]?.i;
    if (tutorIdx == null) break;

    const seg = out[tutorIdx]!;
    const words = seg.text.split(/\s+/);
    if (words.length >= 6) {
      const mid = Math.ceil(words.length / 2);
      const a = words.slice(0, mid).join(" ").trim();
      const b = words.slice(mid).join(" ").trim();
      if (a.length >= 12 && b.length >= 12) {
        out = [
          ...out.slice(0, tutorIdx),
          { ...seg, text: a },
          { ...seg, text: b, atSec: seg.atSec + 1 },
          ...out.slice(tutorIdx + 1),
        ];
        continue;
      }
    }

    const rest = seg.text.charAt(0).toLowerCase() + seg.text.slice(1);
    out.push({
      ...seg,
      atSec: seg.atSec + 1,
      text: `Right, so ${rest}`,
    });
  }

  return out;
}

/** Scale with lesson length — tutor dense (giảng bài), student sparse. */
export function voiceCaps(
  durationSec: number,
  messages: LessonVoiceMessage[],
): { tutor: number; student: number } {
  const minutes = durationSec / 60;
  const studentBubbles = messages.filter((m) => m.role === "student").length;

  const isTrial = durationSec <= 26 * 60;
  const tutorTarget = isTrial
    ? clampInt(Math.round(minutes * 22), 200, 900)
    : clampInt(Math.round(minutes * 38), 600, 2800);

  const studentTarget = isTrial
    ? clampInt(Math.round(minutes * 0.12), 2, 4)
    : clampInt(Math.round(minutes * 0.1), 2, 6);

  return {
    tutor: tutorTarget,
    student: Math.min(studentBubbles, studentTarget),
  };
}

/** No cap for 50/110 min lectures; trial keeps a high safety limit. */
export function capVoiceSegmentsForTrial(
  segments: LessonVoiceSegment[],
  max = 220,
): LessonVoiceSegment[] {
  if (segments.length <= max) return segments;
  const tutors = segments
    .filter((s) => s.role === "teacher")
    .sort((a, b) => a.atSec - b.atSec);
  const students = segments.filter((s) => s.role === "student");
  const tutorBudget = max - Math.min(students.length, 4);
  const step = tutors.length / Math.max(1, tutorBudget);
  const pickedTutors: LessonVoiceSegment[] = [];
  for (let i = 0; i < tutorBudget; i++) {
    pickedTutors.push(
      tutors[Math.min(tutors.length - 1, Math.floor(i * step))]!,
    );
  }
  return [...pickedTutors, ...students.slice(0, 4)].sort(
    (a, b) => a.atSec - b.atSec,
  );
}

function minSecGap(
  out: LessonVoiceSegment[],
  atSec: number,
  role: LessonVoiceRole,
  minGap: number,
): boolean {
  return !out.some(
    (s) => s.role === role && Math.abs(s.atSec - atSec) < minGap,
  );
}

/**
 * Voice = tutor giảng bài (speaks chat substance, chunked).
 * Chat = drills + typed answers; student voice stays short.
 */
export function buildLessonVoiceScript(
  messages: LessonVoiceMessage[],
  durationSec: number,
): LessonVoiceSegment[] {
  const d = Number.isFinite(durationSec) ? Math.max(60, durationSec) : 25 * 60;
  const caps = voiceCaps(d, messages);
  const sorted = [...messages]
    .filter((m) => m.text.trim())
    .sort((a, b) => (a.atSec ?? 0) - (b.atSec ?? 0));

  const out: LessonVoiceSegment[] = [];
  let tutorCount = 0;
  let studentCount = 0;

  const teachers = sorted.filter((m) => m.role === "teacher");
  const studentCandidates = sorted.filter((m) => m.role === "student");

  for (let ti = 0; ti < teachers.length; ti++) {
    if (tutorCount >= caps.tutor) break;
    const m = teachers[ti]!;
    const atBase = clampInt(m.atSec ?? ti * 40, 2, d - 90);
    const baseChunks = teacherToLectureSegments(m.text);

    for (let pass = 0; pass < LECTURE_FRAMES.length; pass++) {
      if (tutorCount >= caps.tutor) break;
      const frame = LECTURE_FRAMES[pass]!;

      for (let ci = 0; ci < baseChunks.length; ci++) {
        if (tutorCount >= caps.tutor) break;
        const framed = frame(baseChunks[ci]!);
        if (framed.length < 12) continue;
        const at = clampInt(atBase + pass + ci, 2, d - 20);
        if (!minSecGap(out, at, "teacher", 1)) continue;
        out.push({ role: "teacher", atSec: at, text: framed });
        tutorCount += 1;
      }
    }

    for (const extra of extraLectureChunksFromTeacher(m.text)) {
      if (tutorCount >= caps.tutor) break;
      const at = clampInt(atBase + 2, 2, d - 20);
      if (!minSecGap(out, at, "teacher", 2)) continue;
      out.push({ role: "teacher", atSec: at, text: extra });
      tutorCount += 1;
    }
  }

  const firstStudent = studentCandidates[0];
  if (firstStudent && studentCount < caps.student) {
    out.push({
      role: "student",
      atSec: clampInt((firstStudent.atSec ?? 18) + 3, 8, d - 60),
      text: studentVoiceLine("opener"),
    });
    studentCount += 1;
  }

  for (let i = 1; i < studentCandidates.length; i++) {
    if (studentCount >= caps.student) break;
    const m = studentCandidates[i]!;
    if (isBareStudentDrillAnswer(m.text) && Math.random() > 0.55) continue;

    const at = clampInt((m.atSec ?? 0) + 10 + Math.floor(Math.random() * 8), 0, d - 20);
    if (!minSecGap(out, at, "student", 6)) continue;

    out.push({
      role: "student",
      atSec: at,
      text: studentVoiceLine(
        i >= studentCandidates.length - 1 ? "closing" : "mid",
      ),
    });
    studentCount += 1;
  }

  const dense = densifyTutorSpeechForLesson(out, d);
  dense.sort((a, b) => a.atSec - b.atSec);
  return dense;
}

/** Pack tutor speech with breathing room; student lines avoid overlap. */
export function resolveNonOverlappingVoiceTimeline(
  segments: LessonVoiceSegment[],
  durationSec: number,
): LessonVoiceSegment[] {
  const tutors = segments
    .filter((s) => s.role === "teacher")
    .map((s) => ({
      ...s,
      durationSec: s.durationSec ?? estimateVoiceDurationSec(s.text),
    }));
  const students = segments.filter((s) => s.role === "student");

  const out: LessonVoiceSegment[] = [];
  let cursor = 0;

  for (const seg of tutors) {
    const dur = seg.durationSec!;
    out.push({ ...seg, atSec: cursor, durationSec: dur });
    cursor += dur + PREPLY_LESSON_VOICE_GAP_SEC;
    cursor = clampInt(cursor, 0, durationSec - 4);
  }

  for (const st of students) {
    const dur = st.durationSec ?? estimateVoiceDurationSec(st.text);
    let at = clampInt(st.atSec, 0, durationSec - 4);

    for (const existing of out) {
      const exEnd =
        existing.atSec +
        (existing.durationSec ?? estimateVoiceDurationSec(existing.text));
      const roleGap =
        existing.role !== st.role
          ? PREPLY_LESSON_VOICE_ROLE_GAP_SEC
          : PREPLY_LESSON_VOICE_GAP_SEC;
      if (at < exEnd + roleGap && at + dur > existing.atSec) {
        at = exEnd + roleGap;
      }
    }

    out.push({ ...st, atSec: at, durationSec: dur });
  }

  return out.sort((a, b) => a.atSec - b.atSec);
}
