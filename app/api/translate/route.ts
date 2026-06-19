import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import { z } from "zod";
import type { TranslationLookupResult } from "@/lib/types";

type CacheEntry = { at: number; value: string | TranslationLookupResult };
const TRANSLATE_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const translateCache = new Map<string, CacheEntry>();

function cacheGet(key: string): string | TranslationLookupResult | null {
    const hit = translateCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > TRANSLATE_CACHE_TTL_MS) {
        translateCache.delete(key);
        return null;
    }
    return hit.value;
}
function cacheSet(key: string, value: string | TranslationLookupResult) {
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
    detailed: z.boolean().optional(),
});

const partOfSpeechEnum = z.enum([
    "n",
    "v",
    "adj",
    "adv",
    "prep",
    "pron",
    "conj",
    "det",
    "interj",
    "phrase",
    "other",
]);

const detailedResultSchema = z.object({
    translation: z.string().min(1),
    ipaUs: z.string().optional(),
    senses: z
        .array(
            z.object({
                partOfSpeech: partOfSpeechEnum,
                meaning: z.string().min(1),
                note: z.string().optional(),
                examples: z.array(z.string()).default([]),
            }),
        )
        .min(1),
    contextTranslation: z.string().optional(),
    relatedWords: z.array(z.string()).default([]),
    register: z.string().optional(),
});

const DETAILED_JSON_SCHEMA = {
    type: "object" as const,
    additionalProperties: false,
    properties: {
        translation: { type: "string", description: "Best translation for the selection in context" },
        ipaUs: {
            type: "string",
            description: "US IPA for English headword in slash format, or empty string if N/A",
        },
        senses: {
            type: "array",
            items: {
                type: "object",
                additionalProperties: false,
                properties: {
                    partOfSpeech: {
                        type: "string",
                        enum: ["n", "v", "adj", "adv", "prep", "pron", "conj", "det", "interj", "phrase", "other"],
                    },
                    meaning: { type: "string", description: "Meaning in target language" },
                    note: {
                        type: "string",
                        description: "Short learner note in target language, or empty string",
                    },
                    examples: { type: "array", items: { type: "string" } },
                },
                required: ["partOfSpeech", "meaning", "note", "examples"],
            },
        },
        contextTranslation: {
            type: "string",
            description: "Natural translation of the context sentence, or empty string",
        },
        relatedWords: {
            type: "array",
            items: { type: "string" },
            description:
                "2–5 English synonyms, collocations, or near-phrases for the headword (English only, not translated)",
        },
        register: {
            type: "string",
            description: "Formality or usage note in target language, or empty string",
        },
    },
    required: ["translation", "ipaUs", "senses", "contextTranslation", "relatedWords", "register"],
};

async function translateSimple(
    openai: OpenAI,
    trimmed: string,
    sourceLang: string,
    targetLang: string,
    context?: string,
): Promise<string> {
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
    return response.choices?.[0]?.message?.content?.trim() ?? "";
}

async function translateDetailed(
    openai: OpenAI,
    trimmed: string,
    sourceLang: string,
    targetLang: string,
    context?: string,
): Promise<TranslationLookupResult> {
    const toVietnamese = targetLang.toLowerCase().includes("vietnamese");
    const learnerNote = toVietnamese
        ? "Explain meanings, notes, and register in natural Vietnamese. Examples can be short bilingual (English → Vietnamese) when helpful."
        : "Explain meanings, notes, and register in clear English. Examples can be short bilingual when helpful.";

    const userContent = context
        ? `Word/phrase: "${trimmed}"\nContext sentence: ${context}`
        : `Word/phrase: "${trimmed}"`;

    const response = await openai.responses.create({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: [
            {
                role: "system",
                content: [
                    `You help ${sourceLang} learners understand vocabulary when reading.`,
                    `Translate "${trimmed}" from ${sourceLang} to ${targetLang}.`,
                    context
                        ? "Use the context sentence to pick the best sense and fill contextTranslation with a natural full-sentence translation."
                        : "If multiple common senses exist, list up to 3 (one per part of speech when relevant).",
                    learnerNote,
                    "Include ipaUs only when the source is English.",
                    "relatedWords: 2–5 useful English synonyms, collocations, or set phrases for the headword — ALWAYS in English (never Vietnamese), even when translation and senses are in Vietnamese.",
                ].join(" "),
            },
            { role: "user", content: userContent },
        ],
        text: {
            format: {
                type: "json_schema",
                name: "translation_lookup",
                schema: DETAILED_JSON_SCHEMA,
            },
        },
    });

    const parsed = detailedResultSchema.parse(JSON.parse(response.output_text));
    return {
        translation: parsed.translation,
        ipaUs: parsed.ipaUs?.trim() || undefined,
        senses: parsed.senses.map((s) => ({
            ...s,
            note: s.note?.trim() || undefined,
        })),
        contextTranslation: parsed.contextTranslation?.trim() || undefined,
        relatedWords: parsed.relatedWords,
        register: parsed.register?.trim() || undefined,
    };
}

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
        const { text, context, detailed } = parsed.data;
        const trimmed = text.trim();
        const hasVietnamese = /[\u00C0-\u1EF9]/.test(trimmed);
        const sourceLang =
            parsed.data.sourceLang ?? (hasVietnamese ? "Vietnamese" : "English");
        const targetLang =
            parsed.data.targetLang ?? (hasVietnamese ? "English" : "Vietnamese");
        if (!trimmed) {
            return NextResponse.json({ translation: "" });
        }

        const useDetailed = detailed === true;
        const cacheKey = `${useDetailed ? "detail:v2:" : ""}${sourceLang}→${targetLang}:${trimmed}${context ? `:ctx:${context.slice(0, 100)}` : ""}`;
        const hit = cacheGet(cacheKey);
        if (hit != null) {
            if (typeof hit === "string") {
                return NextResponse.json({ translation: hit });
            }
            return NextResponse.json(hit);
        }

        const openAiUser = await requireOpenAiUser(req);
        if (openAiUser instanceof NextResponse) return openAiUser;

        const openai = new OpenAI({ apiKey });

        if (useDetailed) {
            const result = await translateDetailed(openai, trimmed, sourceLang, targetLang, context);
            cacheSet(cacheKey, result);
            return NextResponse.json(result);
        }

        const translation = await translateSimple(openai, trimmed, sourceLang, targetLang, context);
        cacheSet(cacheKey, translation);
        return NextResponse.json({ translation });
    } catch (error: unknown) {
        console.error("Translate API failed:", error);
        const err = error as {
            status?: number;
            message?: string;
        };
        let message = "Translation failed.";
        if (err?.status === 401) message = "Invalid API key.";
        if (err?.status === 429) message = "Rate limit exceeded. Try again in a moment.";
        return NextResponse.json(
            { error: message },
            { status: err?.status && err.status >= 400 && err.status < 600 ? err.status : 500 },
        );
    }
}
