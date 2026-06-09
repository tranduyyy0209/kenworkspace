/** Tutor gender pick in UI; student voice is random per lesson. */
export type TutorVoiceGender = "male" | "female";

export const PREPLY_LESSON_TTS_SPEED = 0.92;

export const PREPLY_LESSON_TTS_MODEL = "tts-1" as const;

const TUTOR_VOICE_BY_GENDER: Record<TutorVoiceGender, string> = {
  male: "onyx",
  female: "nova",
};

const STUDENT_MALE_VOICES = ["echo", "onyx", "fable"] as const;
const STUDENT_FEMALE_VOICES = ["shimmer", "nova", "alloy"] as const;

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
