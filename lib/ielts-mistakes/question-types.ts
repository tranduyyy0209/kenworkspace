import type { IeltsMistakeSkill } from "@/lib/ielts-mistakes/types";

/** One question as the redo screen shows it (built on the server from bundled test data). */
export type RedoQuestion = {
  skill: IeltsMistakeSkill;
  setId: string;
  testId: string;
  questionNumber: number;
  part: number;
  testLabel: string;
  /** Block instructions, e.g. "Write NO MORE THAN TWO WORDS". */
  instruction: string;
  /** The statement / question / words around the blank. */
  questionText: string;
  /** "A. …\nB. …" when the question has lettered options. */
  options: string;
  /** Correct answer (variants as an array). */
  expected: string | string[];
  /** Passage / transcript sentence that proves the answer. */
  evidence: string;
  /** Reading: passage title and text. Listening: the part's transcript. */
  passageTitle: string;
  passage: string;
  /** Listening: candidate audio URLs (first that loads wins) and the clip around the answer. */
  audio: { urls: string[]; startSec: number; endSec: number | null; approx: boolean } | null;
  /** The full test page, opened at this part. */
  openHref: string;
};
