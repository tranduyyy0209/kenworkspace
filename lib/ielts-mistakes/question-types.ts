import type { OptionNote } from "@/lib/ielts-mistakes/option-notes";
import type { SentenceContext } from "@/lib/ielts-mistakes/sentence-context";
import type { CardQuiz } from "@/lib/ielts-mistakes/card-quiz";
import type { PassageFocus } from "@/lib/ielts-mistakes/passage-focus";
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
  /** Completion questions: the whole notes / table block, line by line, each
   *  blank as "{{n}}", the title as a "# " line and each heading as a "## " line. Empty otherwise. */
  notes?: string;
  /** "A. …\nB. …" when the question has lettered options. */
  options: string;
  /** Correct answer (variants as an array). */
  expected: string | string[];
  /** Passage / transcript sentence that proves the answer. */
  evidence: string;
  /** Reading: passage title and text. Listening: the part's transcript. */
  passageTitle: string;
  passage: string;
  /** Reading: the paragraph(s) to show first; null or missing = the whole passage. */
  focus?: PassageFocus | null;
  /** Listening: candidate audio URLs (first that loads wins) and the clip around the answer. */
  audio: { urls: string[]; startSec: number; endSec: number | null; approx: boolean } | null;
  /** Why the other answers are wrong; empty or missing when not written for this question. */
  optionNotes?: OptionNote[];
  /** The full test page, opened at this part. */
  openHref: string;
};

/** The test question behind a paraphrase card, shown on the card's back. */
export type CardQuestionContext = {
  skill: "reading" | "listening";
  /** "Q6": which question it came from. */
  label: string;
  /** The statement / words around the blank, as written in the test. */
  questionText: string;
  /** The passage / transcript sentence with the answer. */
  evidence: string;
  /** Correct answer, variants joined with " / ". */
  answer: string;
  /** Listening: the sentence with the answer, to play in the quiz (null when unknown). */
  audio?: { urls: string[]; startSec: number; endSec: number | null; approx: boolean } | null;
  /** The sentences around `evidence`, so "these areas" or "it" can be understood; the audio covers them too. */
  around?: SentenceContext | null;
  /** The quiz question made from it; null when the card's words are not in the question or its options. */
  quiz?: CardQuiz | null;
};
