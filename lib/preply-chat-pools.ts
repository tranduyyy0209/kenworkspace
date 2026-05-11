/**
 * Phrase pools for Preply trial / session-2 chat threads (in-lesson sub-channel).
 *
 * The trial/session-2 chat models the IN-LESSON chat box — the side channel
 * that runs alongside the voice call. Voice handles greetings, intro, goal
 * discussion, long explanation. Chat is still typed: formulas, code, plus
 * two-line written logistics, reactions, and framings (verbatim from pools).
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
 * Empirically calibrated: 2 cycles minimum × 4 bubbles + wrong-answer retry +
 * phase 1 + phase 3 = 14-17 for languages/theory; 3 cycles for stem/code adds
 * another ~5 bubbles.
 */
export const BUBBLE_RANGE: Record<SubjectGroup, [number, number]> = {
  languages: [10, 19],
  stem_formula: [14, 23],
  code: [16, 23],
  theory: [10, 21],
};

export function bubbleRangeFor(
  group: SubjectGroup,
  isSession2: boolean,
): [number, number] {
  const [lo, hi] = BUBBLE_RANGE[group];
  return isSession2 ? [lo + 1, hi + 2] : [lo, hi];
}

/**
 * Number of exercises to pick per thread, by subject group. Languages/theory
 * threads run 2 cycles to stay within the 8-13 / 8-12 caps. STEM/code run 3
 * cycles to fit the 12-18 / 14-20 caps. Each cycle = ~4 bubbles, so this is
 * the primary lever for bubble count.
 */
export const EXERCISE_COUNT: Record<SubjectGroup, number> = {
  languages: 2,
  stem_formula: 3,
  code: 3,
  theory: 2,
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
  "I am ready to start whenever you are.\nCan you hear me clearly on your side?",
  "We will use chat for written tasks and voice for discussion.\nAre you able to hear me without lag?",
  "I will share my screen in a moment for the examples.\nTell me when you can see the tab.",
  "Before we dive in, quick check on logistics.\nIs your microphone picking you up the way you want?",
  "I have the lesson materials open on my side.\nCan you confirm you joined through the same link I sent?",
  "Let me know if the video or audio needs a quick adjustment.\nOtherwise we can begin with the first written prompt.",
  "I am starting the call from my usual setup.\nPlease tell me if anything sounds distorted on your end.",
  "If the platform asks for camera permission, you can keep video off.\nI only need to know that audio is stable for you.",
  "I will paste short tasks into chat so you can answer there.\nAre you ready for me to send the first one?",
  "Take a second to open your notebook if you use one.\nWhen you are set, reply here and we will start.",
  "I am sharing the whiteboard now.\nConfirm in chat when it appears for you.",
  "If you need a moment to settle in, that is fine.\nReply when you are ready to move to the first exercise.",
  "I will keep chat for numbers and symbols so we do not talk over each other.\nDoes that plan work on your side?",
  "Audio check only: say something if you prefer voice, or type here if that is easier.\nEither way I need a quick signal that we are connected.",
  "I am loading the first slide now.\nTell me when your screen shows the same title I see.",
];

// =============================================================================
// B. STUDENT_OPENER_POOL — Phase 1 reactions
// =============================================================================
const STUDENT_OPENER_POOL: readonly string[] = [
  "I can hear you without cutting out.\nI am ready to follow along in chat.",
  "Audio sounds clear on my side.\nI have the lesson link open in my browser.",
  "I just joined from my laptop.\nMicrophone is on and I can hear you normally.",
  "I can see the meeting window.\nGive me one moment while I open my notes next to it.",
  "Connection looks stable from here.\nI am ready when you want to send the first task.",
  "I hear you fine.\nI will type answers in chat the way you asked.",
  "Screen share is visible on my end.\nI can read the text you put in the shared tab.",
  "I am logged in and seated.\nNo echo on my side so far.",
  "I finished getting set up.\nReady for you to share whatever you need me to look at.",
  "I can follow both voice and chat.\nPrefer chat for anything with symbols on my side.",
  "I opened the link you sent earlier.\nEverything loads and I am waiting for the first prompt.",
  "I am using headphones so there should not be feedback.\nLet me know if you want me to adjust volume.",
  "I can hear you at a comfortable level.\nI will answer written questions in this thread.",
  "Video is off but audio is working.\nThat is okay for how I study if it is okay for you.",
  "I am ready on my side.\nYou can start whenever it fits your flow.",
];

