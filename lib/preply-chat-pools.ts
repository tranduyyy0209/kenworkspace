/**
 * Phrase pools for Preply trial / session-2 chat threads (in-lesson sub-channel).
 *
 * The trial/session-2 chat models the IN-LESSON chat box, the side channel
 * that runs alongside the voice call. Voice handles greetings, intro, goal
 * discussion, long explanation. Chat is still typed: formulas, code, plus
 * framings (verbatim from pools).
 *
 * These pools are pre-picked per thread and INJECTED into the LLM prompt as
 * fixed phrases the model must use verbatim. That's what gives us combinatorial
 * variety without trusting the LLM to vary its own surface forms.
 */
import type { Subject } from "@/lib/preply-chat-scenario";

export type FramingHint = "code" | "math" | "language" | "generic";

export type SubjectGroup =
  | "languages" // english_general, english_exam, vietnamese, history, literature, geography
  | "stem_formula" // math, physics, chemistry, biology
  | "code" // computer_science
  | "theory"; // economics, accounting, art_music

export const SUBJECT_GROUP: Record<Subject, SubjectGroup> = {
  english_general: "languages",
  english_exam: "languages",
  vietnamese: "languages",
  history: "languages",
  literature: "languages",
  geography: "languages",
  math: "stem_formula",
  physics: "stem_formula",
  chemistry: "stem_formula",
  biology: "stem_formula",
  computer_science: "code",
  economics: "theory",
  accounting: "theory",
  art_music: "theory",
};

/**
 * Bubble count caps by subject group. Inclusive on both ends. Trial threads
 * use these as-is. Session-2 threads add +1/+2 to absorb the extra
 * homework-check bubbles in phase 1.
 *
 * Calibrated for 3–4 typed exercise cycles plus lean open/close.
 */
export const BUBBLE_RANGE: Record<SubjectGroup, [number, number]> = {
  languages: [13, 25],
  stem_formula: [18, 31],
  code: [20, 34],
  theory: [13, 26],
};

export function bubbleRangeFor(
  group: SubjectGroup,
  isSession2: boolean,
): [number, number] {
  const [lo, hi] = BUBBLE_RANGE[group];
  return isSession2 ? [lo + 1, hi + 2] : [lo, hi];
}

/**
 * Number of exercises to pick per thread, by subject group. More cycles =
 * heavier drill thread (chat favors tasks over small talk).
 */
export const EXERCISE_COUNT: Record<SubjectGroup, number> = {
  languages: 3,
  stem_formula: 4,
  code: 4,
  theory: 3,
};

const pick = <T,>(arr: readonly T[]): T =>
  arr[Math.floor(Math.random() * arr.length)]!;

const pickN = <T,>(arr: readonly T[], n: number): T[] => {
  const copy = [...arr];
  const out: T[] = [];
  for (let i = 0; i < n && copy.length > 0; i++) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]!);
  }
  return out;
};

// =============================================================================
// A. TUTOR_OPENER_POOL, Phase 1, before voice starts
// =============================================================================
const TUTOR_OPENER_POOL: readonly string[] = [
  "Ready when you are, and I will paste the first exercise here in a moment.",
  "We will keep formulas and steps typed here while voice carries the explanation.",
  "Tell me when you are set, and I will drop the opening problem into this thread.",
  "Quick check that you can see the lesson thread, then I will send exercise one.",
  "I have the worksheet loaded, and the first drill follows right after you answer here.",
  "If you need a few seconds to open notes, reply once, and I will paste the starter question.",
  "Symbols stay typed here so we do not mishear each other, and the first task follows immediately.",
  "Same topic as your booking, and I will start with a short diagnostic paste.",
  "When you are ready for written work, answer here and I will post the first line to solve.",
  "We will run several short exercises here today, beginning with the warm up below.",
  "Voice covers intuition, and typed work holds the actual problems, so I will paste number one now.",
  "Confirm you are in the lesson thread, and I will send the first calculation.",
  "I will keep prompts in one line each, and here comes the opening exercise.",
  "No long intro here, just reply ready and I will paste the first task.",
  "Starting with applied practice, and the first question appears in your next bubble from me.",
];

