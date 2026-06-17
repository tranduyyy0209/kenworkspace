/** Tutor gender pick in UI; student voice is random per lesson. */
export type TutorVoiceGender = "male" | "female";

/** Scales macOS `say` rate (base ~175 wpm). */
export const PREPLY_LESSON_TTS_SPEED = 0.92;

/** Minimum silence between voice segments (seconds). */
export const PREPLY_LESSON_VOICE_GAP_SEC = 1.0;

/** Extra pause when tutor ↔ student speaker changes. */
export const PREPLY_LESSON_VOICE_ROLE_GAP_SEC = 1.5;

const TUTOR_VOICE_BY_GENDER: Record<TutorVoiceGender, string> = {
  male: "Alex",
  female: "Samantha",
};

const STUDENT_MALE_VOICES = ["Daniel", "Fred", "Tom"] as const;
const STUDENT_FEMALE_VOICES = ["Karen", "Victoria", "Moira"] as const;

export function parseTutorVoiceGender(raw: unknown): TutorVoiceGender {
  return raw === "female" ? "female" : "male";
}

export function resolveTutorVoice(gender: TutorVoiceGender): string {
  return TUTOR_VOICE_BY_GENDER[gender];
}

/** One student voice per lesson — random gender, distinct from tutor when possible. */
export function pickRandomStudentVoice(tutorGender: TutorVoiceGender): string {
  const tutorVoice = resolveTutorVoice(tutorGender);
  const useMale = Math.random() < 0.5;
  const pool = useMale ? STUDENT_MALE_VOICES : STUDENT_FEMALE_VOICES;
  const candidates = pool.filter((v) => v !== tutorVoice);
  const pick = candidates.length > 0 ? candidates : [...pool];
  return pick[Math.floor(Math.random() * pick.length)]!;
}
