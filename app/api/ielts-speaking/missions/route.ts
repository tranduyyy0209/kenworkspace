import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import {
  buildSpeakingMissionsSystemPrompt,
  buildSpeakingMissionsUserPrompt,
  heuristicMissionEval,
  parseSpeakingMissionsResponse,
  speakingMissionsRequestSchema,
} from "@/lib/speaking-missions-api";
import {
  DEFAULT_PART1_MISSIONS,
  DEFAULT_PART3_MISSIONS,
  sanitizePart1Missions,
  type SpeakingMission,
} from "@/lib/speaking-missions";
import { inferSpeakingTopicVocab } from "@/lib/speaking-topic-vocab";

function missionsModel(): string {
  return (
    process.env.OPENAI_SPEAKING_MISSIONS_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = speakingMissionsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const locale = parsed.data.locale ?? "en";
  const part = parsed.data.part as SpeakingPart;

  if (parsed.data.action === "topic_vocab") {
    const staticVocab = inferSpeakingTopicVocab(
      parsed.data.questionText,
      part,
      locale,
    );

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        ok: true,
        topicLabel: staticVocab.topicLabel,
        ideas: staticVocab.ideas,
        reasons: staticVocab.reasons,
        fallback: true,
      });
    }

    const openai = createOpenAI({ apiKey });
    try {
      const response = await openai.chat.completions.create({
        model: missionsModel(),
        temperature: 0.4,
        messages: [
          { role: "system", content: buildSpeakingMissionsSystemPrompt(locale) },
          { role: "user", content: buildSpeakingMissionsUserPrompt(parsed.data) },
        ],
        response_format: { type: "json_object" },
        max_tokens: 700,
      });

      const raw = response.choices[0]?.message?.content?.trim();
      if (!raw) {
        throw new Error("empty_response");
      }

      const { topicLabel, ideas, reasons, words } = parseSpeakingMissionsResponse(raw);
      if (!ideas?.length && !reasons?.length && !words?.length) {
        throw new Error("empty_ideas");
      }

      if (ideas?.length || reasons?.length) {
        return NextResponse.json({
          ok: true,
          topicLabel: topicLabel ?? staticVocab.topicLabel,
          ideas: (ideas ?? []).slice(0, 8),
          reasons: (reasons ?? []).slice(0, 8),
        });
      }

      const mid = Math.max(1, Math.ceil((words?.length ?? 0) / 2));
      return NextResponse.json({
        ok: true,
        topicLabel: topicLabel ?? staticVocab.topicLabel,
        ideas: words!.slice(0, mid),
        reasons: words!.slice(mid),
      });
    } catch (e) {
      console.error("ielts-speaking/missions topic_vocab", e);
      return NextResponse.json({
        ok: true,
        topicLabel: staticVocab.topicLabel,
        ideas: staticVocab.ideas,
        reasons: staticVocab.reasons,
        fallback: true,
      });
    }
  }

  if (parsed.data.action === "evaluate") {
    const missions =
      parsed.data.missions ??
      (part === "1"
        ? DEFAULT_PART1_MISSIONS
        : part === "3"
          ? DEFAULT_PART3_MISSIONS
          : []);
    const transcript = parsed.data.transcript?.trim() ?? "";

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey || !transcript) {
      return NextResponse.json({
        ok: true,
        evaluations: heuristicMissionEval(missions, transcript, part),
        fallback: true,
      });
    }

    const openai = createOpenAI({ apiKey });
    try {
      const response = await openai.chat.completions.create({
        model: missionsModel(),
        temperature: 0.3,
        messages: [
          { role: "system", content: buildSpeakingMissionsSystemPrompt(locale) },
          { role: "user", content: buildSpeakingMissionsUserPrompt(parsed.data) },
        ],
        response_format: { type: "json_object" },
        max_tokens: 800,
      });

      const raw = response.choices[0]?.message?.content?.trim();
      if (!raw) {
        throw new Error("empty_response");
      }

      const { evaluations } = parseSpeakingMissionsResponse(
        raw,
        missions.map((m) => m.id),
      );
      return NextResponse.json({ ok: true, evaluations });
    } catch (e) {
      console.error("ielts-speaking/missions evaluate", e);
      return NextResponse.json({
        ok: true,
        evaluations: heuristicMissionEval(missions, transcript, part),
        fallback: true,
      });
    }
  }

  if (parsed.data.action === "generate" && part === "2") {
    return NextResponse.json(
      { error: "Part 2 uses fixed guide — no generate action" },
      { status: 400 },
    );
  }

  if (parsed.data.action !== "generate") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const fallback: SpeakingMission[] =
    part === "1" ? DEFAULT_PART1_MISSIONS : DEFAULT_PART3_MISSIONS;

  if (!apiKey) {
    return NextResponse.json({ ok: true, missions: fallback, fallback: true });
  }

  const openai = createOpenAI({ apiKey });
  try {
    const response = await openai.chat.completions.create({
      model: missionsModel(),
      temperature: 0.4,
      messages: [
        { role: "system", content: buildSpeakingMissionsSystemPrompt(locale) },
        { role: "user", content: buildSpeakingMissionsUserPrompt(parsed.data) },
      ],
      response_format: { type: "json_object" },
      max_tokens: 600,
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) {
      return NextResponse.json({ ok: true, missions: fallback, fallback: true });
    }

    const { missions } = parseSpeakingMissionsResponse(raw);
    if (!missions?.length) {
      return NextResponse.json({ ok: true, missions: fallback, fallback: true });
    }

    const trimmed =
      part === "1"
        ? sanitizePart1Missions(missions).slice(0, 4)
        : missions.slice(0, 4);

    return NextResponse.json({
      ok: true,
      missions: trimmed.length ? trimmed : fallback,
    });
  } catch (e) {
    console.error("ielts-speaking/missions generate", e);
    return NextResponse.json({ ok: true, missions: fallback, fallback: true });
  }
}
