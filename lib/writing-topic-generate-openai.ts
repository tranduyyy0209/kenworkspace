import OpenAI from "openai";
import { enrichWritingPromptsWithDiagrams } from "@/lib/writing-topic-enrich-diagrams";
import {
  buildTopicGenerateSystemPrompt,
  buildTopicPredictedWebPrompt,
  buildTopicPromptsPrompt,
  maxTokensForWritingTopicGenerate,
  parseGeneratedPrompts,
  type GeneratedWritingPrompt,
} from "@/lib/writing-topic-generate-api";

function topicGenerateModel(): string {
  return (
    process.env.OPENAI_WRITING_TOPIC_GENERATE_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

async function chatGenerate(
  openai: OpenAI,
  userPrompt: string,
): Promise<GeneratedWritingPrompt[] | null> {
  const response = await openai.chat.completions.create({
    model: topicGenerateModel(),
    temperature: 0.55,
    messages: [
      { role: "system", content: buildTopicGenerateSystemPrompt() },
      { role: "user", content: userPrompt },
    ],
    response_format: { type: "json_object" },
    max_tokens: maxTokensForWritingTopicGenerate(),
  });

  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) return null;
  return parseGeneratedPrompts(raw);
}

export async function generateWritingTopicPrompts(
  openai: OpenAI,
  topicName: string,
  locale: "en" | "vi",
): Promise<GeneratedWritingPrompt[] | null> {
  const webPrompt = buildTopicPredictedWebPrompt(topicName, locale);

  try {
    const response = await openai.responses.create({
      model: topicGenerateModel(),
      tools: [{ type: "web_search_preview" }],
      input: [
        {
          role: "system",
          content: `${buildTopicGenerateSystemPrompt()} Use web search results when available.`,
        },
        { role: "user", content: webPrompt },
      ],
    });
    const raw = response.output_text?.trim();
    if (raw) {
      const parsed = parseGeneratedPrompts(raw);
      if (parsed?.length) return parsed;
    }
  } catch (e) {
    console.warn("writing topic-generate web search failed, falling back", e);
  }

  return chatGenerate(openai, buildTopicPromptsPrompt(topicName, locale));
}

export async function generateWritingTopicPromptsReady(
  openai: OpenAI,
  topicName: string,
  locale: "en" | "vi",
): Promise<GeneratedWritingPrompt[] | null> {
  const prompts = await generateWritingTopicPrompts(openai, topicName, locale);
  if (!prompts?.length) return null;
  return enrichWritingPromptsWithDiagrams(openai, prompts, locale);
}