// =============================================================================
// B. STUDENT_OPENER_POOL, Phase 1 reactions
// =============================================================================
const STUDENT_OPENER_POOL: readonly string[] = [
  "I can hear you clearly, and I have this thread open for whatever you paste.",
  "Sound is fine on my laptop, and I am ready for the first exercise.",
  "I am logged in and waiting for the first problem here.",
  "I have notes beside me, and I am ready when you paste the opening task.",
  "Connection feels steady here, so send the first drill whenever you want.",
  "I will keep answers typed here like you asked.",
  "I can read everything in this thread, and I am ready for question one.",
  "I am here with video off, and I am watching for the first paste.",
  "Setup is done, and I am waiting for the first snippet.",
  "Formulas can stay typed here, and I am ready for the warm up.",
  "The lesson link works on my side, and I am idle until you send work.",
  "Headphones are on, and I will answer in writing as each exercise arrives.",
  "Volume is comfortable, and I will put written steps here.",
  "I am ready on my end, so start the first exercise when you want.",
  "I have paper nearby if I need scratch work, and I am ready for the first task.",
];

// =============================================================================
// C. TUTOR_FRAMING_POOL, lead-ins before pasted exercise payloads (payload may include newlines).
// =============================================================================
const TUTOR_FRAMING_POOL: Record<FramingHint, readonly string[]> = {
  code: [
    "Short snippet next, spot what is wrong or missing before you run it mentally.",
    "Next task stays in the editor style you already use, predict the output if this runs as written.",
    "Trace control flow, walk through this line by line when you answer.",
    "Small bug fix only, not a full rewrite, type the corrected line or block here.",
    "Whiteboard style line, what is the time complexity in big O terms?",
    "Assume standard Python 3 unless I say otherwise, complete the missing part so the program behaves as described.",
    "Read the block carefully before you answer, what happens at runtime if we execute exactly this?",
    "Short exercise only, no extra libraries, fill in the blank so the data structure behaves as intended.",
    "Same kind of bug, different code, minimal patch only, paste corrected lines here.",
    "Trace mentally before typing, note stdout shape without running the interpreter.",
    "Tiny snippet, deliberate, no padding, send only the depth the scenario asks for.",
  ],
  math: [
    "Same type of problem as before, solve for x and type your final line.",
    "Quick arithmetic check, simplify to one expression or number.",
    "Word problem, set up what you need, then type your answer.",
    "Read the question carefully, what value do you get?",
    "Type your steps, evaluate exactly as written, then send the result.",
    "Scratch and answer can be one message if you want, start from this equation and isolate x.",
    "Watch for a sign mistake, expand or factor as instructed, then paste the simplified form.",
    "Short answer is fine, give the main step plus the final answer.",
    "Similar problem, different numbers, isolate the variable the question asks for.",
    "Check signs when you simplify, expand carefully then paste the cleaned form.",
    "Same setup as the last one, turn the words into symbols then solve.",
    "Next one, type the work here so we do not mishear symbols on voice.",
  ],
  language: [
    "Please rewrite this.",
    "Fix the grammar but keep your meaning.",
    "Which word fits the blank?",
    "Add the tone marks:",
    "Choose the correct word:",
    "Which one means table?",
    "Type the natural translation here.",
    "Same tense as before, fix the verb.",
    "One line only, rewrite this:",
    "Fill in the blank with one word:",
    "Read it aloud if you want, then type your fix:",
    "Try this one:",
    "What is wrong with this line?",
  ],
  generic: [
    "Related micro task under time pressure, answer with the same care as the last item.",
    "Short but easy to misread, state your answer, then one line on why you chose that path.",
    "Same sub topic, different angle, give the result plus any label the prompt asks for.",
    "I will stay quiet on voice while you type, use this thread for anything you want graded line by line.",
    "If you are unsure, still commit to an attempt, we can correct from a visible mistake faster than from a blank.",
    "Next row on the worksheet, type the answer you want on the record.",
    "Same type of question, new numbers, answer plus label only if the prompt asks.",
    "Another angle on the same topic, type an attempt even if it is messy.",
    "Continuation thread, skip recap, scenario instructions carry forward.",
  ],
};

