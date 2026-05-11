import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

type CacheEntry = { at: number; value: string };
const TRANSLATE_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const translateCache = new Map<string, CacheEntry>();
function cacheGet(key: string): string | null {
    const hit = translateCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > TRANSLATE_CACHE_TTL_MS) {
        translateCache.delete(key);
        return null;
    }
    return hit.value;
}
function cacheSet(key: string, value: string) {
    translateCache.set(key, { at: Date.now(), value });
    if (translateCache.size > 1000) {
        const first = translateCache.keys().next().value as string | undefined;
        if (first) translateCache.delete(first);
    }
}
const requestSchema = z.object({
    text: z.string().min(1),
    sourceLang: z.string().optional(),
    targetLang: z.string().optional(),
    context: z.string().optional(),
});
export async function POST(req: Request) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
    }
    try {
        const body = await req.json();
        const parsed = requestSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: "Invalid request: text required" }, { status: 400 });
        }
        const { text, sourceLang = "Vietnamese", targetLang = "English", context } = parsed.data;
        const trimmed = text.trim();
        if (!trimmed) {
            return NextResponse.json({ translation: "" });
        }

        const cacheKey = `${sourceLang}→${targetLang}:${trimmed}${context ? `:ctx:${context.slice(0, 100)}` : ""}`;
        const hit = cacheGet(cacheKey);
        if (hit != null) {
            return NextResponse.json({ translation: hit });
        }

        const openai = new OpenAI({ apiKey });
        const messages: { role: "system" | "user"; content: string }[] = context
            ? [
                {
                    role: "system",
                    content: `You are a translator. Translate the word or phrase from ${sourceLang} to ${targetLang}. Use the provided context sentence to determine the exact meaning in context. Reply with ONLY the translated text, no explanations.`,
                },
                {
                    role: "user",
                    content: `Word/phrase: "${trimmed}"\nContext: ${context}`,
                },
            ]
            : [
                {
                    role: "system",
                    content: `You are a translator. Translate the user's text from ${sourceLang} to ${targetLang}. Reply with ONLY the translated text, no explanations. Preserve tone and natural phrasing.`,
                },
                {
                    role: "user",
                    content: trimmed,
                },
            ];
        const response = await openai.chat.completions.create({
            model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
            messages,
            max_tokens: 500,
        });
        const translation = response.choices?.[0]?.message?.content?.trim() ?? "";
        cacheSet(cacheKey, translation);
        return NextResponse.json({ translation });
    }
    catch (error: unknown) {
        console.error("Translate API failed:", error);
        const err = error as {
            status?: number;
            message?: string;
        };
        let message = "Translation failed.";
        if (err?.status === 401)
            message = "Invalid API key.";
        if (err?.status === 429)
            message = "Rate limit exceeded. Try again in a moment.";
        return NextResponse.json({ error: message }, { status: err?.status && err.status >= 400 && err.status < 600 ? err.status : 500 });
    }
}
