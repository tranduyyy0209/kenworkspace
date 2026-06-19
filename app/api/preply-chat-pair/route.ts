import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import { z } from "zod";
import {
  SUBJECT_VALUES,
  SUBJECT_LABELS,
  buildTrialScenario,
  buildSession2Scenario,
  trialScenarioCard,
  session2ScenarioCard,
  type Subject,
  type TrialScenario,
  type Session2Scenario,
} from "@/lib/preply-chat-scenario";
import {
  loadPreplyContentRegistry,
  mergeExcludeHashes,
  registerPreplyContentUsage,
} from "@/lib/dolphin/preply-content-registry";
import {
  pickUniqueCatalogOutreachContent,
  pickUniquePretrialPairContent,
  PreplyContentPoolExhaustedError,
} from "@/lib/preply-unique-pick";
import {
  bubbleRangeFor,
  SUBJECT_GROUP,
  pickPhrases,
  renderPhraseConstraints,
  postProcessThread,
} from "@/lib/preply-chat-pools";
import {
  buildLessonTimeline,
  type LessonShape,
} from "@/lib/dolphin/preply-in-lesson-timeline";
import { buildLessonVoiceScript } from "@/lib/preply-lesson-voice-script";

const KIND_VALUES = ["pretrial_pair", "trial", "session2"] as const;
type Kind = (typeof KIND_VALUES)[number];

const requestSchema = z.object({
  kind: z.enum(KIND_VALUES),
  subject: z.enum(SUBJECT_VALUES),
  session2DurationSec: z
    .union([z.literal(50 * 60), z.literal(110 * 60)])
    .optional(),
  /** Client-side recent pre-trial fingerprints to avoid repeating too soon. */
  pretrialExcludeHashes: z
    .array(z.string().regex(/^[a-z0-9]{1,48}$/))
    .max(80)
    .optional(),
  catalogExcludeHashes: z
    .array(z.string().regex(/^[a-z0-9]{1,48}$/))
    .max(80)
    .optional(),
  /** UI context only for pretrial_pair (optional; server may use later). */
  lessonLengthMode: z
    .enum(["trial_25", "session_50", "session_110"])
    .optional(),
});

const messageSchema = z.object({
  role: z.enum(["teacher", "student"]),
  text: z.string().min(1),
  atSec: z.number().int().nonnegative().optional(),
});

const resultSchema = z.object({
  messages: z.array(messageSchema).min(2),
});

type TimedMessage = z.infer<typeof messageSchema>;

/**
 * Add a plausible in-lesson timeline to each bubble so the UI can show when
 * you would type it during a call.
 *
 * Trial duration: 25 minutes (1500s), per user requirement.
 */
function addTimeline(kind: Kind, messages: TimedMessage[]): {
  durationSec?: number;
  messages: TimedMessage[];
  voiceSegments?: ReturnType<typeof buildLessonVoiceScript>;
} {
  if (kind === "pretrial_pair") {
    return { messages };
  }

  const durationSec = kind === "trial" ? 25 * 60 : 50 * 60;
  const shape: LessonShape = kind === "trial" ? "trial" : "session2";
  const timed = buildLessonTimeline(messages, durationSec, shape);
  return {
    durationSec,
    messages: timed,
    voiceSegments: buildLessonVoiceScript(timed, durationSec),
  };
}

function addTimelineWithDuration(
  kind: Kind,
  messages: TimedMessage[],
  durationSecOverride?: number,
): {
  durationSec?: number;
  messages: TimedMessage[];
  voiceSegments?: ReturnType<typeof buildLessonVoiceScript>;
} {
  if (kind === "pretrial_pair") return { messages };
  const durationSec =
    durationSecOverride ?? (kind === "trial" ? 25 * 60 : 50 * 60);
  const shape: LessonShape = kind === "trial" ? "trial" : "session2";
  const timed = buildLessonTimeline(messages, durationSec, shape);
  return {
    durationSec,
    messages: timed,
    voiceSegments: buildLessonVoiceScript(timed, durationSec),
  };
}

// =============================================================================
// CHANNEL MENTAL MODEL — applies to trial + session2
// =============================================================================

