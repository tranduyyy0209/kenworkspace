import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import { articleReadingQuizRequestSchema, articleReadingQuizTypesKey, resolveArticleReadingQuizTypes } from "@/lib/article-reading-quiz-api";
import { generateArticleReadingQuiz } from "@/lib/article-reading-quiz-openai";

const memoryCache = new Map<
  string,
  { at: number; quiz: Awaited<ReturnType<typeof generateArticleReadingQuiz>> }
>();
const MEMORY_TTL_MS = 1000 * 60 * 60; // 1 hour
const BODY_HASH_TTL_MS = 1000 * 60 * 15; // 15 minutes (avoid regen on refresh)
const recentBodyHashes = new Map<string, { at: number; hash: string }>();

function cacheKeyFor(body: {
  title: string;
  sourceUrl?: string;
  html: string;
  typesKey?: string;
}): string {
  const url = body.sourceUrl?.trim() || "";
  const typesSuffix = body.typesKey ? `|${body.typesKey}` : "";
  if (url) return `${url}${typesSuffix}`;
  return `${body.title.trim()}|${body.html.length}|${body.html.slice(0, 120)}${typesSuffix}`;
}

function cheapHash(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (Math.imul(31, h) + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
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

  const parsed = articleReadingQuizRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const locale = parsed.data.locale ?? "en";
  const types = resolveArticleReadingQuizTypes(parsed.data.types);
  const typesKey = articleReadingQuizTypesKey(types);
  const key = cacheKeyFor({ ...parsed.data, typesKey });
  // If the same URL is repeatedly refreshed with same HTML body, reuse cache.
  // This prevents accidental repeated generates (e.g. hot reload / tab restore).
  const bodyHash = cheapHash(`${parsed.data.html.length}:${parsed.data.html.slice(0, 4096)}`);
  const recent = recentBodyHashes.get(key);
  if (recent && Date.now() - recent.at < BODY_HASH_TTL_MS && recent.hash === bodyHash) {
    const hit = memoryCache.get(key);
    if (hit && Date.now() - hit.at < MEMORY_TTL_MS && hit.quiz) {
      return NextResponse.json({ ok: true, quiz: hit.quiz });
    }
  }
  const hit = memoryCache.get(key);
  if (hit && Date.now() - hit.at < MEMORY_TTL_MS && hit.quiz) {
    return NextResponse.json({ ok: true, quiz: hit.quiz });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI not configured" }, { status: 503 });
  }

  const openai = new OpenAI({ apiKey });

  try {
    const quiz = await generateArticleReadingQuiz(
      openai,
      parsed.data.title,
      parsed.data.html,
      locale,
      types,
    );
    if (!quiz) {
      return NextResponse.json(
        { error: "Could not generate quiz" },
        { status: 502 },
      );
    }
    memoryCache.set(key, { at: Date.now(), quiz });
    recentBodyHashes.set(key, { at: Date.now(), hash: bodyHash });
    if (memoryCache.size > 80) {
      const oldest = memoryCache.keys().next().value;
      if (oldest) memoryCache.delete(oldest);
    }
    if (recentBodyHashes.size > 200) {
      const oldest = recentBodyHashes.keys().next().value;
      if (oldest) recentBodyHashes.delete(oldest);
    }
    return NextResponse.json({ ok: true, quiz });
  } catch (e) {
    const status =
      typeof (e as { status?: unknown })?.status === "number"
        ? ((e as { status: number }).status as number)
        : null;
    const code =
      typeof (e as { code?: unknown })?.code === "string"
        ? ((e as { code: string }).code as string)
        : null;
    if (status === 429 || code === "insufficient_quota") {
      return NextResponse.json(
        { error: "insufficient_quota" },
        { status: 429 },
      );
    }
    console.error("ielts-reading/article-quiz", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
