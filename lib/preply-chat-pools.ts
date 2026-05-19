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
  "Ready when you are, and I will paste the first exercise into chat in a moment.",
  "We will keep formulas and steps typed here while voice carries the explanation.",
  "Tell me when you are set, and I will drop the opening problem into this thread.",
  "Quick check that you can see this chat box, then I will send exercise one.",
  "I have the worksheet loaded, and the first drill lands in chat right after you answer here.",
  "If you need a few seconds to open notes, reply once, and I will paste the starter question.",
  "Symbols stay in chat so we do not mishear each other, and the first task follows immediately.",
  "Same topic as your booking, and I will start with a short diagnostic paste.",
  "When you are ready for written work, answer here and I will post the first line to solve.",
  "We will run several short exercises in chat today, beginning with the warm up below.",
  "Voice covers intuition, and chat holds the actual problems, so I will paste number one now.",
  "Confirm you are in the lesson thread, and I will send the first calculation.",
  "I will keep prompts in one line each, and here comes the opening exercise.",
  "No long intro on chat, just reply ready and I will paste the first task.",
  "Starting with applied practice, and the first question appears in your next bubble from me.",
];

// =============================================================================
// B. STUDENT_OPENER_POOL, Phase 1 reactions
// =============================================================================
const STUDENT_OPENER_POOL: readonly string[] = [
  "I can hear you clearly, and I have this chat open for whatever you paste.",
  "Sound is fine on my laptop, and I am ready for the first exercise.",
  "I am logged in and waiting for the first problem in chat.",
  "I have notes beside me, and I am ready when you paste the opening task.",
  "Connection feels steady here, so send the first drill whenever you want.",
  "I will keep answers typed in chat like you asked.",
  "I can read everything in this thread, and I am ready for question one.",
  "I am here with video off, and I am watching for the first paste.",
  "Setup is done, and I am waiting for the first snippet.",
  "Formulas can stay typed here, and I am ready for the warm up.",
  "The lesson link works on my side, and I am idle until you send work.",
  "Headphones are on, and I will answer in writing as each exercise arrives.",
  "Volume is comfortable, and I will put written steps in chat.",
  "I am ready on my end, so start the first exercise when you want.",
  "I have paper nearby if I need scratch work, and I am ready for the first task.",
];

