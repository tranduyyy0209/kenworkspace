import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import type { DictionaryEntry } from "@/lib/types";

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
  vietnamese: z.string().default(""),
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

/** Same dictionary payload as POST `/api/define` (OpenAI structured output). */
export async function fetchDictionaryEntryFromOpenAI(
  word: string,
  apiKey = process.env.OPENAI_API_KEY,
): Promise<DictionaryEntry> {
  if (!apiKey?.trim()) {
    throw new Error("Missing OPENAI_API_KEY");
  }
  const trimmed = word.trim();
  const openai = createOpenAI({ apiKey });
  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    input: [
      {
        role: "system",
        content:
          "You are a concise English dictionary assistant. Return only practical data for learners. For words with multiple parts of speech (e.g. 'play' as verb and noun), return ONE sense per part of speech. Keep meanings easy to understand. Include US IPA in slash format like /pleɪ/. Use CEFR level A1–C2. Part-of-speech labels: n, v, adj, adv, prep, pron, conj, det, interj, phrase, other.",
      },
      {
        role: "user",
        content: `Give ALL common parts of speech for the English word "${trimmed}". Also provide wordFamily (2–6 words, add (n)/(v)/(adj)/(adv) when not base form). For each sense include: vietnamese (short Vietnamese meaning for a learner, 1–4 words, comma-separated if several), collocations (common word pairs e.g. "heavy rain", "take a break", max 6), phrasalVerbs (e.g. "give up", "take off", only if the word has phrasal verbs, max 5). Return valid JSON: { "word": "${trimmed}", "wordFamily": [...], "senses": [ { "partOfSpeech", "level", "ipaUs", "meaning", "vietnamese", "collocations", "phrasalVerbs", "synonyms", "antonyms", "examples" }, ... ] }. Include at least one sense. Max 6 synonyms, 4 antonyms and 2 short examples per sense.`,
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
                  vietnamese: { type: "string" },
                  collocations: { type: "array", items: { type: "string" } },
                  phrasalVerbs: { type: "array", items: { type: "string" } },
                  synonyms: { type: "array", items: { type: "string" } },
                  antonyms: { type: "array", items: { type: "string" } },
                  examples: { type: "array", items: { type: "string" } },
                },
                required: [
                  "partOfSpeech",
                  "level",
                  "ipaUs",
                  "meaning",
                  "vietnamese",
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
  return resultSchema.parse(json) as DictionaryEntry;
}

/**
 * Core lookup only (meaning, Vietnamese, IPA, one example): about twice as
 * fast as the full entry, so the add-word popup can show something while
 * the full lookup (synonyms, collocations…) is still running.
 */
export async function fetchQuickDictionaryEntry(
  word: string,
  apiKey = process.env.OPENAI_API_KEY,
): Promise<DictionaryEntry> {
  if (!apiKey?.trim()) throw new Error("Missing OPENAI_API_KEY");
  const trimmed = word.trim();
  const openai = createOpenAI({ apiKey });
  const pos = ["n", "v", "adj", "adv", "prep", "pron", "conj", "det", "interj", "phrase", "other"];
  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    input: [
      {
        role: "user",
        content: `Learner dictionary for the English word "${trimmed}". One sense per common part of speech. meaning: short plain English; vietnamese: 1–4 words, comma-separated if several; ipaUs in slashes; level A1–C2; one short example.`,
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "quick_entry",
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["senses"],
          properties: {
            senses: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["partOfSpeech", "level", "ipaUs", "meaning", "vietnamese", "example"],
                properties: {
                  partOfSpeech: { type: "string", enum: pos },
                  level: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
                  ipaUs: { type: "string" },
                  meaning: { type: "string" },
                  vietnamese: { type: "string" },
                  example: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  });
  const parsed = JSON.parse(response.output_text) as {
    senses: { partOfSpeech: string; level: string; ipaUs: string; meaning: string; vietnamese: string; example: string }[];
  };
  const senses = (parsed.senses ?? []).filter((s) => s.meaning?.trim());
  if (!senses.length) throw new Error("Empty quick lookup");
  return {
    word: trimmed,
    wordFamily: [],
    senses: senses.map((s) => ({
      partOfSpeech: s.partOfSpeech as DictionaryEntry["senses"][number]["partOfSpeech"],
      level: s.level as DictionaryEntry["senses"][number]["level"],
      ipaUs: s.ipaUs,
      meaning: s.meaning,
      vietnamese: s.vietnamese,
      collocations: [],
      phrasalVerbs: [],
      synonyms: [],
      antonyms: [],
      examples: s.example?.trim() ? [s.example.trim()] : [],
    })),
  };
}