// =============================================================================
// D. TUTOR_REACTION_POOL, after student answer (typed chat, two lines)
// Avoid praise-lexicon spikes (rule A1): no "perfect", "great", "nice", "good"., casual bridges OK with standard grammar (capital I, clauses).
// =============================================================================
/** Ultra-short tutor nudges (whole bubble, 1-4 words). Allowed sparingly per thread. */
const TUTOR_MICRO_NUDGE_POOL: readonly string[] = [
  "almost",
  "try again",
  "not quite",
  "check the accent again",
  "close",
  "one more try",
  "again",
  "look at the tone mark",
  "good",
  "check again",
];

const TUTOR_REACTION_POOL = {
  /** Short ack after correct work — use at most once or twice per thread, then next drill. */
  correct: [
    "good",
    "yes",
    "that works",
  ] as readonly string[],
  wrong: [
    "not quite, try again",
    "check the accent again",
    "almost, one more try",
    "read the prompt again and send another line",
    "close, fix the middle step and resend",
    "wrong tone mark, try again",
    "that word order is off, rewrite the line",
    "you mixed up two similar words, pick again",
    "pause on voice if you want, then type a second attempt",
    "the answer is close but not there yet, send one more line",
  ],
} as const;

// =============================================================================
// E. TUTOR_CLOSING_POOL, references {weakness} placeholder
// =============================================================================
const TUTOR_CLOSING_POOL: readonly string[] = [
  "Good work today, we will spend more time on {weakness} next lesson until it feels easy.",
  "We made solid progress today, Next session I want to spend extra minutes on {weakness} because that is still the fragile link.",
  "Yeah, the honest chat trail saves me from rehash on mic, Between lessons, tiny reps around {weakness} beat one cram night.",
  "I will plan the opening of our next meeting around {weakness}, Send a photo of any attempt that stalls so I can see the exact line.",
  "Voice covered the big picture today, Next time we tighten {weakness} with a few targeted reps at the start.",
  "Keep everything you typed today in one doc if you can, We will circle {weakness} first thing when we reconnect.",
  "Homework is light on purpose, Three problems that stress {weakness} are enough before I see you again.",
  "I am noting {weakness} as the priority thread for us, We will return to it before we widen to new topics.",
  "You solved several lines cleanly, The remaining gap is mostly {weakness}, and we will drill that calmly next class.",
  "If you only have twenty minutes this week, spend them on {weakness}, short frequent practice beats one long cram before the next lesson",
  "I will email a tiny worksheet after this call, Half of it is plain review, half pushes {weakness} one notch.",
  "No need to preview far ahead, Stability on {weakness} matters more than rushing new headings right now.",
  "When you review, read your own chat transcript first, Underline where {weakness} showed up so we can talk from the same lines.",
  "Next session starts with a warm-up you already know, Then we pivot quickly into {weakness} before fatigue sets in.",
  "I liked how honest you were about what felt shaky, We will keep {weakness} visible on the plan until it feels boringly easy.",
  "Save one sticky question about {weakness} for the top of next lesson, We will clear it before moving to new material.",
  "I will adjust difficulty based on what I saw today, Expect {weakness} to reappear in milder forms at first, then faster.",
  "If anything in {weakness} still feels fuzzy after practice, flag the exact step so we can target it next time.",
  "Treat {weakness} like a muscle you load a little each day, Next class we add weight only if the form stays clean.",
];

// =============================================================================
// F. STUDENT_CLOSING_POOL
// =============================================================================
const STUDENT_CLOSING_POOL: readonly string[] = [
  "I will rerun messy rows tonight, same worksheet lane until the mixed-sign column stops spooking me",
  "Thank you for the clear structure today, I will work through the items you mentioned before we meet again.",
  "Pacing helped today, I will skim what I typed later and circle wherever brain fog showed",
  "That last block finally clicked for me, I will redo two similar problems from the sheet so it sticks.",
  "Thanks for staying patient while I corrected mistakes, I will send a short message if homework stalls on one line.",
  "I liked having the symbols written where I can see them, I will keep typing work that way between sessions too.",
  "I will block thirty minutes tomorrow for practice, Focus will be the area you flagged at the end.",
  "I will print the chat transcript when possible, Having the steps on paper helps me slower than typing live.",
  "Thank you for the concrete next steps, I will try not to skip the middle algebra when I practice alone.",
  "I will follow the order you suggested on the worksheet, If one number still confuses me I will circle it for next time.",
  "I feel clearer on what to drill, I will message before class only if the platform file will not open.",
  "Thanks for the feedback on my written work, I will compare my wrong attempt to your model line side by side.",
  "I will treat the homework as non-optional this week, If work gets heavy I will still do the shortest subset you named.",
  "I appreciate the time, I will show up next session with the practice page filled as far as I could get.",
  "I will re read the closing notes you gave here, that way I do not rely on memory alone from voice.",
  "Thank you, I will prepare one specific question about the hardest line so we do not waste the opening minutes.",
];

