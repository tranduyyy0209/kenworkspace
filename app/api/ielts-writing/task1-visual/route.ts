import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { generateTask1ChartImageUrl } from "@/lib/writing-task1-chart/generate-visual";
import { task1VisualRequestSchema } from "@/lib/writing-task1-chart-api";

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = task1VisualRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI not configured" }, { status: 503 });
  }

  const locale = parsed.data.locale ?? "en";
  const openai = createOpenAI({ apiKey });

  try {
    const imageUrl = await generateTask1ChartImageUrl(
      openai,
      parsed.data.promptText,
      parsed.data.chartType,
      locale,
    );
    if (!imageUrl) {
      return NextResponse.json(
        { error: "Could not parse chart spec" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      imageUrl,
    });
  } catch (e) {
    console.error("ielts-writing/task1-visual", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
