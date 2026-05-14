import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import type { DictionaryEntry, DictionarySense } from "@/lib/types";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";

type CacheEntry = { at: number; value: DictionaryEntry };
const DEFINE_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const defineCache = new Map<string, CacheEntry>();
function cacheGet(wordKey: string): DictionaryEntry | null {
    const hit = defineCache.get(wordKey);
    if (!hit) return null;
    if (Date.now() - hit.at > DEFINE_CACHE_TTL_MS) {
        defineCache.delete(wordKey);
        return null;
    }
    return hit.value;
}
function cacheSet(wordKey: string, value: DictionaryEntry) {
    defineCache.set(wordKey, { at: Date.now(), value });
    // keep the map small-ish
    if (defineCache.size > 500) {
        const first = defineCache.keys().next().value as string | undefined;
        if (first) defineCache.delete(first);
    }
}
const requestSchema = z.object({
    word: z.string().min(1),
});
const senseSchema = z.object({
    partOfSpeech: z.enum([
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
    ]),
    level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
    ipaUs: z.string().min(1),
    meaning: z.string().min(1),
    collocations: z.array(z.string()).default([]),
    phrasalVerbs: z.array(z.string()).default([]),
    synonyms: z.array(z.string()).default([]),
    antonyms: z.array(z.string()).default([]),
    examples: z.array(z.string()).default([]),
});
const resultSchema = z.object({
    word: z.string().min(1),
    senses: z.array(senseSchema).min(1),
    wordFamily: z.array(z.string()).optional().default([]),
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
            return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
        }
        const word = parsed.data.word.trim();
        const normalized = word.toLowerCase();
        const cacheHit = cacheGet(normalized);
        if (cacheHit) {
            return NextResponse.json(cacheHit);
        }

        // Fast path: if the user already has this word in their library, reuse it
        // instead of calling OpenAI.
        const user = await getAuthUser(req);
        if (user) {
            const { data } = await supabaseServer
                .from("words")
                .select("word, senses")
                .eq("user_id", user.id)
                .eq("normalized_word", normalized)
                .limit(1)
                .maybeSingle();
            const senses = Array.isArray((data as any)?.senses) ? (data as any).senses : [];
            if (senses.length > 0) {
                const entry: DictionaryEntry = {
                    word: (data as any)?.word ?? word,
                    senses: senses as DictionarySense[],
                };
                cacheSet(normalized, entry);
                return NextResponse.json(entry);
            }
        }

        const openai = new OpenAI({ apiKey });
        const response = await openai.responses.create({
            model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
            input: [
                {
                    role: "system",
                    content: "You are a concise English dictionary assistant. Return only practical data for learners. For words with multiple parts of speech (e.g. 'play' as verb and noun), return ONE sense per part of speech. Keep meanings easy to understand. Include US IPA in slash format like /pleɪ/. Use CEFR level A1–C2. Part-of-speech labels: n, v, adj, adv, prep, pron, conj, det, interj, phrase, other.",
                },
                {
                    role: "user",
                    content: `Give ALL common parts of speech for the English word "${word}". Also provide wordFamily (2–6 words, add (n)/(v)/(adj)/(adv) when not base form). For each sense include: collocations (common word pairs e.g. "heavy rain", "take a break", max 6), phrasalVerbs (e.g. "give up", "take off", only if the word has phrasal verbs, max 5). Return valid JSON: { "word": "${word}", "wordFamily": [...], "senses": [ { "partOfSpeech", "level", "ipaUs", "meaning", "collocations", "phrasalVerbs", "synonyms", "antonyms", "examples" }, ... ] }. Include at least one sense. Max 6 synonyms/antonyms and 3 examples per sense.`,
                },
            ],
            text: {
                format: {
                    type: "json_schema",
                    name: "dictionary_entry",
                    schema: {
                        type: "object",
                        additionalProperties: false,
                        properties: {
                            word: { type: "string" },
                            wordFamily: {
                                type: "array",
                                items: { type: "string" },
                                description: "Related words from same root, e.g. dance, dancer, dancing",
                            },
                            senses: {
                                type: "array",
                                items: {
                                    type: "object",
                                    additionalProperties: false,
                                    properties: {
                                        partOfSpeech: {
                                            type: "string",
                                            enum: [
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
                                            ],
                                        },
                                        level: {
                                            type: "string",
                                            enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
                                        },
                                        ipaUs: { type: "string" },
                                        meaning: { type: "string" },
                                        collocations: {
                                            type: "array",
                                            items: { type: "string" },
                                        },
                                        phrasalVerbs: {
                                            type: "array",
                                            items: { type: "string" },
                                        },
                                        synonyms: {
                                            type: "array",
                                            items: { type: "string" },
                                        },
                                        antonyms: {
                                            type: "array",
                                            items: { type: "string" },
                                        },
                                        examples: {
                                            type: "array",
                                            items: { type: "string" },
                                        },
                                    },
                                    required: [
                                        "partOfSpeech",
                                        "level",
                                        "ipaUs",
                                        "meaning",
                                        "collocations",
                                        "phrasalVerbs",
                                        "synonyms",
                                        "antonyms",
                                        "examples",
                                    ],
                                },
                            },
                        },
                        required: ["word", "wordFamily", "senses"],
                    },
                },
            },
        });
        const raw = response.output_text;
        const json = JSON.parse(raw);
        const result = resultSchema.parse(json);
        cacheSet(normalized, result as DictionaryEntry);

        // Best-effort: persist into the user's word library so the next lookup is instant.
        if (user) {
            void (async () => {
                try {
                    await supabaseServer
                        .from("words")
                        .upsert(
                            {
                                id: crypto.randomUUID(),
                                user_id: user.id,
                                word: result.word,
                                normalized_word: normalized,
                                ipa_us: result.senses?.[0]?.ipaUs ?? "",
                                is_saved: false,
                                part_of_speech: result.senses?.[0]?.partOfSpeech ?? "other",
                                level: result.senses?.[0]?.level ?? "B1",
                                meaning: result.senses?.[0]?.meaning ?? "",
                                synonyms: result.senses?.[0]?.synonyms ?? [],
                                antonyms: result.senses?.[0]?.antonyms ?? [],
                                examples: result.senses?.[0]?.examples ?? [],
                                senses: result.senses ?? [],
                                updated_at: new Date().toISOString(),
                                created_at: new Date().toISOString(),
                            },
                            { onConflict: "user_id,normalized_word" },
                        );
                } catch {
                    // ignore persistence failures (lookup result is still returned)
                }
            })();
        }
        return NextResponse.json(result);
    }
    catch (error) {
        console.error("Define API failed:", error);
        return NextResponse.json({ error: "Could not generate dictionary result" }, { status: 500 });
    }
}
