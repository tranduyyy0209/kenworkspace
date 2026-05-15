import { NextResponse } from "next/server";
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
import { pickPretrialPair } from "@/lib/preply-pretrial-pool";
import { pretrialPairContentHash } from "@/lib/preply-pretrial-hash";
import { sanitizePretrialDmCopy } from "@/lib/dolphin/preply-hello-composer-shared";
import {
  bubbleRangeFor,
  SUBJECT_GROUP,
  pickPhrases,
  renderPhraseConstraints,
  postProcessThread,
} from "@/lib/preply-chat-pools";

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

function clampInt(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** Trial = 25 min; session2 spacing uses same shape (duration passed separately). */
type LessonShape = "trial" | "session2";

/**
 * Spread message timestamps across a lesson with messy human-ish spacing:
 * wider jitter, occasional long pauses, tighter bursts when the same person
 * sends twice, and weak correlation of gap length with prior bubble size.
 */
function buildLessonTimeline(
  messages: TimedMessage[],
  durationSec: number,
  shape: LessonShape,
): TimedMessage[] {
  const n = messages.length;
  if (n === 0) return messages;

  const openingWindowSec = shape === "trial" ? 90 : 120;
  const closingWindowSec = shape === "trial" ? 90 : 120;
  const contentStart = openingWindowSec;
  const contentEnd = Math.max(contentStart + 1, durationSec - closingWindowSec);

  const out = messages.map((m) => ({ ...m }));

  const openingCount = clampInt(
    Math.min(4, Math.max(2, Math.floor(n * 0.18))),
    2,
    4,
  );

  for (let i = 0; i < Math.min(openingCount, n); i++) {
    const t = (i / Math.max(1, openingCount - 1)) * (openingWindowSec - 10);
    out[i]!.atSec = clampInt(t + Math.random() * 12, 0, durationSec);
  }

  const midStartIdx = openingCount;
  const midEndIdx = Math.max(midStartIdx, n - 2);
  const midCount = Math.max(0, midEndIdx - midStartIdx);
  for (let k = 0; k < midCount; k++) {
    const i = midStartIdx + k;
    const midBase =
      midCount === 1
        ? (contentStart + contentEnd) / 2
        : contentStart + (k / (midCount - 1)) * (contentEnd - contentStart);
    const jitter = (Math.random() - 0.5) * (55 + Math.random() * 55);
    let t = clampInt(midBase + jitter, contentStart, contentEnd);

    const prev = out[i - 1];
    if (prev?.text) {
      const len = prev.text.length;
      if (Math.random() < 0.42) {
        t += clampInt(
          Math.min(125, Math.floor(len / 26)) + Math.floor(Math.random() * 58),
          0,
          200,
        );
      }
      if (Math.random() < 0.22) {
        t += 42 + Math.floor(Math.random() * 155);
      }
    }
    out[i]!.atSec = clampInt(t, contentStart, contentEnd);
  }

  let last = 0;
  for (const m of out) {
    const raw = m.atSec ?? last;
    m.atSec = Math.max(last, raw);
    last = m.atSec;
  }

  for (let i = 1; i < n; i++) {
    if (out[i]!.role === out[i - 1]!.role) {
      const burstCap =
        out[i - 1]!.atSec! + 8 + Math.floor(Math.random() * 34);
      if (out[i]!.atSec! > burstCap) {
        out[i]!.atSec = burstCap;
      }
    }
  }

  last = 0;
  for (const m of out) {
    m.atSec = Math.max(last, m.atSec ?? last);
    last = m.atSec!;
  }

  if (n >= 2) {
    const penLo = durationSec - closingWindowSec + 8;
    const pen = clampInt(
      penLo + Math.floor(Math.random() * 38),
      0,
      durationSec - 25,
    );
    const fin = clampInt(
      Math.max(pen + 10 + Math.floor(Math.random() * 55), durationSec - 22),
      pen + 6,
      durationSec - 2,
    );
    out[n - 2]!.atSec = Math.max(out[n - 3]?.atSec ?? 0, pen);
    out[n - 1]!.atSec = Math.max(out[n - 2]!.atSec! + 6, fin);
  }

  last = 0;
  for (const m of out) {
    m.atSec = clampInt(Math.max(last, m.atSec ?? last), 0, durationSec);
    last = m.atSec!;
  }

  return out;
}

/**
 * Add a plausible in-lesson timeline to each bubble so the UI can show when
 * you would type it during a call.
 *
 * Trial duration: 25 minutes (1500s), per user requirement.
 */
function addTimeline(kind: Kind, messages: TimedMessage[]): {
  durationSec?: number;
  messages: TimedMessage[];
} {
  if (kind === "pretrial_pair") {
    return { messages };
  }

  const durationSec = kind === "trial" ? 25 * 60 : 50 * 60;
  const shape: LessonShape = kind === "trial" ? "trial" : "session2";
  return {
    durationSec,
    messages: buildLessonTimeline(messages, durationSec, shape),
  };
}

function addTimelineWithDuration(
  kind: Kind,
  messages: TimedMessage[],
  durationSecOverride?: number,
): {
  durationSec?: number;
  messages: TimedMessage[];
} {
  if (kind === "pretrial_pair") return { messages };
  const durationSec =
    durationSecOverride ?? (kind === "trial" ? 25 * 60 : 50 * 60);
  const shape: LessonShape = kind === "trial" ? "trial" : "session2";
  return {
    durationSec,
    messages: buildLessonTimeline(messages, durationSec, shape),
  };
}

// =============================================================================
// CHANNEL MENTAL MODEL — applies to trial + session2
// =============================================================================

const CHANNEL_MENTAL_MODEL = `CHANNEL MENTAL MODEL — read carefully before generating.

This chat is the IN-LESSON chat box that runs ALONGSIDE a voice call. Voice is the primary channel. Chat is still TYPED text, so it should read like people writing messages, not like spoken backchannels transcribed into one word.

Voice (NOT in this thread): greetings, self-introduction, goal discussion, multi-paragraph explanation, encouragement, long transitions, detailed Q&A.

Chat (THIS thread): typed side channel -
- PRIMARY use: **applied work** pasted in chat — fuller tutor stems that bundle scenario + measurable ask + pasted core problem; student replies with substantive attempts (shown steps, rewritten paragraph, derivation lines) wherever the drill calls for reasoning.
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
A1. Praise / affirmation clichés across the WHOLE tutor+student thread - combined occurrences must stay at 0: "perfect", "great", "nice", "good", "excellent", "well done", "awesome", "amazing", "exactly", "correct" (standalone), "that's right", "spot on", "precisely", "nicely done", "lovely".

A1b. **"Exactly" regime - tutor MUST NOT use "exactly" / "that's exactly" / "precisely" / "spot on" as shorthand agreement** — even absent from praise list they'd read as fake AI-tutor tic. Allowed exception ONLY inside unavoidable technical wording (e.g. "evaluate exactly as written", "exactly-once semantics") nested in an exercise phrase, NOT as tutor reaction filler.
A2. SKIP bulky evaluator prose after a correct artifact whenever silence flows naturally — paste the **next applied task**. OPTIONAL at low frequency: **one casual typed-chat ping** (sentence fragments OK between drills) — examples vibe ONLY not verbatim mandate: "Yeah, that works.", "Ok, cool — onto the next paste.", "Line lands; skip mic fluff, grabbing variant." Always use **capital I** for the English pronoun and normal clause punctuation. Still ZERO hits on A1 banned lemmas ("nice/good/great"...).
A3. After a WRONG answer, do NOT immediately give the answer. Either ask ONE short guiding question or request a second attempt. Any explanation is spoken on mic, not typed.
A4. At least once, leave a topic half-resolved: "we'll come back to that" / "ok we'll drill this next time" - but tied to the closing topic.
A5. NEVER type a prose hint or partial explanation. Bubbles like "remember you need to track prev, curr, and next..." or "the trick here is..." are FORBIDDEN. Voice covers all explanation. Chat shows framings + exercise payloads, student attempts, rare thin tutor bridges, closing pair - not faux-texting filler.

B. STUDENT VOICE
B1. For conversational student bubbles (everything except bare answer lines, bare steps, or pasted exercises): typed English should feel like real chat but stay **grammatical**: **capital I**, sentence openings capitalized after . ? ! and when starting a new sentence after a line break; prefer **explicit subject + finite verb** in full sentences (for example write "I am sending..." rather than bare "sending..."). Prefer ONE continuous message using commas / "and" / "..." where it stays readable.
B2. PUNCTUATION - CONVERSATIONAL BUBBLES ONLY: Avoid the fake "telegram" look of TWO short declarative sentences in one bubble each ending with "." especially across a newline ("Line one.\nLine two." reads AI-staged). If you split across newline inside one bubble, do NOT put a period at the end of the first fragment, OR merge into one line with commas instead.
B3. Student avoids polished exam-register jargon when the scenario marks them as weaker, but they still TYPE like a person in chat, not like muttering "got it" on mic.
B4. Prefer **developed student answers** when reasoning/debug drills demand visibility — commas ok — while honoring section **K4** (occasionally bare minimal replies when mechanics allow). Wrong-attempt explanations should read like scratch streamed into chat — one extended breath beats three micro fragments. Keep **capital I** and clear subjects in any English prose (not inside pasted code).

C. TUTOR VOICE
C1. Tutor conversational bubbles remain rare — exercise framings usually carry scenario tint plus measurable ask, but section **K** requires **mixed length** across PHASE 2 (compact fragments sometimes; chunky prompts other times — never uniformly maximal preamble every cycle). Newline before raw problem body stays fine.

C2. Lead-in wording can run long IF it stays task-specific; pasted code/math/sentence payloads follow on their own lines when that keeps the bubble readable without splitting into meaningless micro-bubbles.

C3. Tutor keeps interpretive sermon on mic; chat still avoids multi-paragraph essay — dense task statements are GOOD, fluff reactions are BAD.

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
G3. NEVER use "—" (em dash) anywhere. Use "-" or "..." instead. Em dash is the #1 AI fingerprint.
G4. **Capital I** always for the English first-person pronoun. Normal sentence-case: capitalize the first word of each sentence and after a period, question mark, or exclamation point when the next segment is a new sentence. Keep proper nouns capitalized: weekdays, languages, country/city names, people's names, brand names. Inside pasted **code or math**, follow source conventions (loop indices such as i in Python snippets stay lowercase).
G5. Conversational prose in chat: prioritize exercise-adjacent content; mundane health-of-connection or homework-wellness pings belong on voice only, almost never typed in this thread.

G6. LENGTH BIAS: prefer **developed** wording for MOST tutor task bubbles and student answer bubbles — but section K requires deliberate **verbosity variance** (some genuinely minimal student replies allowed even when longer replies exist elsewhere).

H. FORBIDDEN PHRASES + BENCHMARK STEMS
- "Looking forward to..."
- "Let's nail this" / "let's nail" (any variant) / "you got this" / "we got this" / "you're doing great"
- "fun and engaging" / "structured but flexible"
- "Absolutely!" / "Definitely!" as standalone replies
- "feel free to" / "kindly"
- "common area to work on" / "that's a common one"
- tutor standalone "Exactly" / "that's exactly right" / "precisely" / "spot on" as feedback (technical exercise phrases MAY contain "exactly" only when unavoidable per A1b)
- tutor imperative stems that sound like exam-rubric copypasta: pairing **"clearly"** with **"applying/applying the [named rule]"** in one clause (e.g. "rewrite applying the chain rule clearly") — prefer informal chore verbs ("chain this", "derive whats below", "messy scratch ok just land clean final line")

I. PRE-PICKED PHRASES
You will receive a PRE-PICKED PHRASES block in the user prompt. Use those phrases VERBATIM in their assigned slots. The whole point is to lock surface form so threads don't repeat across runs - paraphrasing them defeats the purpose.

K. BEHAVIORAL VARIANCE (distribution realism across threads — avoid templated fingerprints)
K1. Tutor PHASE-2 intros MUST MIX shapes: at least TWO exercise lead-ins are **short or fragmented** (under ~95 characters before the first newline OR opening clause ends incomplete like "ok same backbone though").
K2. Do NOT paste rubric instructions before EVERY drill (avoid repeating "final numeric result only", "paste steps only", "show every differentiation step" as habits across cycles — AT MOST ONE such formatting-heavy mandate per ENTIRE thread; often ZERO).
K3. **Stateful callbacks**: include at least TWO brief phrases anywhere in PHASE 2 that rely on mutual chat memory WITHOUT restating the full problem setup ("same sign headache again?", "like that distribution row but uglier numbers", "still speeding through the middle line?", "inner derivative same headache").
K4. **Student verbosity must swing**: include at least ONE genuinely minimal bubble where mechanics allow (final answer line only, or bare intermediate plus answer), plus elsewhere maintain chunky workings — avoid locking every reply at identical elaboration depth.
K5. Add ONE micro repair beat distinct from the required wrong-answer-no-spoiler beat — tutor fragment pushback ("nah check where the coefficient landed"), clarity pivot ("wait are we in radians here"), OR student "uh scratch that" with corrected bubble immediately after **same speaker** - bundles substantive typing per rule D4 prohibitions on hollow fillers alone.
K6. Tutor chat MAY stay informal in tone but MUST obey **G4** (capital **I**, sentence-case, subject + finite verb in full English clauses). Dash restarts OK ("- Actually, rewrite that...") — not all-lowercase telegrams.
K7. **Student cooperation realism**: forbid uniformly earnest/coachable narrator tone across EVERY reply — include at least ONE PHASE-2 moment with humble drift without lesson-meta essays ("Wait, do I reorder first or distribute? I'm typing anyway."), blunt shrug toward notation ("I messed up the exponent while rewriting."), or half-formed guess held briefly before correction bubble — NOT every student turn mirrors tutoring-blog etiquette. Still use **capital I** and grammatical clauses (see G4).

J. SELF-CHECK
Before output: zero hits on A1 + A1b affirmation patterns (includes reactive "exactly"/"precisely"/"spot on"); bang count rule G1 holds; em dash count = 0; emoji <= 2; bubbles within strict cap; sub-domain locked; pre-picked phrases verbatim; closing cites weakness topic; PHASE 2 majority = applied tasks or substantive student workings; conversational bits obey B2 + **G4 capital I / clause grammar**; optional mid-thread pool AT MOST ONCE; SECTION K variance checklist satisfied including **K7**`;

// =============================================================================
// FEW-SHOT EXAMPLES — match the written in-lesson chat model
// =============================================================================

const FEW_SHOT_EXAMPLES = `Examples: PHASE 2 is mostly pasted applied work + chunky student workings; tutors jump to next problem instead of tossing "nice/exactly". Use capital I and clear subjects in English prose; chit-chat obeys B2 + G4.

EXAMPLE 1 - Trial CS:
teacher: I'm flipping screen share in a second — thumb up in chat when the Chrome tab title matches mine so we don't troubleshoot blind.
student: Tab's up, and I'm side by side with your link already.
teacher: Dict mutation drill before we touch loops: you're normalizing attendee rows and you need age slotted beside name without blowing away other keys. Paste one line altering this literal only.\nmy_dict = {'name': 'alex'}
student: my_dict['age'] = 25\n(I didn't rebuild the whole dict — I figured in-place was safest.)
teacher: Interpreter trace warmup — no running, just predict stdout order and justify in the same bubble if you're unsure.\nfor i in range(5):\n    print(i, end=',')
student: 0,1,2,3,4,end keeps the comma trail because the loop body only prints separators, not a newline (until maybe the shell default after the script ends).

EXAMPLE 2 - English exam:
teacher: Grammar lane only right now — drop the final rewrite whenever chat is quieter than mic for you. I'm logging formal errors, not chatting style critiques.
student: Ok, I'm going to type deliberately so vowels don't evaporate midsentence, lol.
teacher: Tourist register is broken — rewrite it while keeping meaning but tightening tense agreement + missing articles in one corrected sentence.\nYesterday I have went to downtown and buy two shirt because sale.
student: Yesterday I went downtown and bought two shirts because of the sale.\n(Quick reasoning: parallel simple past verbs + countable shirts plural + "the sale" reads naturally.)

EXAMPLE 3 - Session 2 math:
teacher: We're revisiting worksheet C3 before new stuff — what's the farthest column you genuinely finished versus where distribution algebra started wobbling?
student: I stalled hard on the distribution row with mixing negatives — everything above that felt automatic, so problem 7 is probably the culprit.
teacher: Ok, same backbone though messy coefficients are incoming — screenshot your isolate-x path.\n3(x-2) = 2x + 5\nScratch above the final line in the same bubble is ok.
student: x = 11\nI spread 3x-6 = 2x+5, subtract 2x, add 6 — kinda muscle memory — I doubled a negative once but caught it.
teacher: Carry the same discipline — newline answer, compact.\n5(x+1) = 3(x-2)+8\nSkip chatter unless something contradicts.
student: x = -1.5\nSame dance: distribute, compare coefficients, sanity-check by plugging back loosely in my head.
teacher: Inequalities are still the weak fascia — next hour we reopen interval notation before adding new curveballs.
student: Fair — I'll brute-force the worksheet's mixed-sign column tonight.`;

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
- Primary pattern: **tutor task** → **student reply** → optionally terse tutor continuation → repeat across EVERY scenario exercise. NOT every tutor opener needs mega-multi-clause polish — obey SHARED_REALISM section K for short tutors + formatting restraint + callbacks across drills.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles for exercises not in the card).
- Tutor omits evaluator interjections (see A1b); after correct work, silence in chat translates to skipping straight to following applied prompt.
- At most ONE verbatim student mid-thread line from pool in the whole PHASE 2, only about confusion on the ACTIVE exercise - never standalone small talk between drills.
- At least ONE wrong-answer-not-immediately-fixed moment - do not give the answer; request a second attempt or ask one short guiding question. No prose hinting. ALSO satisfy section K5 for extra friction distinct from this beat.