// =============================================================================
// C. TUTOR_FRAMING_POOL, lead-ins before pasted exercise payloads (payload may include newlines).
// =============================================================================
const TUTOR_FRAMING_POOL: Record<FramingHint, readonly string[]> = {
  code: [
    "Here is a short snippet to read in chat, Spot what is wrong or missing before you run it mentally.",
    "Next task stays in the editor style you already use, Predict the output if this runs as written.",
    "I want to see how you trace control flow, Walk through this line by line in chat when you answer.",
    "This one is about fixing a small bug, not rewriting the whole file, Type the corrected line or block here.",
    "Treat this like a whiteboard line you would copy, What is the time complexity in big-O terms?",
    "Assume standard Python 3 unless I say otherwise, Complete the missing part so the program behaves as described.",
    "Read the block carefully before you answer, What happens at runtime if we execute exactly this?",
    "Short exercise only, no extra libraries, Fill in the blank so the data structure behaves as intended.",
    "Same bug muscle different wrapper, Minimal patch only paste corrected lines here.",
    "Trace mentally before typing, Note stdout shape without running interpreter.",
    "Tiny snippet, deliberate; don't pad, Whatever the scenario asks, send only that depth.",
  ],
  math: [
    "We stay with the same skill as the last line, just a new surface form, Solve for x and type your final line in chat.",
    "This is a quick arithmetic check before we go deeper, Simplify and give the result as one expression or number.",
    "Ratio wording on purpose so you translate into algebra, Set up what you need, then answer in chat.",
    "Read every word before you compute, What is being asked, and what is the value you get?",
    "I will keep symbols in chat so we do not mishear each other, Evaluate exactly as written, then send your work.",
    "If you need two bubbles for scratch and answer, that is fine, Start from this equation and isolate x.",
    "This one often hides a sign mistake, Expand or factor as instructed, then paste the cleaned form.",
    "Picture this as exam-style brevity, Give the key step plus the final answer in chat.",
    "Same skeleton uglier constants, Isolate whatever variable scenario demands line by line.",
    "Sign discipline again before you simplify, Expand carefully then drop cleaned form.",
    "Parallel setup to what we just typed, Translate wording into symbols then solve.",
    "Quick rep keep symbols here so mic stays clean, Scenario body follows.",
  ],
  language: [
    "I pulled one sentence that needs tightening, Fix the grammar but keep the meaning the student intended.",
    "Same tense family as what we drilled on voice, Rewrite the line so the time reference is consistent.",
    "You can answer in one line if it is clean, Which tense fits the blank and why, in a short note?",
    "This is a translation check, not a long essay, Type the natural equivalent in the target language here.",
    "Read aloud on your side if it helps, then type the fix, What is wrong with the agreement or word order?",
    "Treat the chat box like an exam answer sheet line, Complete the sentence with the best single word or short phrase.",
    "I want a before and after in one chat line, paste the broken sentence and your corrected version separated by a comma if needed.",
    "Keep tone informal if the prompt is informal, Match register, not only grammar rules.",
    "Same tense puzzle different vocabulary, Fix lightly unless scenario demands rewrite.",
    "One bubble answer is fine if grammar lands, otherwise put before and after in the same line separated by a comma.",
    "Honest micro rewrite, don't lecture yourself, Just ship the corrected line the scenario expects.",
  ],
  generic: [
    "We move to a related micro-task so I can see how you think under time pressure, Answer in chat with the same care as the last item.",
    "This one is short but easy to misread, State your answer, then one line on why you chose that path.",
    "Same sub-topic as before, different angle, Give the result plus any label the prompt asks for.",
    "I will stay quiet on voice while you type, Use chat for anything you want me to grade line by line.",
    "If you are unsure, still commit to an attempt, We can correct from a visible mistake faster than from a blank.",
    "Think of this as the next row on a worksheet, Type the answer you want on the record.",
    "Same drill spine new surface, Answer plus label only if prompt asks.",
    "Another angle same skill cluster, Commit visible attempt even if messy.",
    "Okay, continuation thread, skip recap, scenario instructions carry forward.",
  ],
};

// =============================================================================
// D. TUTOR_REACTION_POOL, after student answer (typed chat, two lines)
// Avoid praise-lexicon spikes (rule A1): no "perfect", "great", "nice", "good"., casual bridges OK with standard grammar (capital I, clauses).
// =============================================================================
const TUTOR_REACTION_POOL = {
  correct: [
    "that works, next paste below with uglier coefficients",
    "readable chain, keep the same discipline on the shuffle",
    "closed enough for this stem, harder cousin coming next",
    "recovery typed cleaner than the first pass, rolling forward",
    "that is the move I wanted here, surface swap incoming",
    "that closes what I asked, paste follows when you are ready",
    "consistent handling versus your earlier slip, hold that pace",
    "I buy that algebra chain, variant queued next",
    "drift handled, next prompt incoming",
  ],
  wrong: [
    "I am not convinced the last line follows from the step before it, Pause on voice if you want, then send a revised attempt in chat.",
    "Something in the middle of your work does not line up with the prompt, Read the question again and post one corrected chain.",
    "The magnitude is in the right neighborhood but the justification skips a case, Try once more without deleting your first attempt.",
    "You reached an answer, but it does not satisfy the original condition, Check the wording and type a second try below.",
    "I think a small algebra slip happened after your first correct move, Re-expand or re-distribute slowly and paste the new line.",
    "The direction of your reasoning makes sense early, then it drifts, Isolate where it turns and fix from that point only.",
    "Compare your final line to what the problem asked for specifically, They should match not only in number but in form if form matters.",
    "You are close enough that one more careful pass should land it, Do not erase everything, adjust the weak link only.",
    "I see two different stories in your scratch and your final line, Align them so the story is one continuous chain.",
    "This is the kind of mistake people make when they hurry in chat, Take a breath, redo the critical step, send when ready.",
    "The error is local, not a sign you forgot the whole topic, Re-read the term that couples two parts of the expression.",
    "Not there yet, but the attempt is useful for diagnosis, Voice can cover intuition, chat should show the corrected algebra next.",
  ],
} as const;