// =============================================================================
// G. STUDENT_REACTION_POOL, mid-thread reactions between cycles
// =============================================================================
const STUDENT_REACTION_POOL = {
  thinking: [
    "I need a moment to line up the steps in my head, I will type the attempt in the next bubble so it is not half missing.",
    "I am unsure which rule applies first here, I will write both options and cross one out after I check units.",
    "The wording of the prompt is what trips me up, I will reread it slowly then answer in one clean line.",
    "I think I see two different paths, I will try the simpler one first unless you want the formal proof style.",
    "My scratch on paper does not match what I typed yet, Give me one minute to copy the consistent version here.",
    "I am stuck between two numbers that are close, I will show the calculation that splits them so you can see where I branch.",
    "I want to answer but I do not trust my sign yet, I will post the expression before I simplify so the error is visible if it is there.",
    "This is the same mistake family as last week for me, I will say which step I fear and then still submit an attempt.",
    "I am translating the story problem into symbols first, If my variable names look odd, tell me and I will rename before solving.",
    "I hear your voice hint but I still want the line typed here, I will type what I think the next transformation is.",
    "I need to slow down because I rushed the last item, I will read the new prompt twice before I hit send.",
    "I am not confident about notation here, I will mirror the style from your example even if it feels heavy.",
    "I have brain fog, I am deciding reorder versus distribute first, and I am sending a rough guess anyway.",
    "I probably mangled the exponent while rewriting and skipped the middle line, I am typing a salvage bubble next.",
    "My quotient-rule gut reaction may be wrong, I'm dropping a messy attempt before a cleaner redo.",
  ],
  writtenFollowup: [
    "Your last correction makes sense when I reread it, I will apply the same check on the next line before I send.",
    "I see where my chain broke compared to yours, I will redo only from that step downward to save time.",
    "The pattern is clearer now that the numbers changed once, I will try to state the rule in my own words after this exercise.",
    "I understand why my first answer was too fast, I will label intermediate results so you can skim for logic errors.",
    "That explanation on voice plus the typed line together helped, I will summarize the rule in one sentence after class for myself.",
    "I was mixing two definitions before, I will keep them in two separate bullets in my notes tonight.",
    "I think I confused necessary and sufficient conditions here, I will rewrite the implication arrow on paper then type the clean version.",
    "The diagram you described matches what I drew, I will upload or describe angles next time if chat is not enough.",
    "I appreciate you not spoiling the full path immediately, I learn more when I repair my own line with a small nudge.",
    "I will treat the next prompt like an exam line, Full sentence answer where language matters, symbols only where math matters.",
    "I want to confirm I should keep intermediate fractions unsimplified, I will note your preference at the top of my sheet.",
    "Your framing before the task helped me not misread it, I will wait for that style of lead-in on harder items too.",
  ],
} as const;