// =============================================================================
// C. TUTOR_FRAMING_POOL — two-line written lead-ins before content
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
  ],
  generic: [
    "We move to a related micro-task so I can see how you think under time pressure.\nAnswer in chat with the same care as the last item.",
    "This one is short but easy to misread.\nState your answer, then one line on why you chose that path.",
    "Same sub-topic as before, different angle.\nGive the result plus any label the prompt asks for.",
    "I will stay quiet on voice while you type.\nUse chat for anything you want me to grade line by line.",
    "If you are unsure, still commit to an attempt.\nWe can correct from a visible mistake faster than from a blank.",
    "Think of this as the next row on a worksheet.\nType the answer you want on the record.",
  ],
};

// =============================================================================
// D. TUTOR_REACTION_POOL — after student answer (typed chat, two lines)
// Avoid praise-lexicon spikes (rule A1): no "perfect", "great", "exactly", etc.
// =============================================================================
const TUTOR_REACTION_POOL = {
  correct: [
    "The result you typed matches what I expected for this prompt.\nWe can use the same method on the next question.",
    "Your line of working is consistent here.\nKeep that same habit when the numbers change.",
    "That answer closes the task as stated.\nI will send another item that stretches the same skill a little.",
    "I see the reasoning you used and it lines up.\nWhen you are ready, scroll for the next prompt I paste.",
    "This is the right idea for the form I gave you.\nNext one will look different on the surface but test the same move.",
    "You handled the constraint I hid in the wording.\nStay that careful on the sign in the following exercise.",
    "The structure of your response is what I was checking.\nWe can move forward without redoing this type.",
    "Your typed work saves us time on voice.\nI will stay in chat for the symbols on the next line.",
    "That matches the standard form I wanted.\nTry not to rush the middle step when we increase difficulty.",
    "You applied the rule correctly in this instance.\nI will queue a variant so you get repetition without boredom.",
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
  "We made solid progress today.\nNext session I want to spend extra minutes on {weakness} because that is still the fragile link.",
  "Your effort showed in chat.\nBetween lessons, try a short set focused on {weakness} so we do not lose momentum.",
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
  "Thank you for the clear structure today.\nI will work through the items you mentioned before we meet again.",
  "I appreciate you pacing the tasks in chat.\nI will review my own lines tonight and note where I hesitated.",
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
  "I left you a short practice set after last lesson.\nHow far did you get, and was any number still confusing when you stopped?",
  "Before we add new material, I want a honest read on homework.\nWhich items were quick, and where did you spend most of your time?",
  "The sheet from last time was meant to be doable in small chunks.\nTell me what you finished and what you skipped on purpose.",
  "Homework is mainly for diagnosis, not for grades.\nReply with which lines felt automatic and which needed lookup.",
  "I know schedules shift between classes.\nEven a partial attempt is useful if you tell me where it stopped.",
  "Did the practice problems match what you expected from class?\nMention any wording that felt different from what we did live.",
  "If you could not print the file, say so here.\nOtherwise describe which exercise number blocked you longest.",
  "I am less interested in a perfect score than in seeing your written path.\nWhich step felt shaky even if the final answer matched?",
  "Some students do homework late at night when tired.\nIf that was you, note which mistakes you think are fatigue versus concept.",
  "Did you try the optional challenge line?\nIf not, no problem, just tell me so I do not assume you saw it.",
  "Any technical trouble opening the PDF or link?\nIf the content itself was the issue, name the page or heading.",
  "I want to reuse your strongest solution as a model later.\nPoint me to the problem you are proudest of from the set.",
  "If you redid a line after checking an answer key, say that.\nI care how you recovered, not only the ink on the first pass.",
  "Did you time yourself on any item?\nIf speed was fine but accuracy dropped, we adjust differently than the reverse.",
  "Last question on homework status.\nWhat single line should I photograph from your work if we only have one minute?",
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
    ...pickN(STUDENT_REACTION_POOL.thinking, 2),
    ...pickN(STUDENT_REACTION_POOL.writtenFollowup, 2),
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
    `- Tutor reactions (OPTIONAL, keep rare, use verbatim if you use one) - correct: ${p.tutorCorrectReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Tutor reactions (OPTIONAL, keep rare, use verbatim if you use one) - wrong / partial: ${p.tutorWrongReactions.map((r) => `"${r}"`).join(", ")}`,
    `- Student mid-thread messages (optional between exercises, verbatim, each two lines): ${p.studentReactions.map((r) => `"${r}"`).join(", ")}`,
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