// =============================================================================
// E. TUTOR_CLOSING_POOL, references {weakness} placeholder
// =============================================================================
const TUTOR_CLOSING_POOL: readonly string[] = [
  "Yeah, solid push today, typed lanes helped, Next slot tilts harder into {weakness} until it feels boring.",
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
  "If anything in {weakness} still feels fuzzy after practice, flag the exact step, We fix steps, not vague worry.",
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
  "I liked having the symbols written where I can see them, I will keep using chat that way between sessions too.",
  "I will block thirty minutes tomorrow for practice, Focus will be the area you flagged at the end.",
  "I will print the chat transcript when possible, Having the steps on paper helps me slower than typing live.",
  "Thank you for the concrete next steps, I will try not to skip the middle algebra when I practice alone.",
  "I will follow the order you suggested on the worksheet, If one number still confuses me I will circle it for next time.",
  "I feel clearer on what to drill, I will message before class only if the platform file will not open.",
  "Thanks for the feedback on my written work, I will compare my wrong attempt to your model line side by side.",
  "I will treat the homework as non-optional this week, If work gets heavy I will still do the shortest subset you named.",
  "I appreciate the time, I will show up next session with the practice page filled as far as I could get.",
  "I will re-read the closing notes you gave in chat, That way I do not rely on memory alone from voice.",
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
    "I hear your voice hint but I still want the line in chat, I will type what I think the next transformation is.",
    "I need to slow down because I rushed the last item, I will read the new prompt twice before I hit send.",
    "I am not confident about notation here, I will mirror the style from your example even if it feels heavy.",
    "I've got brain fog, I'm deciding reorder versus distribute first; I'm sending a dumb guess anyway (roast me after if needed).",
    "I probably mangled the exponent while rewriting and skipped the middle line; I'm typing a salvage bubble next.",
    "My quotient-rule gut reaction may be wrong, I'm dropping a messy attempt before a cleaner redo.",
  ],
  writtenFollowup: [
    "Your last correction makes sense when I reread it, I will apply the same check on the next line before I send.",
    "I see where my chain broke compared to yours, I will redo only from that step downward to save time.",
    "The pattern is clearer now that the numbers changed once, I will try to state the rule in my own words after this exercise.",
    "I understand why my first answer was too fast, I will label intermediate results so you can skim for logic errors.",
    "That explanation on voice plus the line in chat together helped, I will summarize the rule in one sentence after class for myself.",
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
  "That short set after last class, what's the furthest row you cleared before it fought you, and where did it die?",
  "Honest skim on homework: which numbers were autopilot versus where you stared longest?",
  "The sheet was chunked on purpose, so tell me what you finished versus what you skipped.",
  "I'm not grading rn, I'm just diagnosing: which lines typed easy versus needed Google or hints?",
  "Life happens between sessions, partial path still counts if you say where momentum stopped.",
  "Does the wording on those problems feel like what we did live, or did anything read alien?",
  "Print fail / PDF glitch, shout that; otherwise which exercise number ate the clock?",
  "I care less about final digit match than scribbled steps, which middle step felt slippery even if the answer matched?",
  "Late-night fatigue homework happens, flag mistakes you think are tired brain versus skill gap.",
  "Optional stretch line at the bottom, touch it at all? If not, that's totally fine; just note so I don't hallucinate.",
  "Is the file open ok, or are you fighting the platform before content even?",
  "Which proof row on that sheet is strongest, one you'd let me photocopy later as a model?",
  "Did you redo anything after peeking answers? I want to hear the recovery path, not a virgin-ink fantasy.",
  "Did you time yourself anywhere, faster sloppy versus slow clean; which pattern showed up?",
  "One screenshot line from homework, if you had sixty seconds left, which scribble proves where you stalled?",
];