const CHANNEL_MENTAL_MODEL = `CHANNEL MENTAL MODEL — read carefully before generating.

This chat is the IN-LESSON chat box that runs ALONGSIDE a voice call. Voice is the primary channel. Chat is still TYPED text, so it should read like people writing messages, not like spoken backchannels transcribed into one word.

Voice (NOT in this thread): greetings, self-introduction, goal discussion, multi-paragraph explanation, encouragement, long transitions, detailed Q&A.

Chat (THIS thread): typed side channel for notes and exercises only.
- PRIMARY use: **applied work** pasted here — exercise stem plus problem body; student replies with steps, rewritten lines, or answers. Keep tutor lines short: task plus numbers, not spoken classroom asides.
- Technical terms / spelling / URLs remain fine inline.
- language subjects: long enough faulty text or multi-clause prompts the student revises against explicit constraints typed in same bubble.

- MOST bubbles (>~65% in PHASE 2) must clearly be drills or substantive student answers thereto — thin logistics or tutor attaboys are rare.
- Conversational bubbles are rare (open/close plus maybe one logistics line). Lesson chat biased toward drills; mundane "homework ok / network ok?" style pings are unrealistic here - assume that lived on mic, not typed.
- Avoid long evaluator monologues — but **developed task wording** counts as instructional density, not "feedback paragraph".
- Pure artifact bubbles MAY be very short: a single number, one equation line, or one code line.
- Closings reference the student's weak topic (pre-picked phrases stay verbatim).

Chat is NOT for:
- tutor self-introduction (name, years, focus, what trial covers) - voice
- student self-introduction (name, job, why learning) - voice
- goal/scope discussion - voice
- Essay-length lecturer monologue in tutor chat is still forbidden; instead pack **applied** task wording (longer clauses are OK if they encode a concrete exercise).

Avoid stacks of 5+ tutor prose-only bubbles. Drill bubbles dominate; stray prose stays short.`;

