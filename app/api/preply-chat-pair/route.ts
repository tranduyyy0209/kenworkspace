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
    // Pre-trial is a direct-message pair, not in-lesson.
    return { messages };
  }

  const durationSec = kind === "trial" ? 25 * 60 : 50 * 60;
  const n = messages.length;
  if (n === 0) return { durationSec, messages };

  // Reserve short windows: opening + closing. Spread the rest in between.
  const openingWindowSec = kind === "trial" ? 90 : 120;
  const closingWindowSec = kind === "trial" ? 90 : 120;
  const contentStart = openingWindowSec;
  const contentEnd = Math.max(contentStart + 1, durationSec - closingWindowSec);

  const out = messages.map((m) => ({ ...m }));

  // Phase 1: first 2-4 bubbles quickly.
  const openingCount = clampInt(Math.min(4, Math.max(2, Math.floor(n * 0.18))), 2, 4);
  for (let i = 0; i < Math.min(openingCount, n); i++) {
    const t = (i / Math.max(1, openingCount - 1)) * (openingWindowSec - 10);
    out[i]!.atSec = clampInt(t + Math.random() * 8, 0, durationSec);
  }

  // Phase 3: last 2 bubbles at the end.
  if (n >= 2) {
    out[n - 2]!.atSec = clampInt(durationSec - closingWindowSec + 15, 0, durationSec);
    out[n - 1]!.atSec = clampInt(durationSec - closingWindowSec + 35, 0, durationSec);
  }

  // Phase 2: everything else is spread between contentStart..contentEnd with jitter.
  const midStartIdx = openingCount;
  const midEndIdx = Math.max(midStartIdx, n - 2);
  const midCount = Math.max(0, midEndIdx - midStartIdx);
  for (let k = 0; k < midCount; k++) {
    const i = midStartIdx + k;
    const base =
      midCount === 1
        ? (contentStart + contentEnd) / 2
        : contentStart + (k / (midCount - 1)) * (contentEnd - contentStart);
    const jitter = (Math.random() - 0.5) * 35; // +/- ~17.5s
    out[i]!.atSec = clampInt(base + jitter, contentStart, contentEnd);
  }

  // Ensure monotonic non-decreasing timeline.
  let last = 0;
  for (const m of out) {
    const t = m.atSec ?? last;
    m.atSec = Math.max(last, t);
    last = m.atSec;
  }

  return { durationSec, messages: out };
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
  if (!durationSecOverride) return addTimeline(kind, messages);
  const durationSec = durationSecOverride;
  const base = addTimeline(kind === "trial" ? "trial" : "session2", messages);
  // Re-run with custom duration by temporarily overriding the computed duration.
  // (We keep the same spacing logic but apply it to the new total length.)
  // Inline copy of logic to avoid making addTimeline param-heavy.
  const n = messages.length;
  if (n === 0) return { durationSec, messages };
  const openingWindowSec = kind === "trial" ? 90 : 120;
  const closingWindowSec = kind === "trial" ? 90 : 120;
  const contentStart = openingWindowSec;
  const contentEnd = Math.max(contentStart + 1, durationSec - closingWindowSec);
  const out = base.messages.map((m) => ({ ...m, atSec: undefined as number | undefined }));
  const openingCount = clampInt(Math.min(4, Math.max(2, Math.floor(n * 0.18))), 2, 4);
  for (let i = 0; i < Math.min(openingCount, n); i++) {
    const t = (i / Math.max(1, openingCount - 1)) * (openingWindowSec - 10);
    out[i]!.atSec = clampInt(t + Math.random() * 8, 0, durationSec);
  }
  if (n >= 2) {
    out[n - 2]!.atSec = clampInt(durationSec - closingWindowSec + 15, 0, durationSec);
    out[n - 1]!.atSec = clampInt(durationSec - closingWindowSec + 35, 0, durationSec);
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
    const jitter = (Math.random() - 0.5) * 35;
    out[i]!.atSec = clampInt(midBase + jitter, contentStart, contentEnd);
  }
  let last = 0;
  for (const m of out) {
    const t = m.atSec ?? last;
    m.atSec = Math.max(last, t);
    last = m.atSec;
  }
  return { durationSec, messages: out };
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
A2. SKIP almost all tutor reaction bubbles after a correct artifact — paste the **next applied task** immediately. If you absolutely need a bridge, ONE short logistical clause (comma-linked), never an evaluation adjective cluster.
A3. After a WRONG answer, do NOT immediately give the answer. Either ask ONE short guiding question or request a second attempt. Any explanation is spoken on mic, not typed.
A4. At least once, leave a topic half-resolved: "we'll come back to that" / "ok we'll drill this next time" - but tied to the closing topic.
A5. NEVER type a prose hint or partial explanation. Bubbles like "remember you need to track prev, curr, and next..." or "the trick here is..." are FORBIDDEN. Voice covers all explanation. Chat shows framings + exercise payloads, student attempts, rare thin tutor bridges, closing pair - not faux-texting filler.

