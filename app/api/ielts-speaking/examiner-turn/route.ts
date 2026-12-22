import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";

const historyItemSchema = z.object({
  role: z.enum(["examiner", "candidate"]),
  text: z.string().max(4000),
});

const bodySchema = z.object({
  part: z.enum(["1", "3"]),
  anchorQuestion: z.string().max(2000),
  topicName: z.string().max(200).optional(),
  candidateAnswer: z.string().max(4000),
  history: z.array(historyItemSchema).max(24),
  remainingSec: z.number().min(0).max(600),
  followUpCount: z.number().min(0).max(4).default(0),
});

const responseSchema = z.object({
  action: z.enum(["follow_up", "next_topic", "close_part"]),
  examinerText: z.string().max(500),
});

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Examiner unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    part,
    anchorQuestion,
    topicName,
    candidateAnswer,
    history,
    remainingSec,
    followUpCount,
  } = parsed.data;

  const openai = createOpenAI({ apiKey });
  const maxFollowUps = part === "1" ? 1 : 2;

  if (followUpCount >= maxFollowUps) {
    return NextResponse.json({
      action: "next_topic",
      examinerText: "",
    });
  }

  const partRules =
    part === "1"
      ? `Part 1 — ask ONLY from the anchor question list. No invented follow-ups. After one answer, use "next_topic".`
      : `Part 3 — ask ONLY from the anchor question list. No invented follow-ups. After one answer, use "next_topic".`;

  const system = `You are an IELTS speaking examiner (British neutral tone). ${partRules}
Return JSON only: {"action":"follow_up"|"next_topic"|"close_part","examinerText":"..."}
- follow_up: one short natural question building on what they said
- next_topic: brief transition to end this topic (e.g. "Right." or "Thank you.") — examinerText can be empty string
- close_part: wrap Part 3 (e.g. "Thank you. That's the end of the speaking test.")
Never repeat the anchor question verbatim. No band scores, no coaching.`;

  const transcript = [
    ...history.map((h) => `${h.role}: ${h.text}`),
    `candidate: ${candidateAnswer}`,
  ].join("\n");

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.55,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `Topic area: ${topicName ?? "general"}
Anchor: ${anchorQuestion}
Follow-ups so far on this anchor: ${followUpCount}
Time left in part (sec): ${remainingSec}
Transcript:
${transcript}`,
        },
      ],
    });

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const json = JSON.parse(raw) as unknown;
    const out = responseSchema.safeParse(json);
    if (!out.success) {
      return NextResponse.json({
        action: followUpCount >= (part === "1" ? 1 : 2) ? "next_topic" : "follow_up",
        examinerText:
          followUpCount >= (part === "1" ? 1 : 2)
            ? ""
            : "Could you tell me a bit more about that?",
      });
    }

    if (remainingSec < 25 && out.data.action === "follow_up") {
      return NextResponse.json({
        action: part === "3" ? "close_part" : "next_topic",
        examinerText: part === "3" ? "Thank you." : "",
      });
    }

    return NextResponse.json(out.data);
  } catch (e) {
    console.error("examiner-turn", e);
    return NextResponse.json(
      {
        action: "next_topic" as const,
        examinerText: "",
      },
      { status: 200 },
    );
  }
}