const SHARED_REALISM = `REALISM RULES.

A. FEEDBACK DISCIPLINE
A1. Ban tutor **paragraph** praise and AI-tutor tics: "perfect", "excellent", "well done", "awesome", "amazing", "exactly" (standalone feedback), "that's right", "spot on", "precisely", "nicely done", "lovely", "great job". **ALLOWED**: ultra-short micro nudges from PRE-PICKED pool only (1-4 words, e.g. "good", "almost", "try again") — at most 2 per whole thread.

A1b. **"Exactly" regime - tutor MUST NOT use "exactly" / "that's exactly" / "precisely" / "spot on" as shorthand agreement** — even absent from praise list they'd read as fake AI-tutor tic. Allowed exception ONLY inside unavoidable technical wording (e.g. "evaluate exactly as written", "exactly-once semantics") nested in an exercise phrase, NOT as tutor reaction filler.
A2. After a **correct** student answer, usually paste the **next exercise immediately**. Optionally ONE micro nudge from the pre-picked pool (entire bubble, verbatim), then the next drill. NEVER long coaching bridges ("drift handled", "variant queued", "rolling forward").
A3. After a WRONG answer, do NOT immediately give the answer. Either ask ONE short guiding question or request a second attempt. Any explanation is spoken on mic, not typed.
A4. At least once, leave a topic half-resolved: "we'll come back to that" / "ok we'll drill this next time" - but tied to the closing topic.
A5. NEVER type a prose hint or partial explanation. Bubbles like "remember you need to track prev, curr, and next..." or "the trick here is..." are FORBIDDEN. Voice covers all explanation. Chat shows framings + exercise payloads, student attempts, rare thin tutor bridges, closing pair - not faux-texting filler.

B. STUDENT VOICE
B1. For conversational student bubbles (everything except bare answer lines, bare steps, or pasted exercises): typed English should feel like real chat but stay **grammatical** and **formal enough for a tutor**: always **capital I**, always **explicit subject + finite verb** (write "I did it but I am unsure about #3", NEVER bare "did it but..."). Prefer ONE continuous message using commas / "and" where it stays readable.
B2. PUNCTUATION - CONVERSATIONAL BUBBLES ONLY: Within ONE bubble, join clauses with **commas**, not a second sentence ending in "." (bad: "15% of 80 means 0.15 times 80. So 0.15 × 80 = 12." good: "15% of 80 means 0.15 times 80, so 0.15 × 80 = 12"). Never stack "Line one. Line two." in one bubble.
B3. Student avoids polished exam-register jargon when the scenario marks them as weaker, but they still TYPE like a person in chat, not like muttering "got it" on mic.
B4. Prefer **developed student answers** when reasoning/debug drills demand visibility — commas ok — while honoring section **K4** (often bare minimal replies when mechanics allow). Wrong-attempt explanations should read like scratch streamed into chat — one extended breath beats three micro fragments. Keep **capital I** and clear subjects in any English prose (not inside pasted code).
B5. **SHORT ANSWERS FOR DRILLS**: For vocabulary, tone marks, fill-in-blank, minimal pairs, or "pick one word" tasks, the student usually types **only the answer** ("bánh", "cảm ơn", "bàn", one rewritten line). Do NOT append "because X means Y" unless the tutor explicitly asked why. At least **half** of student drill replies in PHASE 2 should be under 12 words.

C. TUTOR VOICE
C1. Tutor conversational bubbles remain rare — exercise framings usually carry scenario tint plus measurable ask, but section **K** requires **mixed length** across PHASE 2 (compact fragments sometimes; chunky prompts other times — never uniformly maximal preamble every cycle). Newline before raw problem body stays fine.

C2. Lead-in wording can run long IF it stays task-specific; pasted code/math/sentence payloads follow on their own lines when that keeps the bubble readable without splitting into meaningless micro-bubbles.

C3. Tutor keeps interpretive sermon on mic; chat still avoids multi-paragraph essay — dense task statements are GOOD, fluff reactions are BAD.

C4. **PLAIN WORKSHEET TUTOR**, not coaching screenplay: type like a real teacher posting the next problem. FORBIDDEN tutor register: "variant queued", "rolling forward", "Honest micro rewrite", "Exam answer sheet style", "ship the corrected line", "no self lecture", "minimal pair:" as rubric preamble, prompt-engineering meta. Prefer blunt classroom lines ("Please rewrite this.", "Which one means cake?", "Add the tone marks:") then the exercise inline.
C5. Tutor exercise lead-ins are **short questions or imperatives**, not LLM instructions to an imaginary student model.

D. RHYTHM
D1. Phase 2 should be MOSTLY tutor task -> student attempt -> tutor task chains. Skip extra social ping-pong entirely.
D2. Same person sends 2-3 consecutive bubbles is FINE when pasting exercises or iterative attempts.
D3. The thread should READ like pasted lesson work during a voice call - heavy on drills, thin on texting-style life updates.

D4. FORBIDDEN as an entire bubble or as the only content (these are spoken backchannels, not typed lesson chat): "k", "kk", "got it", "yep", "nah", "uh-huh", "mm-hm", "u good?", "mic on", "how is your connection", "homework finished?", "did you do the homework", "did you prepare", "thx" alone, "ty" alone, "👍" alone, "hmm" alone, "ok ok" alone.

E. CONTENT REALISM
E1. Exercises typed-into-chat, not textbook-formatted.
E2. Every field in the scenario card belongs to ONE sub-domain. Stay locked in that sub-domain - no off-topic exercises.
E3. The closing remark references the sub-domain's closing topic, NOT generic encouragement.
E4. PHASE 2: **majority of bubbles** carry applied tasks or substantive student replies — affirmation / logistics stay edge cases.

F. ENDING
F1. End mid-flow with a content-tied short closing pair (the pre-picked closing phrases).
F2. NEVER end with "Looking forward to...", "Talk soon", "See you next time!", or any "!" in the last 3 bubbles.

G. PUNCTUATION + CAPITALIZATION
G1. Total "!" across thread: <= 1. Most threads ZERO.
G2. Total emoji: 0-2. Allowed: 😊 🙏 👍 😅. Banned: 🎉 ✨ 💪 🚀 🔥 ❤️.
G3. NEVER use em dash, en dash, semicolon, or hyphen anywhere in conversational prose (forbidden: "now - shout", "step; next step", "open-minded" → write "open minded" or rephrase). NEVER use spaced hyphen as a clause break. Use comma or "and" instead. Unary minus in math like 3(x-2) is fine when glued to symbols with no spaces.
G4. **Capital I** always for the English first-person pronoun. Normal sentence-case: capitalize the first word of each sentence and after a period, question mark, or exclamation point when the next segment is a new sentence. Keep proper nouns capitalized: weekdays, languages, country/city names, people's names, brand names. Inside pasted **code or math**, follow source conventions (loop indices such as i in Python snippets stay lowercase).
G5. Conversational prose in chat: prioritize exercise-adjacent content; mundane health-of-connection or homework-wellness pings belong on voice only, almost never typed in this thread.

G6. LENGTH BIAS: prefer **developed** wording for MOST tutor task bubbles and student answer bubbles — but section K requires deliberate **verbosity variance** (some genuinely minimal student replies allowed even when longer replies exist elsewhere).

G8. **ONE LINE PER BUBBLE**: never put newline characters inside a message. One bubble is one continuous line (a long single sentence is fine). Paste exercise bodies inline; separate steps with commas only, never semicolons, not line breaks.

G12. **NOT SPOKEN VOICE IN CHAT**: Do not type mic jokes, classroom asides, or meta about the channel ("in chat", "paste into chat", "show steps in chat", "this chat box", "We fix steps, not vague worry"). Humor and long spoken transitions stay on voice. Typed tutor lines = exercise stem + problem; typed student lines = work + short status, concise.

G9. **NO ABBREVIATIONS** in conversational prose: write full words (okay not ok, you not u, minutes not mins, because not bc). Code variable names stay as written.

G10. **EXERCISE-FIRST**: well over 70% of PHASE 2 bubbles must be pasted drills, equations, code snippets, or substantive student workings. Phase 1 openers stay brief logistics only (no screen-share slide loading chatter); jump to the first exercise quickly.

G11. **NO PERIOD PADDING**: never start or end a message with ".". Do not stack two short sentences as "Line one.\nLine two." or "Line one. Line two." — use one comma-linked line instead. After a correct student answer, either paste the next exercise immediately OR use one micro nudge from the pre-picked pool (max 4 words), never a coaching paragraph.

H. FORBIDDEN PHRASES + BENCHMARK STEMS
- "Looking forward to..."
- "Let's nail this" / "let's nail" (any variant) / "you got this" / "we got this" / "you're doing great"
- "fun and engaging" / "structured but flexible"
- "Absolutely!" / "Definitely!" as standalone replies
- "feel free to" / "kindly"
- "common area to work on" / "that's a common one"
- tutor standalone "Exactly" / "that's exactly right" / "precisely" / "spot on" as feedback (technical exercise phrases MAY contain "exactly" only when unavoidable per A1b)
- tutor imperative stems that sound like exam-rubric copypasta: pairing **"clearly"** with **"applying/applying the [named rule]"** in one clause (e.g. "rewrite applying the chain rule clearly") — prefer informal chore verbs ("chain this", "derive whats below", "messy scratch ok just land clean final line")
- coaching/cinematic tutor bridges (section C4): "variant queued", "rolling forward", "drift handled", "readable chain", "quick rep", "same skeleton", "uglier constants", "recovery typed cleaner", "I buy that algebra chain", "Honest micro rewrite", "Exam answer sheet style", "ship the corrected line", "no self lecture"

I. PRE-PICKED PHRASES
You will receive a PRE-PICKED PHRASES block in the user prompt. Use those phrases VERBATIM in their assigned slots. The whole point is to lock surface form so threads don't repeat across runs - paraphrasing them defeats the purpose.

K. BEHAVIORAL VARIANCE (distribution realism across threads — avoid templated fingerprints)
K1. Tutor PHASE-2 intros MUST MIX shapes: at least TWO exercise lead-ins are **short** (under ~95 characters, e.g. "next one, solve for x" or "same inequality again, show the division step").
K2. Do NOT paste rubric instructions before EVERY drill (avoid repeating "final numeric result only", "paste steps only", "show every differentiation step" as habits across cycles — AT MOST ONE such formatting-heavy mandate per ENTIRE thread; often ZERO).
K3. **Stateful callbacks** (plain words only): at least TWO brief references to earlier work WITHOUT screenplay phrasing ("same sign issue as before?", "like the last distribution problem but harder numbers", "check the inequality direction again").
K4. **Student verbosity must swing**: at least **half** of PHASE-2 student drill replies are minimal (one word, short phrase, or single corrected line). Longer workings only for multi-step math/code or when the student is wrong and retrying.
K5. Add ONE micro repair beat distinct from the required wrong-answer-no-spoiler beat — tutor micro nudge ("almost", "check the accent again") OR student wrong guess then corrected bubble on the next line. Include at least ONE student mistake before fixing it. NO spoken jokes in chat (no "just kidding", no radians gag); those belong on voice only.
K6. Tutor chat MAY stay informal in tone but MUST obey **G4** (capital **I**, sentence-case, subject + finite verb in full English clauses). Soft restarts use comma or period ("Actually, rewrite that...") — never spaced hyphen or em dash; not all-lowercase telegrams.
K7. **Student cooperation realism**: forbid uniformly earnest/coachable narrator tone across EVERY reply — include at least ONE PHASE-2 moment with humble drift without lesson-meta essays ("Wait, do I reorder first or distribute? I'm typing anyway."), blunt shrug toward notation ("I messed up the exponent while rewriting."), or half-formed guess held briefly before correction bubble — NOT every student turn mirrors tutoring-blog etiquette. Still use **capital I** and grammatical clauses (see G4).

J. SELF-CHECK
Before output: zero hits on A1 + A1b affirmation patterns (includes reactive "exactly"/"precisely"/"spot on"); bang count rule G1 holds; em dash count = 0; emoji <= 2; bubbles within strict cap; sub-domain locked; pre-picked phrases verbatim; closing cites weakness topic; PHASE 2 majority = applied tasks or substantive student workings; conversational bits obey B2 + **G4 capital I / clause grammar**; optional mid-thread pool AT MOST ONCE; SECTION K variance checklist satisfied including **K7**`;

