import OpenAI from "openai";
import {
  buildArticlePassageText,
  buildArticleReadingQuizSystemPrompt,
  buildArticleReadingQuizUserPrompt,
  htmlToArticleParagraphs,
  maxTokensForArticleReadingQuiz,
  parseArticleReadingQuizResponse,
  type ArticleReadingQuiz,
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
): Promise<ArticleReadingQuiz | null> {
  const paragraphs = htmlToArticleParagraphs(html);
  const passage = buildArticlePassageText(paragraphs);
  if (passage.length < 200) return null;

  const response = await openai.chat.completions.create({
    model: articleQuizModel(),
    temperature: 0.45,
    messages: [
      { role: "system", content: buildArticleReadingQuizSystemPrompt() },
      {
        role: "user",
        content: buildArticleReadingQuizUserPrompt(title, passage, locale),
      },
    ],
    response_format: { type: "json_object" },
    max_tokens: maxTokensForArticleReadingQuiz(),
  });

  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) return null;
  return parseArticleReadingQuizResponse(raw);
}
