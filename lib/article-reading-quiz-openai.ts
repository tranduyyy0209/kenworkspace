import OpenAI from "openai";
import {
  buildArticlePassageText,
  buildArticleReadingQuizSystemPrompt,
  buildArticleReadingQuizUserPrompt,
  htmlToArticleParagraphs,
  maxTokensForArticleReadingQuiz,
  parseArticleReadingQuizResponse,
  resolveArticleReadingQuizTypes,
  type ArticleReadingQuiz,
  type ArticleReadingQuizTypes,
} from "@/lib/article-reading-quiz-api";

function articleQuizModel(): string {
  return (
    process.env.OPENAI_ARTICLE_READING_QUIZ_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function generateArticleReadingQuiz(
  openai: OpenAI,
  title: string,
  html: string,
  locale: "en" | "vi",
  types?: Partial<ArticleReadingQuizTypes>,
): Promise<ArticleReadingQuiz | null> {
  const enabledTypes = resolveArticleReadingQuizTypes(types);
  const paragraphs = htmlToArticleParagraphs(html);
  const passage = buildArticlePassageText(paragraphs);
  if (passage.length < 200) return null;

  const requestQuiz = async (repair = false) => {
    const response = await openai.chat.completions.create({
      model: articleQuizModel(),
      temperature: repair ? 0.2 : 0.45,
      messages: [
        { role: "system", content: buildArticleReadingQuizSystemPrompt() },
        {
          role: "user",
          content: buildArticleReadingQuizUserPrompt(
            title,
            passage,
            locale,
            enabledTypes,
          ),
        },
        ...(repair
          ? [
              {
                role: "user" as const,
                content:
                  "Your previous JSON was invalid. Return valid JSON only. Keep every evidence field under 25 words. Every sentenceCompletion answer must be 1 or 2 words from the passage — never 3+ words (not 'health and safety'; use 'player safety' or similar).",
              },
            ]
          : []),
      ],
      response_format: { type: "json_object" },
      max_tokens: maxTokensForArticleReadingQuiz(enabledTypes),
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) return null;
    return parseArticleReadingQuizResponse(raw);
  };

  const first = await requestQuiz(false);
  if (first) return first;
  return requestQuiz(true);
}