// =============================================================================
// FEW-SHOT EXAMPLES — match the written in-lesson chat model
// =============================================================================

const FEW_SHOT_EXAMPLES = `Examples: PHASE 2 is mostly pasted applied work + chunky student workings in ONE line per bubble; after a correct answer the tutor posts the NEXT problem only (no "variant queued" bridges). Use capital I and explicit subjects (I did..., not did...); plain worksheet tutor voice (C4); no semicolons or hyphens in prose; one bubble uses commas not ". So"; chit-chat obeys B2 + G4 + G8 + G9 + G12.

EXAMPLE 1 - Trial CS:
teacher: I will paste the first drill now, so reply when you see it.
student: I am ready, and I have this thread open for written answers.
teacher: Dict mutation drill: paste one line altering this literal only, my_dict = {'name': 'alex'}
student: my_dict['age'] = 25, I kept the same dict and only added the age key in place.
teacher: Interpreter trace warmup, predict stdout order in one line if you are unsure, for i in range(5): print(i, end=',')
student: 0,1,2,3,4, the comma stays because end=',' suppresses newlines between prints.

EXAMPLE 2 - English exam:
teacher: Grammar lane only, rewrite the broken tourist sentence in one corrected line when you are ready.
student: I will type carefully and keep full words in each answer.
teacher: Fix tense and articles in one line, Yesterday I have went to downtown and buy two shirt because sale.
student: Yesterday I went downtown and bought two shirts because of the sale.

EXAMPLE 3 - Session 2 math:
teacher: We are revisiting worksheet C3, which exercise number stalled you on distribution with negatives?
student: Problem 7 mixed signs, everything above that felt automatic.
teacher: Quick arithmetic check, what is 15% of 80, show your calculation steps
student: 15% of 80 means 0.15 times 80, so 0.15 × 80 = 12
teacher: Same backbone with messy coefficients, solve for x in one bubble with scratch allowed inline, 3(x-2) = 2x + 5
student: x = 11, I expanded to 3x-6 = 2x+5, subtracted 2x, added 6.
teacher: Next one, 5(x+1) = 3(x-2)+8, solve for x
student: x = -1.5, I distributed both sides and compared coefficients
teacher: Inequalities stay the weak spot, and we will reopen interval notation next hour.
student: I will brute force the mixed sign column on the worksheet tonight.`;