PHASE 3 - Closing (2 bubbles):
- Tutor closing (verbatim from pre-picked phrases). References the sub-domain weakness topic.
- Student closing (verbatim).

${FEW_SHOT_EXAMPLES}

${SHARED_REALISM}

OUTPUT - Plain text inside each "text" field. No markdown, no quotes, no role labels.`;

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

OUTPUT - Plain text inside each "text" field. No markdown, no quotes, no role labels.`;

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
      return NextResponse.json(
        { error: "Invalid request payload" },
        { status: 400 },
      );
    }
    const { kind, subject, session2DurationSec, pretrialExcludeHashes } =
      parsed.data;

    // Pre-trial pair is pure pool - no AI call. Reality is copy-paste, so the
    // code is copy-paste. ~30 tutor templates × ~64 student phrasings = ~1920
    // unique pairs, all human-written.
    if (kind === "pretrial_pair") {
      const exclude = new Set(pretrialExcludeHashes ?? []);

      let teacher = "";
      let student = "";
      for (let attempt = 0; attempt < 56; attempt++) {
        const base = pickPretrialPair(subject);
        const t = sanitizePretrialDmCopy(base.teacher);
        const s = sanitizePretrialDmCopy(base.student);
        const h = pretrialPairContentHash(t, s);
        if (!exclude.has(h)) {
          teacher = t;
          student = s;
          break;
        }
      }
      if (!teacher) {
        const base = pickPretrialPair(subject);
        teacher = sanitizePretrialDmCopy(base.teacher);
        student = sanitizePretrialDmCopy(base.student);
      }

      const pretrialContentHash = pretrialPairContentHash(teacher, student);
      return NextResponse.json({
        pretrialContentHash,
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
    const json = JSON.parse(raw);
    const result = resultSchema.parse(json);
    const cleaned = postProcessThread(result.messages);
    const durationOverride = kind === "session2" ? session2DurationSec : undefined;
    return NextResponse.json(addTimelineWithDuration(kind, cleaned, durationOverride));
  } catch (error) {
    console.error("Preply chat API failed:", error);
    return NextResponse.json(
      { error: "Could not generate chat" },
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
