import { createOpenAI } from "@/lib/openai-client";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

function usageNoteModel(): string {
  return (
    process.env.OPENAI_VOCAB_YOUTUBE_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o-mini"
  );
}

export async function explainVocabInVideoContext(
  word: string,
  targetLine: string,
  contextParagraphs: string[],
): Promise<string> {
  if (!process.env.OPENAI_API_KEY) return "";

  const context = contextParagraphs.join("\n").trim();
  if (!context) return "";

  try {
    const resp = await openai.chat.completions.create({
      model: usageNoteModel(),
      temperature: 0.25,
      max_tokens: 100,
      messages: [
        {
          role: "system",
          content:
            "You help English learners understand a word in real video context. Reply in 1–2 short plain sentences. Say why the word is used here and what it means in this sentence. No bullet points, no band scores, no exam tips.",
        },
        {
          role: "user",
          content: `Word: ${word.trim()}
Target line: ${targetLine.trim()}
Surrounding transcript:
${context}

Why is "${word.trim()}" used here?`,
        },
      ],
    });
    return resp.choices[0]?.message?.content?.trim() ?? "";
  } catch {
    return "";
  }
}