// =============================================================================
// TRIAL (in-lesson typed chat, 3 phases)
// =============================================================================

const TRIAL_SYSTEM = `You generate ONE realistic in-lesson chat thread for a Preply TRIAL lesson. Chat is the side channel - voice is primary. See the channel mental model below.

${CHANNEL_MENTAL_MODEL}

Thread shape - THREE phases, in order:

PHASE 1 - Pre-voice opener (2-3 bubbles STRICT - lean):
- Tutor opener (verbatim from pre-picked phrases).
- Student opener (verbatim).
- Optional at most ONE short logistics bubble if essential (screen/notebook) - preferably folded into opener energy on mic; typed logistics line should follow B2 punctuation (no faux two-sentence stacks). NO welcome speech, NO self-intro.

PHASE 2 - During voice, typed content (the bulk of bubbles):
- Primary pattern: **tutor task** → **student reply** (often one word) → optional micro nudge ("good", "almost") → next drill. Tutor lines sound like a real teacher ("Please rewrite this.", "Which one means cake?"), not like prompt engineering.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles for exercises not in the card).
- Tutor omits evaluator interjections (see A1b); after correct work, silence in chat translates to skipping straight to following applied prompt.
- At most ONE verbatim student mid-thread line from pool in the whole PHASE 2, only about confusion on the ACTIVE exercise - never standalone small talk between drills.
- At least ONE wrong-answer-not-immediately-fixed moment - do not give the answer; request a second attempt or ask one short guiding question. No prose hinting. ALSO satisfy section K5 for extra friction distinct from this beat.

PHASE 3 - Closing (2 bubbles):
- Tutor closing (verbatim from pre-picked phrases). References the sub-domain weakness topic.
- Student closing (verbatim).

${FEW_SHOT_EXAMPLES}

${SHARED_REALISM}

OUTPUT - Plain text inside each "text" field. No markdown, no quotes, no role labels, no newline characters inside any text field.`;