B. STUDENT VOICE
B1. For conversational student bubbles (everything except bare answer lines, bare steps, or pasted exercises): typed English should feel like a real messenger, not brochure copy. Prefer ONE continuous message using commas / "and" / "..." ; lowercase "i" ok.
B2. PUNCTUATION - CONVERSATIONAL BUBBLES ONLY: Avoid the fake "telegram" look of TWO short declarative sentences in one bubble each ending with "." especially across a newline ("Line one.\nLine two." reads AI-staged). If you split across newline inside one bubble, do NOT put a period at the end of the first fragment, OR merge into one line with commas instead.
B3. Student avoids polished exam-register jargon when the scenario marks them as weaker, but they still TYPE like a person in chat, not like muttering "got it" on mic.
B4. Prefer **developed student answers**: when the tutor asks reasoning, rewriting, derivation, debugging, translation, multi-step algebra, coding — type **longer bubbles** chaining intermediate reasoning (commas ok, lowercase i ok); only single-token replies when genuinely sufficient (bare integer, lone regex, corrected single sentence pasted back). Wrong-attempt explanations should read like real scratch streamed into chat — one extended breath beats three micro fragments.

C. TUTOR VOICE
C1. Tutor conversational bubbles remain rare — but **exercise / framing bubbles should be LENGTHY APPLICATION prompts**: weave brief scenario flavor + constraint + measurable output expectation in ONE bubble around the pasted core (newline before raw problem body is fine).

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
G4. Lowercase "i" pronoun is encouraged. Keep proper nouns capitalized: weekdays, languages, country/city names, people's names, brand names.
G5. Conversational prose in chat: prioritize exercise-adjacent content; mundane health-of-connection or homework-wellness pings belong on voice only, almost never typed in this thread.

G6. LENGTH BIAS: prefer **developed** wording inside tutor task bubbles and student answer bubbles — short blips discouraged unless mechanically sufficient (bare numeric artifact, pasted single corrected line).

H. FORBIDDEN PHRASES
- "Looking forward to..."
- "Let's nail this" / "let's nail" (any variant) / "you got this" / "we got this" / "you're doing great"
- "fun and engaging" / "structured but flexible"
- "Absolutely!" / "Definitely!" as standalone replies
- "feel free to" / "kindly"
- "common area to work on" / "that's a common one"
- tutor standalone "Exactly" / "that's exactly right" / "precisely" / "spot on" as feedback (technical exercise phrases MAY contain "exactly" only when unavoidable per A1b)

I. PRE-PICKED PHRASES
You will receive a PRE-PICKED PHRASES block in the user prompt. Use those phrases VERBATIM in their assigned slots. The whole point is to lock surface form so threads don't repeat across runs - paraphrasing them defeats the purpose.

J. SELF-CHECK
Before output: zero hits on A1 + A1b affirmation patterns (includes reactive "exactly"/"precisely"/"spot on"); bang count rule G1 holds; em dash count = 0; emoji <= 2; bubbles within strict cap; sub-domain locked; pre-picked phrases verbatim; closing cites weakness topic; PHASE 2 majority = applied tasks or substantive student workings; conversational bits obey B2; optional mid-thread pool AT MOST ONCE`;

// =============================================================================
// FEW-SHOT EXAMPLES — match the written in-lesson chat model
// =============================================================================

const FEW_SHOT_EXAMPLES = `Examples: PHASE 2 is mostly pasted applied work + chunky student workings; tutors jump to next problem instead of tossing "nice/exactly". Chit-chat obeys B2.

