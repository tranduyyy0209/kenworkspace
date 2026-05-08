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
- PRIMARY use: paste-able artifacts: code snippets, math lines, short prompts, student answers, corrected sentences.
- technical terms / spelling, URLs, file paths.
- language subjects: short sentences the student rewrites.
- MOST bubbles should be artifacts (1-2 lines). The thread should look like: tutor posts tasks in chat while speaking on mic, student replies with written answers.
- Conversational bubbles are rare and short: quick logistics, a brief reaction, or a short closing. They can be 1 line if natural.
- Avoid long feedback paragraphs in chat. If a reaction needs explanation, assume it was spoken on mic and keep chat to a minimal marker.
- Pure artifact bubbles MAY be very short: a single number, one equation line, or one code line.
- Closings reference the student's weak topic (pre-picked phrases stay verbatim).

Chat is NOT for:
- tutor self-introduction (name, years, focus, what trial covers) - voice
- student self-introduction (name, job, why learning) - voice
- goal/scope discussion - voice
- essay-length tutoring in chat - keep each bubble compact; voice carries long explanations

Avoid stacks of 5+ tutor prose-only bubbles. Mixing short exercise artifacts with two-line written messages is normal.`;

const SHARED_REALISM = `REALISM RULES.

A. FEEDBACK DISCIPLINE
A1. Total uses across the WHOLE thread of "perfect", "great", "nice", "good", "excellent", "well done", "awesome", "amazing", "exactly", "correct" - combined - must be <= 0.
A2. Minimize reactions in chat. Most cycles should be: tutor posts task -> student posts answer -> tutor posts next task. If you react, keep it to a tiny marker (1 short line) and do NOT praise.
A3. After a WRONG answer, do NOT immediately give the answer. Either ask ONE short guiding question or request a second attempt. Any explanation is spoken on mic, not typed.
A4. At least once, leave a topic half-resolved: "we'll come back to that" / "ok we'll drill this next time" - but tied to the closing topic.
A5. NEVER type a prose hint or partial explanation. Bubbles like "remember you need to track prev, curr, and next..." or "the trick here is..." are FORBIDDEN. Voice covers all explanation. Chat shows only: framings, exercise content, the student's attempt, two-line written reactions, the closing pair.

B. STUDENT VOICE
B1. For conversational student bubbles (everything except a bare answer line, bare steps, or pasted exercise): use full written English. 1-2 short lines is enough. You may use lowercase "i", light typos, or mild informality, but not SMS-style fragments as the whole message.
B2. Student avoids polished exam-register jargon when the scenario marks them as weaker, but they still TYPE like a person in chat, not like muttering "got it" on mic.
B3. Pure answer artifacts can be one line (e.g. "x = 4" or a factorization). If the student explains a wrong attempt, that explanation counts as conversational and must meet the two-line rule.
B4. Student hedges inside full sentences: "I think ...", "maybe I mixed up ...", "not sure about the sign here."

C. TUTOR VOICE
C1. Tutor conversational bubbles (openers, reactions, homework check, closings, framing): 1-2 short lines is enough. Contractions allowed; no tutor bubble may be only "k", "yep", "ok", "👍", or "got it".
C2. Tutor may paste a compact exercise in its own bubble, or put "context line + newline + exercise" in one bubble.
C3. Tutor never replaces voice with a full lecture in chat. Keep each bubble modest length; assume detail is spoken.

D. RHYTHM
D1. Same person sends 2-3 consecutive bubbles is FINE (e.g. tutor posts exercise then student sends work-in-progress then correction).
D2. Alternate longer written turns with short artifacts (numbers, single expressions) so the thread still feels like a real box.
D3. The thread should READ like typed chat during a lesson, not a transcript of oral fillers.

D4. FORBIDDEN as an entire bubble or as the only content (these are spoken backchannels, not typed lesson chat): "k", "kk", "got it", "yep", "nah", "uh-huh", "mm-hm", "u good?", "mic on", "thx" alone, "ty" alone, "👍" alone, "hmm" alone, "ok ok" alone.