// =============================================================================
// HELPERS, pick + return picked phrases for prompt injection
// =============================================================================

export type PickedPhrases = {
  tutorOpener: string;
  studentOpener: string;
  tutorFramings: string[]; // 3-5 framings, in order
  tutorCorrectReactions: string[]; // 3-4 picked, no repeat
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
  const tutorCorrectReactions = pickN(TUTOR_REACTION_POOL.correct, 4);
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
    `- Tutor after-correct POOL (SKIP when student nails it — paste next drill with no bridge; if needed ONE verbatim pool line, comma-linked, no period at end, never two sentences): ${p.tutorCorrectReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor reactions (OPTIONAL, keep rare, use verbatim if you use one) - wrong / partial: ${p.tutorWrongReactions.map((r) => `"${r}"`).join(", ")}`,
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
];

function expandInLessonAbbreviations(text: string): string {
  let out = text;
  for (const [re, rep] of IN_LESSON_ABBREV) {
    out = out.replace(re, rep);
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

/** Bubbles with pasted work may keep math decimals; prose bridges may not. */
function isLikelyExercisePayload(text: string): boolean {
  return (
    /[=+\-*/()[\]{};]/.test(text) ||
    /\d\.\d/.test(text) ||
    text.length > 160
  );
}

/** Drop fake tutor ping lines; caller should paste next drill instead. */
function isFakeTutorBridgeLine(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.length < 4) return true;
  if (/^ok,?\s*yeah\b/.test(t)) return true;
  if (/^mm,\s/.test(t)) return true;
  if (/moving on\.?$/.test(t)) return true;
  if (/sharp eye on that coefficient/.test(t)) return true;
  if (/aligned with the prompt/.test(t)) return true;
  if (/^yeah,?\s*that'?s the move\b/.test(t)) return true;
  return false;
}

/** Chat prose: no period line-break feel; commas instead of ". Next". */
function normalizeInLessonPeriods(text: string): string {
  let out = text.replace(/\s*\n+\s*/g, " ");

  if (!isLikelyExercisePayload(out)) {
    out = out.replace(/(?<=[a-z])\.\s+([A-Z][a-z])/g, (_, c) => `, ${c.toLowerCase()}`);
    out = out.replace(/(?<=[a-z])\.\s+([A-Z]{2,})/g, ", $1");
  }

  out = out.replace(/^\.+\s*/, "");
  out = out.replace(/(?<![0-9])\.\s*$/g, "");
  out = out.replace(/\s+\.\s+/g, ", ");

  return out.replace(/\s{2,}/g, " ").trim();
}

function postProcessBubble(text: string): string {
  let out = text
    .replace(/\r\n/g, "\n")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/!{2,}/g, ".")
    .trim();

  out = out.replace(/\s*\n+\s*/g, " ");

  out = out.replace(/\s*[—–]\s*/g, ", ");
  out = out.replace(/\s+-\s+/g, ", ");

  out = expandInLessonAbbreviations(out);

  out = out.replace(/\bok\b/gi, "okay");

  out = normalizeInLessonPeriods(out);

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
    let cleaned = postProcessBubble(m.text);
    const compactedBangs = cleaned.replace(/!/g, () => {
      if (!bangSeen) {
        bangSeen = true;
        return "!";
      }
      return ",";
    });
    cleaned = normalizeInLessonPeriods(compactedBangs);
    if (m.role === "teacher" && isFakeTutorBridgeLine(cleaned)) {
      continue;
    }
    if (!cleaned.trim()) continue;
    out.push({ role: m.role, text: cleaned });
  }
  return out.length >= 2 ? out : messages.map((m) => ({ ...m, text: postProcessBubble(m.text) }));
}
