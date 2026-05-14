/**
 * Phrase pools for Preply trial / session-2 chat threads (in-lesson sub-channel).
 *
 * The trial/session-2 chat models the IN-LESSON chat box — the side channel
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
// A. TUTOR_OPENER_POOL — Phase 1, before voice starts
// =============================================================================
const TUTOR_OPENER_POOL: readonly string[] = [
  "Ready when you are — can you hear me ok on your side?",
  "We'll use chat for written bits and mic for chatter; are you hearing me clearly without lag?",
  "I'm sharing my screen for examples in a sec — ping when you actually see that tab.",
  "Super quick sanity check before we burn time: is mic gain ok for you, or still quiet?",
  "Materials are loaded on my end — you're on the same link I sent?",
  "If video or mic needs tweaking, say now; otherwise I'll paste the first drill.",
  "Same desk setup I always teach from — tell me if something sounds distorted on your end?",
  "Camera permission popup is fine off — I just need audio steady on your side.",
  "Tasks will drop in chat for you to type against — nod when you're ready for the first paste.",
  "Grab the notebook beside you if you use one, then ok me here once you're settled.",
  "Whiteboard slide should pop now — thumb up in chat when the title matches what I see?",
  "If you need thirty seconds, that's fine — just ok here when you're ready for question 1.",
  "Heavy symbols stay in chat so we don't clash on mic — cool with that flow?",
  "Voice or typed signals are both fine; I just need one ping so we're actually connected.",
  "Loading slide 1 now — shout if your screen title isn't the same wording.",
];

// =============================================================================
// B. STUDENT_OPENER_POOL — Phase 1 reactions
// =============================================================================
const STUDENT_OPENER_POOL: readonly string[] = [
  "I'm hearing you clearly, and I've got chat ready on the side for whatever you paste",
  "Sound is fine — laptop mic is on, and I've got your lesson tab open already",
  "I'm in from my laptop rn — no echo weirdness yet.",
  "I see the meeting Chrome window, and I'm shuffling notes up next to it",
  "Connection feels steady here — just hit me whenever the first drill comes.",
  "Audio is ok, lol — I'll keep answers typed like you asked.",
  "The share panel shows on my screen, and I can read what's pinned.",
  "I'm logged with muted video on, but I'm here.",
  "Setup is done — I'm staring at chat and waiting for snippet 1.",
  "Dual-tracking voice plus thread is fine — formulas definitely stay typed for me.",
  "The link from earlier loads fine — I'm idle until you send work.",
  "Headphones are on, so ideally there's no bleed-back — tell me if the level's wrong.",
  "Volume is comfortable — I'll spam chat with written answers here",
  "Cam is off rn — I hope that's chill; the audio path is alive though.",
  "Ready on my end — start whenever suits you.",
];

// =============================================================================
// C. TUTOR_FRAMING_POOL — lead-ins before pasted exercise payloads (payload may include newlines).
// =============================================================================
const TUTOR_FRAMING_POOL: Record<FramingHint, readonly string[]> = {
  code: [
    "Here is a short snippet to read in chat.\nSpot what is wrong or missing before you run it mentally.",
    "Next task stays in the editor style you already use.\nPredict the output if this runs as written.",
    "I want to see how you trace control flow.\nWalk through this line by line in chat when you answer.",
    "This one is about fixing a small bug, not rewriting the whole file.\nType the corrected line or block here.",
    "Treat this like a whiteboard line you would copy.\nWhat is the time complexity in big-O terms?",
    "Assume standard Python 3 unless I say otherwise.\nComplete the missing part so the program behaves as described.",
    "Read the block carefully before you answer.\nWhat happens at runtime if we execute exactly this?",
    "Short exercise only, no extra libraries.\nFill in the blank so the data structure behaves as intended.",
    "Same bug muscle different wrapper.\nMinimal patch only paste corrected lines here.",
    "Trace mentally before typing.\nNote stdout shape without running interpreter.",
    "Tiny snippet — deliberate; don't pad.\nWhatever the scenario asks, send only that depth.",
  ],
  math: [
    "We stay with the same skill as the last line, just a new surface form.\nSolve for x and type your final line in chat.",
    "This is a quick arithmetic check before we go deeper.\nSimplify and give the result as one expression or number.",
    "Ratio wording on purpose so you translate into algebra.\nSet up what you need, then answer in chat.",
    "Read every word before you compute.\nWhat is being asked, and what is the value you get?",
    "I will keep symbols in chat so we do not mishear each other.\nEvaluate exactly as written, then send your work.",
    "If you need two bubbles for scratch and answer, that is fine.\nStart from this equation and isolate x.",
    "This one often hides a sign mistake.\nExpand or factor as instructed, then paste the cleaned form.",
    "Picture this as exam-style brevity.\nGive the key step plus the final answer in chat.",
    "Same skeleton uglier constants.\nIsolate whatever variable scenario demands line by line.",
    "Sign discipline again before you simplify.\nExpand carefully then drop cleaned form.",
    "Parallel setup to what we just typed.\nTranslate wording into symbols then solve.",
    "Quick rep keep symbols here so mic stays clean.\nScenario body follows.",
  ],
  language: [
    "I pulled one sentence that needs tightening.\nFix the grammar but keep the meaning the student intended.",
    "Same tense family as what we drilled on voice.\nRewrite the line so the time reference is consistent.",
    "You can answer in one line if it is clean.\nWhich tense fits the blank and why, in a short note?",
    "This is a translation check, not a long essay.\nType the natural equivalent in the target language here.",
    "Read aloud on your side if it helps, then type the fix.\nWhat is wrong with the agreement or word order?",
    "Treat the chat box like an exam answer sheet line.\nComplete the sentence with the best single word or short phrase.",
    "I want a before and after in chat.\nPaste the broken line, then your corrected version on the next line if that is easier.",
    "Keep tone informal if the prompt is informal.\nMatch register, not only grammar rules.",
    "Same tense puzzle different vocabulary.\nFix lightly unless scenario demands rewrite.",
    "One bubble answer ok if grammar lands.\nOtherwise before/after split inside bubble.",
    "Honest micro rewrite — don't lecture yourself.\nJust ship the corrected line the scenario expects.",
  ],
  generic: [
    "We move to a related micro-task so I can see how you think under time pressure.\nAnswer in chat with the same care as the last item.",
    "This one is short but easy to misread.\nState your answer, then one line on why you chose that path.",
    "Same sub-topic as before, different angle.\nGive the result plus any label the prompt asks for.",
    "I will stay quiet on voice while you type.\nUse chat for anything you want me to grade line by line.",
    "If you are unsure, still commit to an attempt.\nWe can correct from a visible mistake faster than from a blank.",
    "Think of this as the next row on a worksheet.\nType the answer you want on the record.",
    "Same drill spine new surface.\nAnswer plus label only if prompt asks.",
    "Another angle same skill cluster.\nCommit visible attempt even if messy.",
    "Ok continuation thread skip recap.\nScenario instructions carry forward.",
  ],
};

// =============================================================================
// D. TUTOR_REACTION_POOL — after student answer (typed chat, two lines)
// Avoid praise-lexicon spikes (rule A1): no "perfect", "great", "nice", "good"... — casual bridges OK with standard grammar (capital I, clauses).
// =============================================================================
const TUTOR_REACTION_POOL = {
  correct: [
    "Yeah, that works.\nNext paste below — same hinge, uglier surface.",
    "Ok, cool — the line lands.\nSkip the mic essay; I'm grabbing the variant.",
    "Cool, that's closed enough for this stem.\nI'll queue a harder cousin in the next bubble.",
    "Ok, yeah — the chain is readable.\nKeep the same discipline when coefficients shuffle.",
    "Mm, that's aligned with the prompt.\nMoving on.",
    "Sharp eye on that coefficient squeeze.\nKeep that paranoia on the next line.",
    "Recovery typed cleaner than the first pass.\nRoll forward.",
    "Yeah, that's the move I wanted coded here.\nSurface swap incoming.",
    "Ok — finite verbal fluff.\nNext drill stretches the same spine.",
    "That closes what I asked.\nPaste follows once you're settled.",
    "Typed path saves us arguing on mic.\nSymbols stay here for the next question.",
    "Consistent handling versus your earlier slip.\nHold that pace.",
    "Yeah, I buy that algebra chain.\nVariant queued.",
    "Ok, drift handled.\nNext prompt incoming.",
  ],
  wrong: [
    "I am not convinced the last line follows from the step before it.\nPause on voice if you want, then send a revised attempt in chat.",
    "Something in the middle of your work does not line up with the prompt.\nRead the question again and post one corrected chain.",
    "The magnitude is in the right neighborhood but the justification skips a case.\nTry once more without deleting your first attempt.",
    "You reached an answer, but it does not satisfy the original condition.\nCheck the wording and type a second try below.",
    "I think a small algebra slip happened after your first correct move.\nRe-expand or re-distribute slowly and paste the new line.",
    "The direction of your reasoning makes sense early, then it drifts.\nIsolate where it turns and fix from that point only.",
    "Compare your final line to what the problem asked for specifically.\nThey should match not only in number but in form if form matters.",
    "You are close enough that one more careful pass should land it.\nDo not erase everything, adjust the weak link only.",
    "I see two different stories in your scratch and your final line.\nAlign them so the story is one continuous chain.",
    "This is the kind of mistake people make when they hurry in chat.\nTake a breath, redo the critical step, send when ready.",
    "The error is local, not a sign you forgot the whole topic.\nRe-read the term that couples two parts of the expression.",
    "Not there yet, but the attempt is useful for diagnosis.\nVoice can cover intuition, chat should show the corrected algebra next.",
  ],
} as const;

// =============================================================================
// E. TUTOR_CLOSING_POOL — references {weakness} placeholder
// =============================================================================
const TUTOR_CLOSING_POOL: readonly string[] = [
  "Yeah, solid push today — typed lanes helped.\nNext slot tilts harder into {weakness} until it feels boring.",
  "We made solid progress today.\nNext session I want to spend extra minutes on {weakness} because that is still the fragile link.",
  "Yeah — the honest chat trail saves me from rehash on mic.\nBetween lessons, tiny reps around {weakness} beat one cram night.",
  "I will plan the opening of our next meeting around {weakness}.\nSend a photo of any attempt that stalls so I can see the exact line.",
  "Voice covered the big picture today.\nNext time we tighten {weakness} with a few targeted reps at the start.",
  "Keep everything you typed today in one doc if you can.\nWe will circle {weakness} first thing when we reconnect.",
  "Homework is light on purpose.\nThree problems that stress {weakness} are enough before I see you again.",
  "I am noting {weakness} as the priority thread for us.\nWe will return to it before we widen to new topics.",
  "You solved several lines cleanly.\nThe remaining gap is mostly {weakness}, and we will drill that calmly next class.",
  "If you only have twenty minutes this week, spend them on {weakness}.\nShort frequent practice beats one long cram before the next lesson.",
  "I will email a tiny worksheet after this call.\nHalf of it is plain review, half pushes {weakness} one notch.",
  "No need to preview far ahead.\nStability on {weakness} matters more than rushing new headings right now.",
  "When you review, read your own chat transcript first.\nUnderline where {weakness} showed up so we can talk from the same lines.",
  "Next session starts with a warm-up you already know.\nThen we pivot quickly into {weakness} before fatigue sets in.",
  "I liked how honest you were about what felt shaky.\nWe will keep {weakness} visible on the plan until it feels boringly easy.",
  "Save one sticky question about {weakness} for the top of next lesson.\nWe will clear it before moving to new material.",
  "I will adjust difficulty based on what I saw today.\nExpect {weakness} to reappear in milder forms at first, then faster.",
  "If anything in {weakness} still feels fuzzy after practice, flag the exact step.\nWe fix steps, not vague worry.",
  "Treat {weakness} like a muscle you load a little each day.\nNext class we add weight only if the form stays clean.",
];

// =============================================================================
// F. STUDENT_CLOSING_POOL
// =============================================================================
const STUDENT_CLOSING_POOL: readonly string[] = [
  "Ok yeah — I'll rerun messy rows tonight.\nSame worksheet lane until the mixed-sign column stops spooking me.",
  "Thank you for the clear structure today.\nI will work through the items you mentioned before we meet again.",
  "Yeah, pacing helped tbh.\nI'll skim what I typed later and circle wherever brain fog showed.",
  "That last block finally clicked for me.\nI will redo two similar problems from the sheet so it sticks.",
  "Thanks for staying patient while I corrected mistakes.\nI will send a short message if homework stalls on one line.",
  "I liked having the symbols written where I can see them.\nI will keep using chat that way between sessions too.",
  "I will block thirty minutes tomorrow for practice.\nFocus will be the area you flagged at the end.",
  "I will print the chat transcript when possible.\nHaving the steps on paper helps me slower than typing live.",
  "Thank you for the concrete next steps.\nI will try not to skip the middle algebra when I practice alone.",
  "I will follow the order you suggested on the worksheet.\nIf one number still confuses me I will circle it for next time.",
  "I feel clearer on what to drill.\nI will message before class only if the platform file will not open.",
  "Thanks for the feedback on my written work.\nI will compare my wrong attempt to your model line side by side.",
  "I will treat the homework as non-optional this week.\nIf work gets heavy I will still do the shortest subset you named.",
  "I appreciate the time.\nI will show up next session with the practice page filled as far as I could get.",
  "I will re-read the closing notes you gave in chat.\nThat way I do not rely on memory alone from voice.",
  "Thank you.\nI will prepare one specific question about the hardest line so we do not waste the opening minutes.",
];

// =============================================================================
// G. STUDENT_REACTION_POOL — mid-thread reactions between cycles
// =============================================================================
const STUDENT_REACTION_POOL = {
  thinking: [
    "I need a moment to line up the steps in my head.\nI will type the attempt in the next bubble so it is not half missing.",
    "I am unsure which rule applies first here.\nI will write both options and cross one out after I check units.",
    "The wording of the prompt is what trips me up.\nI will reread it slowly then answer in one clean line.",
    "I think I see two different paths.\nI will try the simpler one first unless you want the formal proof style.",
    "My scratch on paper does not match what I typed yet.\nGive me one minute to copy the consistent version here.",
    "I am stuck between two numbers that are close.\nI will show the calculation that splits them so you can see where I branch.",
    "I want to answer but I do not trust my sign yet.\nI will post the expression before I simplify so the error is visible if it is there.",
    "This is the same mistake family as last week for me.\nI will say which step I fear and then still submit an attempt.",
    "I am translating the story problem into symbols first.\nIf my variable names look odd, tell me and I will rename before solving.",
    "I hear your voice hint but I still want the line in chat.\nI will type what I think the next transformation is.",
    "I need to slow down because I rushed the last item.\nI will read the new prompt twice before I hit send.",
    "I am not confident about notation here.\nI will mirror the style from your example even if it feels heavy.",
    "I've got brain fog — I'm deciding reorder versus distribute first; I'm sending a dumb guess anyway (roast me after if needed).",
    "I probably mangled the exponent while rewriting and skipped the middle line; I'm typing a salvage bubble next.",
    "My quotient-rule gut reaction may be wrong — I'm dropping a messy attempt before a cleaner redo.",
  ],
  writtenFollowup: [
    "Your last correction makes sense when I reread it.\nI will apply the same check on the next line before I send.",
    "I see where my chain broke compared to yours.\nI will redo only from that step downward to save time.",
    "The pattern is clearer now that the numbers changed once.\nI will try to state the rule in my own words after this exercise.",
    "I understand why my first answer was too fast.\nI will label intermediate results so you can skim for logic errors.",
    "That explanation on voice plus the line in chat together helped.\nI will summarize the rule in one sentence after class for myself.",
    "I was mixing two definitions before.\nI will keep them in two separate bullets in my notes tonight.",
    "I think I confused necessary and sufficient conditions here.\nI will rewrite the implication arrow on paper then type the clean version.",
    "The diagram you described matches what I drew.\nI will upload or describe angles next time if chat is not enough.",
    "I appreciate you not spoiling the full path immediately.\nI learn more when I repair my own line with a small nudge.",
    "I will treat the next prompt like an exam line.\nFull sentence answer where language matters, symbols only where math matters.",
    "I want to confirm I should keep intermediate fractions unsimplified.\nI will note your preference at the top of my sheet.",
    "Your framing before the task helped me not misread it.\nI will wait for that style of lead-in on harder items too.",
  ],
} as const;

// =============================================================================
// SESSION 2 — homework opener variants (Phase 1 only differs from trial)
// 18 variants. Random pick gives ~5.5% chance of identical phrasing across any
// 2 threads — well below the previous 7-item pool's 14%.
// =============================================================================
const TUTOR_HOMEWORK_OPENERS: readonly string[] = [
  "That short set after last class — what's the furthest row you cleared before it fought you, and where did it die?",
  "Honest skim on homework: which numbers were autopilot versus where you stared longest?",
  "The sheet was chunked on purpose, lol — what did you finish versus intentionally bail on?",
  "I'm not grading rn — I'm just diagnosing: which lines typed easy versus needed Google or hints?",
  "Life happens between sessions — partial path still counts if you say where momentum stopped.",
  "Does the wording on those problems feel like what we did live, or did anything read alien?",
  "Print fail / PDF glitch — shout that; otherwise which exercise number ate the clock?",
  "I care less about final digit match than scribbled steps — which middle step felt slippery even if the answer matched?",
  "Late-night fatigue homework happens — flag mistakes you think are tired brain versus skill gap.",
  "Optional stretch line at the bottom — touch it at all? If not, that's totally fine; just note so I don't hallucinate.",
  "Is the file open ok, or are you fighting the platform before content even?",
  "Which proof row on that sheet is strongest — one you'd let me photocopy later as a model?",
  "Did you redo anything after peeking answers? I want to hear the recovery path, not a virgin-ink fantasy.",
  "Did you time yourself anywhere — faster sloppy versus slow clean; which pattern showed up?",
  "One screenshot line from homework — if you had sixty seconds left, which scribble proves where you stalled?",
];

// =============================================================================
// HELPERS — pick + return picked phrases for prompt injection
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
  // chooses which framing fits each exercise — sequential mapping caused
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
    "PRE-PICKED PHRASES — use each VERBATIM in the matching slot. Do NOT paraphrase or translate.",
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
    `- Tutor after-correct POOL (normally SKIP entirely when student nails it - paste next drill instead; when bridging use ONE verbatim casual ping max ~2 clauses — pool mixes lowercase fragments AVOIDING A1 banned praise words): ${p.tutorCorrectReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor reactions (OPTIONAL, keep rare, use verbatim if you use one) - wrong / partial: ${p.tutorWrongReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Student mid-thread POOL lines (never required - use AT MOST ONCE whole thread verbatim, ONLY about confusion on CURRENT exercise payload, NEVER small talk/life pings; commas ok, forbid "sentence.\nsentence."): ${p.studentReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor closing (Phase 3, second-to-last bubble): "${p.tutorClosing}"`,
    `- Student closing (Phase 3, last bubble): "${p.studentClosing}"`,
  );
  return lines.join("\n");
}

// =============================================================================
// POST-PROCESSING — defense layer applied to every bubble before return
// =============================================================================

/**
 * Per-bubble cleanup: em dash, smart quotes, multi-bang collapse.
 * Whitespace trim is intentional — leading/trailing whitespace is never load-bearing.
 */
function postProcessBubble(text: string): string {
  return text
    .replace(/—/g, "-") // em dash → hyphen (#1 AI fingerprint)
    .replace(/–/g, "-") // en dash → hyphen
    .replace(/[‘’]/g, "'") // smart single quotes → straight
    .replace(/[“”]/g, '"') // smart double quotes → straight
    .replace(/!{2,}/g, ".") // !! / !!! → .
    .replace(/[ \t]+\n/g, "\n") // trailing whitespace before newlines
    .trim();
}

/**
 * Thread-level cleanup: cap total "!" across all bubbles to ≤ 1. If the model
 * emits multiple, keep the FIRST one and replace the rest with ".".
 */
export function postProcessThread(
  messages: { role: "teacher" | "student"; text: string }[],
): { role: "teacher" | "student"; text: string }[] {
  let bangSeen = false;
  return messages.map((m) => {
    const cleaned = postProcessBubble(m.text);
    const compactedBangs = cleaned.replace(/!/g, () => {
      if (!bangSeen) {
        bangSeen = true;
        return "!";
      }
      return ".";
    });
    return { role: m.role, text: compactedBangs };
  });
}