// =============================================================================
// SESSION 2, homework opener variants (Phase 1 only differs from trial)
// 18 variants. Random pick gives ~5.5% chance of identical phrasing across any
// 2 threads, well below the previous 7-item pool's 14%.
// =============================================================================
const TUTOR_HOMEWORK_OPENERS: readonly string[] = [
  "That short set after last class, what is the furthest row you cleared before it fought you, and where did it stop?",
  "Honest skim on homework, which numbers were autopilot versus where you stared longest?",
  "The sheet was chunked on purpose, tell me what you finished versus what you skipped.",
  "I am not grading right now, I am diagnosing, which lines were easy versus needed hints?",
  "Life happens between sessions, a partial path still counts if you say where momentum stopped.",
  "Does the wording on those problems feel like what we did live, or did anything read alien?",
  "Print fail or PDF glitch, say so, otherwise which exercise number ate the clock?",
  "I care less about final digit match than scribbled steps, which middle step felt slippery even if the answer matched?",
  "Late night fatigue homework happens, flag mistakes you think are tired brain versus skill gap.",
  "Optional stretch line at the bottom, did you touch it at all, if not just note that.",
  "Is the file open okay, or are you fighting the platform before content even?",
  "Which proof row on that sheet is strongest, one you would let me photocopy later as a model?",
  "Did you redo anything after peeking answers, I want the recovery path you actually took.",
  "Did you time yourself anywhere, faster sloppy versus slow clean, which pattern showed up?",
  "One line from homework, if you had sixty seconds left, which scribble shows where you stalled?",
];

// =============================================================================
// HELPERS, pick + return picked phrases for prompt injection
// =============================================================================

export type PickedPhrases = {
  tutorOpener: string;
  studentOpener: string;
  tutorFramings: string[]; // 3-5 framings, in order
  tutorMicroNudges: string[]; // 2-3 ultra-short acks
  tutorCorrectReactions: string[]; // 0-1 picked
  tutorWrongReactions: string[]; // 1-2 picked
  studentReactions: string[]; // picked across thinking + writtenFollowup
  tutorClosing: string; // {weakness} substituted
  studentClosing: string;
  // session2-only
  homeworkOpener?: string;
};

export type PickedPhrasesInput = {
  framingHints: FramingHint[]; // one per exercise (typically 3 exercises)
  weakness: string;
  isSession2?: boolean;
};

export function pickPhrases(input: PickedPhrasesInput): PickedPhrases {
  // Pick a generous framing POOL (5 options) rather than 1:1 mapping. Model
  // chooses which framing fits each exercise, sequential mapping caused
  // mismatches like "fill the blank:" applied to "rewrite this conclusion".
  const primaryHint = input.framingHints[0] ?? "generic";
  const primaryPool = TUTOR_FRAMING_POOL[primaryHint] ?? TUTOR_FRAMING_POOL.generic;
  const tutorFramings = pickN(primaryPool, 5);
  const tutorMicroNudges = pickN(TUTOR_MICRO_NUDGE_POOL, 3);
  const tutorCorrectReactions = pickN(TUTOR_REACTION_POOL.correct, 1);
  const tutorWrongReactions = pickN(TUTOR_REACTION_POOL.wrong, 2);
  const studentReactions = [
    ...pickN(STUDENT_REACTION_POOL.thinking, 1),
    ...pickN(STUDENT_REACTION_POOL.writtenFollowup, 1),
  ];
  const tutorClosingTemplate = pick(TUTOR_CLOSING_POOL);
  const tutorClosing = tutorClosingTemplate.replace(
    /\{weakness\}/g,
    input.weakness,
  );

  return {
    tutorOpener: pick(TUTOR_OPENER_POOL),
    studentOpener: pick(STUDENT_OPENER_POOL),
    tutorFramings,
    tutorMicroNudges,
    tutorCorrectReactions,
    tutorWrongReactions,
    studentReactions,
    tutorClosing,
    studentClosing: pick(STUDENT_CLOSING_POOL),
    homeworkOpener: input.isSession2 ? pick(TUTOR_HOMEWORK_OPENERS) : undefined,
  };
}

/**
 * Render the pre-picked phrase pool as a constraint block for the LLM prompt.
 * The LLM is instructed to use these EXACT strings in the matching slots.
 */