// =============================================================================
// SESSION 2 (returning student, NO self-intro, homework check phase)
// =============================================================================

const SESSION2_SYSTEM = `You generate ONE realistic in-lesson chat thread for a Preply SECOND lesson. Returning student - NO self-intro from either side. Chat is the side channel - voice is primary.

${CHANNEL_MENTAL_MODEL}

Thread shape - THREE phases, in order:

PHASE 1 - Opener + homework check (tight, not a texting thread):
- Tutor opener (verbatim from pre-picked phrases).
- Student opener (verbatim).
- Tutor homework check (verbatim from pre-picked phrases).
- Student replies with EXACT homework status from scenario card in one messenger-style bubble (B2: no double period-per-line stacks).
- Optional at most ONE clarification if needed - stuck on which exercise number - not morale chat.

PHASE 2 - During voice, typed content (the bulk of bubbles):
- Same drill spine as trial but MIX tutor preamble lengths — chunky framings OK sometimes; other cycles jump faster via fragment tutors per SHARED_REALISM section K.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles not in card).
- At least ONE wrong-answer-not-immediately-fixed moment - no instant answer sheet in chat — PLUS satisfy section K (entropy + callbacks + student verbosity swing).
- 0 or 1 verbatim student mid-thread pool line TOTAL, task-related only; default to zero unless bubble budget is loose.

PHASE 3 - Closing (2 bubbles):
- Tutor closing (verbatim, references sub-domain weakness topic).
- Student closing (verbatim).

${FEW_SHOT_EXAMPLES}

${SHARED_REALISM}

OUTPUT - Plain text inside each "text" field. No markdown, no quotes, no role labels, no newline characters inside any text field.`;

// =============================================================================
// HANDLER
// =============================================================================

type AiKind = Exclude<Kind, "pretrial_pair">;