E. CONTENT REALISM
E1. Exercises typed-into-chat, not textbook-formatted.
E2. Every field in the scenario card belongs to ONE sub-domain. Stay locked in that sub-domain - no off-topic exercises.
E3. The closing remark references the sub-domain's closing topic, NOT generic encouragement.

F. ENDING
F1. End mid-flow with a content-tied short closing pair (the pre-picked closing phrases).
F2. NEVER end with "Looking forward to...", "Talk soon", "See you next time!", or any "!" in the last 3 bubbles.

G. PUNCTUATION + CAPITALIZATION
G1. Total "!" across thread: <= 1. Most threads ZERO.
G2. Total emoji: 0-2. Allowed: 😊 🙏 👍 😅. Banned: 🎉 ✨ 💪 🚀 🔥 ❤️.
G3. NEVER use "—" (em dash) anywhere. Use "-" or "..." instead. Em dash is the #1 AI fingerprint.
G4. Lowercase "i" pronoun is encouraged. Keep proper nouns capitalized: weekdays, languages, country/city names, people's names, brand names.

H. FORBIDDEN PHRASES
- "Looking forward to..."
- "Let's nail this" / "let's nail" (any variant) / "you got this" / "we got this" / "you're doing great"
- "fun and engaging" / "structured but flexible"
- "Absolutely!" / "Definitely!" as standalone replies
- "feel free to" / "kindly"
- "common area to work on" / "that's a common one"
- "Let me know if you have any questions"

I. PRE-PICKED PHRASES
You will receive a PRE-PICKED PHRASES block in the user prompt. Use those phrases VERBATIM in their assigned slots. The whole point is to lock surface form so threads don't repeat across runs - paraphrasing them defeats the purpose.

J. SELF-CHECK
Before output: praise words <= 2; "!" <= 1; em dash count = 0; emoji <= 2; bubble count within target; sub-domain locked (no off-topic exercises); pre-picked phrases used verbatim; closing references the weakness topic; last 2 bubbles not a cheesy sign-off; no forbidden backchannel bubbles from D4; conversational bubbles have two lines or two sentences.`;

// =============================================================================
// FEW-SHOT EXAMPLES — match the written in-lesson chat model
// =============================================================================

const FEW_SHOT_EXAMPLES = `Examples of register: typed in-lesson chat, two-line conversational bubbles, voice is primary. NO self-intro, NO goal essay in chat.

EXAMPLE 1 - Trial CS, sub-domain Python basics (fragment showing pattern):
teacher: I am going to share my editor in a moment.\nTell me when the tab shows up on your side.
student: I can see the meeting window.\nI opened the link you sent in Chrome.
teacher: Here is a small dict task so i can see how you write updates.\nmy_dict = {'name': 'alex'} - add key 'age' with value 25 (one line in chat).
student: my_dict['age'] = 25
teacher: That matches what I was looking for.\nNext one is about a simple loop printout.
teacher: for i in range(5): print(i)
student: 0 1 2 3 4
teacher: That works.\nNext session we can spend more time on list comprehensions so this feels automatic.
student: Sounds good.\nI will review the short loop notes you sent after class.

EXAMPLE 2 - Trial English exam, sub-domain IELTS speaking (fragment):
teacher: When you are ready, paste your fix in chat so i can read it clearly.\nAudio is enough for discussion, chat is for the sentence itself.
student: I am ready.\nI will type slowly so i do not miss a word.
teacher: Fix this sentence in chat (keep meaning):\n'I have went to the store yesterday'
student: I went to the store yesterday.
teacher: Right tense direction.\nNow complete in chat: 'She ___ her homework already' (use a form of 'finish').
student: She has finished her homework already.
teacher: That works.\nWe will drill present perfect contrast more next time because that is where you said you lose points.