EXAMPLE 1 - Trial CS:
teacher: gonna flip screen share in a beat just thumb up chat when chrome tab title matches mine so we don't troubleshoot blind
student: kk tab's up and i'm side by side with your link already
teacher: dict mutation drill before we touch loops: you're normalizing attendee rows and need age slotted beside name without blowing away other keys paste one line altering this literal only\nmy_dict = {'name': 'alex'}
student: my_dict['age'] = 25\n(didn't rebuild whole dict figured in-place safest)
teacher: interpreter trace warmup no running just predict stdout order then justify in same bubble if unsure\nfor i in range(5):\n    print(i, end=',')
student: 0,1,2,3,4,end keeps comma trail because loop body only prints separators not newline until maybe shell default after script ends...

EXAMPLE 2 - English exam:
teacher: grammar lane only rn drop final rewrite whenever chat is quieter than mic for you i'm logging formal errors not chatting style critiques
student: ok gonna type deliberate so vowels don't evaporate midsentence lol
teacher: Tourist register broken rewrite keeping meaning but tightening tense agreement + missing article stack in one corrected sentence\nYesterday I have went to downtown and buy two shirt because sale.
student: Yesterday I went downtown and bought two shirts because of the sale.\n(reasoning super quick: parallel simple past verbs + countable shirts plural + sale needs definite article-ish via "the sale" phrase)

EXAMPLE 3 - Session 2 math:
teacher: revisiting worksheet c3 before new stuff - farthest column you genuinely finished versus where distribution algebra started wobbling
student: stalled hard on distribution row mixing negatives only everything above that felt automatic so prob 7 is culprit
teacher: screenshot algebra path for isolate x only\n3(x-2) = 2x + 5\nscratch allowed above final line in same bubble if messy
student: x = 11\nspread 3x-6 = 2x+5 subtract 2x add 6 kinda muscle memory doubled negative once then caught it
teacher: carry same discipline newline answer only compact\n5(x+1) = 3(x-2)+8\n(no commentary unless contradiction pops)
student: x = -1.5\nsame dance distribute compare coefficients sanity check plugging back loosely in head
teacher: inequalities still the weak fascia next hour we reopen with interval notation before adding new curveballs
student: fair i'll brute force the worksheet's mixed-sign column tonight`;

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
- Primary pattern: **multi-clause tutor task bubble** → **developed student bubble** showing steps/reasoning when applicable → paste next task without affirmative filler if prior answer clears the bar — repeat across EVERY scenario exercise.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles for exercises not in the card).
- Tutor omits evaluator interjections (see A1b); after correct work, silence in chat translates to skipping straight to following applied prompt.
- At most ONE verbatim student mid-thread line from pool in the whole PHASE 2, only about confusion on the ACTIVE exercise - never standalone small talk between drills.
- At least ONE wrong-answer-not-immediately-fixed moment - do not give the answer; request a second attempt or ask one short guiding question. No prose hinting.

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
- Same drill cadence as trial: thick tutor framing + pasted core → chunky student workings → omit praise bridges; intervene with verbatim pool reactions ONLY on wrong/partial paths.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles not in card).
- At least ONE wrong-answer-not-immediately-fixed moment - no instant answer sheet in chat.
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
    `DRILL-FIRST + LONGER PHRASING (PHASE 2): Most bubbles must be visibly applied prompts or substantive student workings; tutor skips reactive affirmation shorthands forbidden in A1b; widen tutor task preamble + student workings with comma-linked reasoning wherever the drill benefits from visibility.`,
    "",
    card,
    "",
    phrasesBlock,
    "",
    `Generate now. ${kind === "trial" ? "Trial" : "Session 2"} thread, written in-lesson chat model, voice is primary. Run the SELF-CHECK in section J. Return JSON: { "messages": [ ... ] }.`,
  ].join("\n");
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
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