export function renderPhraseConstraints(p: PickedPhrases): string {
  const lines: string[] = [
    "PRE-PICKED PHRASES, use each VERBATIM in the matching slot. Do NOT paraphrase or translate.",
    `- Tutor opener (Phase 1, bubble 1): "${p.tutorOpener}"`,
    `- Student opener (Phase 1, bubble 2): "${p.studentOpener}"`,
  ];
  if (p.homeworkOpener) {
    lines.push(
      `- Tutor homework check (Phase 1, after opener): "${p.homeworkOpener}"`,
    );
  }
  lines.push(
    `- Tutor framings - pick ONE per exercise from this pool, choose whichever fits the exercise content best. Don't reuse the same framing twice. Pool: ${p.tutorFramings.map((f) => `"${f}"`).join(", ")}`,
    `- Tutor micro nudges (OPTIONAL, at most 2 whole thread, entire bubble verbatim, 1-4 words): ${p.tutorMicroNudges.map((n) => `"${n}"`).join(", ")}`,
    `- Tutor after-correct (OPTIONAL, at most 1-2 per thread, verbatim micro ack then next drill): ${p.tutorCorrectReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor reactions (OPTIONAL, wrong / partial, verbatim): ${p.tutorWrongReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Student mid-thread POOL lines (never required - use AT MOST ONCE whole thread verbatim, ONLY about confusion on CURRENT exercise payload, NEVER small talk/life pings; commas ok, forbid "sentence, sentence."): ${p.studentReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor closing (Phase 3, second-to-last bubble): "${p.tutorClosing}"`,
    `- Student closing (Phase 3, last bubble): "${p.studentClosing}"`,
  );
  return lines.join(", ");
}

// =============================================================================
// POST-PROCESSING, defense layer applied to every bubble before return
// =============================================================================

/**
 * Per-bubble cleanup: em dash, smart quotes, multi-bang collapse.
 * Whitespace trim is intentional, leading/trailing whitespace is never load-bearing.
 */
