import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { z } from "zod";
import type { DictionaryEntry, DictionarySense } from "@/lib/types";
import { fetchDictionaryEntryFromOpenAI, fetchQuickDictionaryEntry } from "@/lib/define-word-openai";
import { fetchInstantDictionaryEntry } from "@/lib/define-instant";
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
    /** Core fields only, about twice as fast; answered with `partial: true` and never cached. */
    quick: z.boolean().optional(),
    /** No AI: Free Dictionary + Google translate, well under a second; `partial: true`, may 404. */
    instant: z.boolean().optional(),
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
            const row = data as { word?: string; senses?: unknown } | null;
            const senses = Array.isArray(row?.senses) ? row.senses : [];
            if (senses.length > 0) {
                const entry: DictionaryEntry = {
                    word: row?.word ?? word,
                    senses: senses as DictionarySense[],
                };
                cacheSet(normalized, entry);
                return NextResponse.json(entry);
            }
        }

        if (parsed.data.instant) {
            const instant = await fetchInstantDictionaryEntry(word);
            return instant
                ? NextResponse.json({ ...instant, partial: true })
                : NextResponse.json({ error: "Not in the free dictionary" }, { status: 404 });
        }

        const auth = await requireOpenAiUser(req);
        if (auth instanceof NextResponse) return auth;
        const openAiUser = auth;

        if (parsed.data.quick) {
            const quick = await fetchQuickDictionaryEntry(word, apiKey);
            return NextResponse.json({ ...quick, partial: true });
        }

        const result = await fetchDictionaryEntryFromOpenAI(word, apiKey);
        cacheSet(normalized, result);

        // Best-effort: persist into the user's word library so the next lookup is instant.
        if (openAiUser.id !== "local-dev") {
            void (async () => {
                try {
                    await supabaseServer
                        .from("words")
                        .upsert(
                            {
                                id: crypto.randomUUID(),
                                user_id: openAiUser.id,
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