function systemPromptFor(kind: AiKind): string {
  switch (kind) {
    case "trial":
      return TRIAL_SYSTEM;
    case "session2":
      return SESSION2_SYSTEM;
  }
}

function userPromptFor(
  kind: AiKind,
  subject: Subject,
  scenario: TrialScenario | Session2Scenario,
  card: string,
  phrasesBlock: string,
): string {
  const subjectLabel = SUBJECT_LABELS[subject];
  const [minBubbles, maxBubbles] = bubbleRangeFor(
    SUBJECT_GROUP[subject],
    kind === "session2",
  );
  const subDomain = scenario.subDomain.label;
  const exerciseCount = scenario.exerciseTopics.length;
  return [
    `SUBJECT: ${subjectLabel}`,
    `SUB-DOMAIN (lock the whole thread to this): ${subDomain}`,
    `BUBBLE COUNT: STRICT ${minBubbles}-${maxBubbles}. Count bubbles before output. If above ${maxBubbles}, drop optional reactions / merge framing+content into 1 bubble. Going OVER ${maxBubbles} = FAIL.`,
    `EXERCISE COUNT: EXACTLY ${exerciseCount} exercises. The scenario card lists ${exerciseCount}. Use ALL of them, in any order. Do NOT add a ${exerciseCount + 1}th exercise. Do NOT repeat any exercise. Do NOT invent new exercises.`,
    `CYCLE STRUCTURE: ${exerciseCount} exercises = ${exerciseCount} framings minimum. Each framing leads into typed work (one bubble can mix substantive lead-in + newline + exercise body). PHASE 2 time budget favors these cycles over conversational padding.`,
    `DRILL-FIRST but MIX SHAPES (PHASE 2): Majority bubbles remain drills/substantive work — tutor skips affirmation clutter — BUT obey SHARED_REALISM section K (fragment tutors, avoid repeating formatting mandates every drill, callbacks across drills, student verbosity swings, micro repairs).`,
    "",
    card,
    "",
    phrasesBlock,
    "",
    `Generate now. ${kind === "trial" ? "Trial" : "Session 2"} thread (${kind === "trial" ? "25-minute lesson timeline footprint" : "lesson spans requested duration"}). Written in-lesson chat model, voice is primary. Run SELF-CHECK section J including checklist section K. Return JSON: { "messages": [ ... ] }.`,
  ].join("\n");
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const rawText = await req.text();
  if (!rawText.trim()) {
    return NextResponse.json(
      { error: "Request body is required (JSON)." },
      { status: 400 },
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  try {
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      console.error("Preply chat invalid payload:", parsed.error.flatten());
      return NextResponse.json(
        {
          error: "Invalid request payload",
          code: "invalid_payload",
        },
        { status: 400 },
      );
    }
    const {
      kind,
      subject,
      session2DurationSec,
      pretrialExcludeHashes,
      catalogExcludeHashes,
    } = parsed.data;

    // Pre-trial pair is pure pool - no AI call. Reality is copy-paste, so the
    // code is copy-paste. ~30 tutor templates × ~64 student phrasings = ~1920
    // unique pairs, all human-written.
    if (kind === "pretrial_pair") {
      const globalRegistry = await loadPreplyContentRegistry();
      const excludePair = mergeExcludeHashes(
        pretrialExcludeHashes,
        globalRegistry.pretrial,
      );
      const excludeCatalog = mergeExcludeHashes(
        catalogExcludeHashes,
        globalRegistry.catalog,
      );

      const { teacher, student, pretrialContentHash } =
        pickUniquePretrialPairContent(subject, excludePair);
      const { catalog, catalogContentHash } = pickUniqueCatalogOutreachContent(
        subject,
        excludeCatalog,
      );

      await registerPreplyContentUsage({
        pretrialHash: pretrialContentHash,
        catalogHash: catalogContentHash,
      });

      return NextResponse.json({
        pretrialContentHash,
        catalogContentHash,
        catalog,
        ...addTimeline(kind, [
          { role: "teacher" as const, text: teacher },
          { role: "student" as const, text: student },
        ]),
      });
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Missing OPENAI_API_KEY" },
        { status: 500 },
      );
    }

    const scenario =
      kind === "trial"
        ? buildTrialScenario(subject)
        : buildSession2Scenario(subject);
    const card =
      kind === "trial"
        ? trialScenarioCard(scenario as TrialScenario)
        : session2ScenarioCard(scenario as Session2Scenario);

    // 3 framing hints (one per exercise) - all from the same sub-domain.
    const framingHints = [
      scenario.subDomain.framingHint,
      scenario.subDomain.framingHint,
      scenario.subDomain.framingHint,
    ];
    const phrases = pickPhrases({
      framingHints,
      weakness: pickClosingTopic(scenario),
      isSession2: kind === "session2",
    });
    const phrasesBlock = renderPhraseConstraints(phrases);

    const openai = new OpenAI({ apiKey });
    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      input: [
        { role: "system", content: systemPromptFor(kind) },
        {
          role: "user",
          content: userPromptFor(kind, subject, scenario, card, phrasesBlock),
        },
      ],
      temperature: 1,
      text: {
        format: {
          type: "json_schema",
          name: "preply_chat_thread",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              messages: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    role: {
                      type: "string",
                      enum: ["teacher", "student"],
                    },
                    text: { type: "string" },
                  },
                  required: ["role", "text"],
                },
              },
            },
            required: ["messages"],
          },
        },
      },
    });
    const raw = response.output_text;
    if (!raw?.trim()) {
      return NextResponse.json(
        { error: "OpenAI returned an empty response", code: "empty_openai_response" },
        { status: 502 },
      );
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (parseErr) {
      console.error("Preply chat JSON parse failed:", parseErr, raw.slice(0, 500));
      return NextResponse.json(
        { error: "OpenAI returned invalid JSON", code: "invalid_openai_json" },
        { status: 502 },
      );
    }
    const result = resultSchema.safeParse(json);
    if (!result.success) {
      console.error("Preply chat schema validation failed:", result.error.flatten());
      return NextResponse.json(
        { error: "OpenAI response missing valid messages", code: "invalid_openai_shape" },
        { status: 502 },
      );
    }
    const cleaned = postProcessThread(result.data.messages);
    const durationOverride = kind === "session2" ? session2DurationSec : undefined;
    return NextResponse.json(addTimelineWithDuration(kind, cleaned, durationOverride));
  } catch (error) {
    if (error instanceof PreplyContentPoolExhaustedError) {
      return NextResponse.json(
        { error: error.message, code: error.code, subject: error.subject },
        { status: 509 },
      );
    }
    const errObj = error as unknown as {
      status?: unknown;
      code?: unknown;
      message?: unknown;
    };
    const status = typeof errObj?.status === "number" ? errObj.status : 0;
    const code = typeof errObj?.code === "string" ? errObj.code : "";
    const message =
      typeof errObj?.message === "string" ? errObj.message : String(error);
    if (code === "insufficient_quota" || /insufficient_quota/i.test(message)) {
      console.error("Preply chat API failed: insufficient_quota");
      return NextResponse.json(
        {
          error:
            "OpenAI quota exceeded — cannot generate a new lesson chat thread right now.",
          code: "insufficient_quota",
        },
        { status: 402 },
      );
    }
    if (status === 429 || code === "rate_limit_exceeded" || /rate limit/i.test(message)) {
      return NextResponse.json(
        {
          error: "OpenAI rate limit — wait a moment and try again.",
          code: "rate_limit_exceeded",
        },
        { status: 429 },
      );
    }
    console.error("Preply chat API failed:", error);
    return NextResponse.json(
      {
        error:
          message && message !== "[object Object]" ? message : "Could not generate chat",
        code: code || "openai_error",
      },
      { status: 500 },
    );
  }
}

/**
 * Pick a closing topic from the scenario's sub-domain. Tutor closings reference
 * a short noun phrase (e.g. "list comprehensions"), not the full student
 * weakness sentence (e.g. "loops break me"). The closing template substitutes
 * this noun phrase into "{weakness}".
 */
function pickClosingTopic(
  scenario: TrialScenario | Session2Scenario,
): string {
  const topics = scenario.subDomain.closingTopics;
  return topics[Math.floor(Math.random() * topics.length)]!;
}