/** Expand common chat abbreviations (verbatim pool lines + model drift). */
const IN_LESSON_ABBREV: readonly [RegExp, string][] = [
  [/\brn\b/gi, "right now"],
  [/\bsec\b/gi, "seconds"],
  [/\bmins?\b/gi, "minutes"],
  [/\bmic\b/gi, "microphone"],
  [/\bu\b/gi, "you"],
  [/\bur\b/gi, "your"],
  [/\bthx\b/gi, "thanks"],
  [/\bty\b/gi, "thank you"],
  [/\blol\b/gi, ""],
  [/\bpls\b/gi, "please"],
  [/\bplz\b/gi, "please"],
  [/\bbtw\b/gi, "by the way"],
  [/\bimo\b/gi, "in my opinion"],
  [/\bidk\b/gi, "I do not know"],
  [/\bngl\b/gi, "to be honest"],
  [/\bi'm\b/gi, "I am"],
  [/\bi've\b/gi, "I have"],
  [/\bdon't\b/gi, "do not"],
  [/\bdidn't\b/gi, "did not"],
];

function expandInLessonAbbreviations(text: string): string {
  let out = text;
  for (const [re, rep] of IN_LESSON_ABBREV) {
    out = out.replace(re, rep);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

/**
 * Long pasted drills or code blocks: keep decimals and semicolons inside source.
 * Short student arithmetic lines still get comma-first prose cleanup.
 */
function isLikelyExercisePayload(text: string): boolean {
  if (text.length > 220) return true;
  if (/\b(def|class|import|function|return|print)\b/i.test(text)) return true;
  if (/[{}]/.test(text)) return true;
  const eqCount = (text.match(/=/g) ?? []).length;
  if (eqCount >= 2 && text.length > 90) return true;
  if (/;\s*(?:print|for|while|if)\b/i.test(text)) return true;
  return false;
}

/** Tutor bubble that actually contains a drill (not just commentary). */
function tutorMessageHasDrillPayload(text: string): boolean {
  const hasTaskVerb =
    /\b(solve|expand|factor|simplify|evaluate|compute|calculate|find|prove|rewrite|fix|complete|isolate|derive|graph|check|expand|multiply|divide)\b/i.test(
      text,
    );
  const hasMathOrCode =
    /[=<>]/.test(text) ||
    /\b\d+\s*%/.test(text) ||
    /\(\s*[x\d]/.test(text) ||
    /\bx\s*[\^+\-]/.test(text) ||
    /\bdef\s+\w+/.test(text);
  return hasTaskVerb && hasMathOrCode;
}

/** Drop tutor ping / coaching screenplay lines with no exercise body. */
function isFakeTutorBridgeLine(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.length < 4) return true;
  /** Keep ultra-short human nudges ("almost", "try again", "good"). */
  if (t.length <= 28 && !/\b(variant|rolling|drift|queued|skeleton)\b/.test(t)) {
    return false;
  }
  if (tutorMessageHasDrillPayload(text)) return false;
  if (
    /honest micro rewrite|exam answer sheet style|ship the corrected line|no self lecture|minimal pair:/i.test(
      text,
    )
  ) {
    return true;
  }
  if (/^ok,?\s*yeah\b/.test(t)) return true;
  if (/^mm,\s/.test(t)) return true;
  if (/moving on\.?$/.test(t)) return true;
  if (/sharp eye on that coefficient/.test(t)) return true;
  if (/aligned with the prompt/.test(t)) return true;
  if (/^yeah,?\s*that'?s the move\b/.test(t)) return true;
  if (/variant queued|rolling forward|drift handled|next prompt incoming/.test(t))
    return true;
  if (/readable chain|recovery typed|surface swap|harder cousin/.test(t))
    return true;
  if (/quick rep\b|same skeleton|uglier constant|typed lanes helped|tilts harder/.test(t))
    return true;
  if (/i buy that algebra|closed enough for this stem|that closes what i asked/.test(t))
    return true;
  if (/consistent handling versus your earlier slip/.test(t)) return true;
  if (/that works, next paste below/.test(t)) return true;
  return false;
}

/** Chat prose: one bubble prefers commas over sentence splitting periods. */
function normalizeInLessonPeriods(text: string): string {
  let out = text.replace(/\s*\n+\s*/g, " ");

  const proseLike = !isLikelyExercisePayload(out);
  if (proseLike) {
    out = out.replace(/\.\s+So\b/gi, ", so");
    out = out.replace(/\.\s+Then\b/gi, ", then");
    out = out.replace(/(?<=[a-z])\.\s+([A-Z][a-z])/g, (_, c) => `, ${c.toLowerCase()}`);
    out = out.replace(/(?<=[a-z])\.\s+([A-Z]{2,})/g, ", $1");
  }

  out = out.replace(/^\.+\s*/, "");
  out = out.replace(/(?<![0-9])\.\s*$/g, "");
  out = out.replace(/\s+\.\s+/g, ", ");

  return out.replace(/\s{2,}/g, " ").trim();
}

/** Remove speaking-channel meta; chat is already the channel. */
function stripInLessonSpeakingMeta(text: string): string {
  return text
    .replace(/\bshow your (?:calculation )?steps in chat\b/gi, "show your calculation steps")
    .replace(/\bpaste(?:d)?\s+(?:it\s+)?into chat\b/gi, "paste it here")
    .replace(/\binto (?:this\s+)?chat\b/gi, "here")
    .replace(/\bin (?:this\s+)?chat\b/gi, "here")
    .replace(/\bthe chat box\b/gi, "the lesson thread")
    .replace(/\bchat box\b/gi, "lesson thread")
    .replace(/,?\s*we fix steps, not vague worry\.?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Compound words: open minded not open-minded (not inside math). */
function normalizeInLessonHyphenatedWords(text: string): string {
  if (isLikelyExercisePayload(text)) return text;
  return text.replace(
    /(?<![0-9(])([a-z]{2,})-([a-z]{2,})(?![0-9)])/gi,
    "$1 $2",
  );
}

function normalizeInLessonSemicolons(text: string): string {
  if (isLikelyExercisePayload(text)) return text;
  return text.replace(/;/g, ",");
}

const BARE_STUDENT_SUBJECT_FIX: readonly [RegExp, string][] = [
  [/^did\b/i, "I did"],
  [/^got through\b/i, "I got through"],
  [/^barely started\b/i, "I barely started"],
  [/^forgot until\b/i, "I forgot until"],
  [/^sending\b/i, "I am sending"],
];

/**
 * Vocab/tone drills: real students often type only the answer word, not a lesson essay.
 */
function trimStudentOverExplanation(text: string, role: "teacher" | "student"): string {
  if (role !== "student") return text;
  let out = text.trim();
  const becauseSplit = out.match(
    /^(.{1,48}?),\s*(because|since|as|I think|I inserted|I put)\b/i,
  );
  if (becauseSplit?.[1]) {
    const head = becauseSplit[1].trim();
    if (head.length <= 40 && head.split(/\s+/).length <= 8) {
      out = head;
    }
  }
  const explainer = out.match(
    /^([^,]{1,36}),\s+.{20,}$/,
  );
  if (explainer?.[1] && /^(bánh|bàn|má|mà|cảm ơn|[a-zàáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ\s]+)$/iu.test(explainer[1].trim())) {
    out = explainer[1].trim();
  }
  return out;
}

function ensureStudentExplicitSubject(text: string, role: "teacher" | "student"): string {
  if (role !== "student") return text;
  const t = text.trim();
  if (!t || /^I\b/.test(t)) return text;
  for (const [re, rep] of BARE_STUDENT_SUBJECT_FIX) {
    if (re.test(t)) return t.replace(re, rep);
  }
  return text;
}

/** Strip screenplay preambles; keep the drill clause. */
function plainifyTutorDrillLine(text: string): string {
  let out = text;
  const stripPrefixes = [
    /^same skeleton, uglier constants, isolate whatever variable the scenario demands,?\s*/i,
    /^quick rep, symbols stay here so voice stays clean,?\s*(?:scenario body follows,?\s*)?/i,
    /^same skill as the last line, new surface form,?\s*/i,
    /^this one often hides a sign mistake, expand or factor as instructed, then paste the cleaned form,?\s*/i,
    /^sign discipline again before you simplify, expand carefully then drop the cleaned form,?\s*/i,
  ];
  for (const re of stripPrefixes) {
    out = out.replace(re, "");
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

function isSpeakingAsideBubble(text: string, role: "teacher" | "student"): boolean {
  const t = text.trim().toLowerCase();
  if (role !== "teacher") return false;
  if (/just kidding/.test(t)) return true;
  if (/wait,?\s*are we in radians/.test(t)) return true;
  if (/show your (?:calculation )?steps in chat/.test(t)) return true;
  if (/we fix steps, not vague worry/.test(t)) return true;
  return false;
}

function postProcessBubble(text: string, role: "teacher" | "student"): string {
  let out = text
    .replace(/\r\n/g, "\n")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/!{2,}/g, ".")
    .trim();

  out = out.replace(/\s*\n+\s*/g, " ");

  out = out.replace(/\s*[—–]\s*/g, ", ");
  out = out.replace(/\s+-\s+/g, ", ");

  out = stripInLessonSpeakingMeta(out);
  out = normalizeInLessonSemicolons(out);
  out = normalizeInLessonHyphenatedWords(out);
  out = expandInLessonAbbreviations(out);
  out = trimStudentOverExplanation(out, role);
  out = ensureStudentExplicitSubject(out, role);

  out = out.replace(/\bok\b/gi, "okay");

  out = normalizeInLessonPeriods(out);

  if (role === "teacher" && tutorMessageHasDrillPayload(out)) {
    out = plainifyTutorDrillLine(out);
  }

  return out.replace(/\s{2,}/g, " ").trim();
}

/**
 * Thread-level cleanup: cap total "!" across all bubbles to ≤ 1. If the model
 * emits multiple, keep the FIRST one and replace the rest with ".".
 */
export function postProcessThread(
  messages: { role: "teacher" | "student"; text: string }[],
): { role: "teacher" | "student"; text: string }[] {
  let bangSeen = false;
  const out: { role: "teacher" | "student"; text: string }[] = [];
  for (const m of messages) {
    let cleaned = postProcessBubble(m.text, m.role);
    const compactedBangs = cleaned.replace(/!/g, () => {
      if (!bangSeen) {
        bangSeen = true;
        return "!";
      }
      return ",";
    });
    cleaned = normalizeInLessonPeriods(compactedBangs);
    if (isSpeakingAsideBubble(cleaned, m.role)) {
      continue;
    }
    if (m.role === "teacher" && isFakeTutorBridgeLine(cleaned)) {
      continue;
    }
    if (!cleaned.trim()) continue;
    out.push({ role: m.role, text: cleaned });
  }
  return out.length >= 2
    ? out
    : messages.map((m) => ({ ...m, text: postProcessBubble(m.text, m.role) }));
}