EXAMPLE 3 - Session 2 Math, sub-domain Algebra (fragment):
teacher: I assigned a short sheet after last lesson.\nHow far did you get, and which number slowed you down?
student: I finished all but one line.\nProblem 7 was the one where i had to distribute on both sides.
teacher: Paste your attempt for this line in chat.\n3(x-2) = 2x + 5
student: x = 11\n3x - 6 = 2x + 5 then 3x - 2x = 5 + 6
teacher: Your algebra steps are consistent here.\nThat value is correct for this equation.
teacher: New line in chat only:\n5(x+1) = 3(x-2) + 8
student: x = -1.5
teacher: Solid progress today.\nNext session we will spend more time on inequalities because that is still the fragile spot.
student: Thank you.\nI will redo the mixed sign problems from the sheet before we meet again.`;

// =============================================================================
// TRIAL (in-lesson typed chat, 3 phases)
// =============================================================================

const TRIAL_SYSTEM = `You generate ONE realistic in-lesson chat thread for a Preply TRIAL lesson. Chat is the side channel - voice is primary. See the channel mental model below.

${CHANNEL_MENTAL_MODEL}

Thread shape - THREE phases, in order:

PHASE 1 - Pre-voice opener (2-4 bubbles):
- Tutor opener (verbatim from pre-picked phrases).
- Student opener (verbatim).
- Optional 1-2 logistics bubbles, each two lines, about screen share / link / notebook. NO welcome speech, NO self-intro.

PHASE 2 - During voice, typed content (the bulk of bubbles):
- Per exercise: tutor posts framing+exercise (usually 1 bubble) -> student answer (artifacts allowed). Tutor reactions are OPTIONAL and rare. If used, keep it to a short non-praise marker and move on to the next task.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles for exercises not in the card).
- Optional student mid-thread message from the pre-picked pool (verbatim): use as a full two-line written message between cycles, not a one-word filler.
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

PHASE 1 - Opener + homework check (3-5 bubbles):
- Tutor opener (verbatim from pre-picked phrases).
- Student opener (verbatim).
- Tutor homework check (verbatim from pre-picked phrases).
- Student replies with the EXACT homework status from the scenario card.
- Optional 1 clarification bubble (two lines) if homework status needs it ("I meant the sheet page with the loop exercise.\nThe earlier algebra lines were fine.").

PHASE 2 - During voice, typed content (the bulk of bubbles):
- Same cycle structure as the trial: framing+exercise -> answer. Reactions are OPTIONAL and rare, and never praise-heavy.
- Run ONE cycle per exercise in the scenario card (do NOT add cycles for exercises not in the card).
- At least ONE wrong-answer-not-immediately-fixed moment - do not give the answer; request a second attempt or ask one short guiding question. No prose hinting.
- 0-1 student mid-thread message from the pre-picked pool (verbatim), two lines, optional if bubble budget allows.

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
    `CYCLE STRUCTURE: every exercise has a framing (two lines, or one line framing + newline + exercise in the same bubble) before the student answers. ${exerciseCount} cycles = ${exerciseCount} framings. No exercise without framing context.`,
    "",
    card,
    "",
    phrasesBlock,
    "",
    `Generate now. ${kind === "trial" ? "Trial" : "Session 2"} thread, written in-lesson chat model, voice is primary. Run the SELF-CHECK in section J. Return JSON: { "messages": [ ... ] }.`,
  ].join("\n");
}

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Missing OPENAI_API_KEY" },
      { status: 500 },
    );
  }
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload" },
        { status: 400 },
      );
    }
    const { kind, subject, session2DurationSec } = parsed.data;

    // Pre-trial pair is pure pool - no AI call. Reality is copy-paste, so the
    // code is copy-paste. ~30 tutor templates × ~64 student phrasings = ~1920
    // unique pairs, all human-written.
    if (kind === "pretrial_pair") {
      const pair = pickPretrialPair(subject);
      return NextResponse.json(
        addTimeline(kind, [
          { role: "teacher" as const, text: pair.teacher },
          { role: "student" as const, text: pair.student },
        ]),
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
