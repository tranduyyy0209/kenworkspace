/**
 * The 8 test-taking rules distilled from the user's IELTS mistake log.
 * Every logged mistake is tagged with one rule (or a non-rule category), so the
 * page can show which rule is broken most often.
 */

export type IeltsMistakeRuleId =
  | "tfng-not-given"
  | "tfng-false"
  | "tfng-same-words"
  | "but-actually"
  | "plan-vs-done"
  | "numbers"
  | "question-focus"
  | "final-check";

/** Not rules: paraphrase / vocabulary gaps become review cards, "other" is free-form. */
export type IeltsMistakeCategory = IeltsMistakeRuleId | "paraphrase" | "vocab" | "other";

export type IeltsMistakeLocale = "en" | "vi";

type RuleText = { title: string; detail: string };

export type IeltsMistakeRule = {
  id: IeltsMistakeRuleId;
  /** Which part of the test the rule is about. */
  group: "reading-tfng" | "listening" | "both";
  /** The rule itself (one line, read before every test) and concrete signals from past mistakes. */
  text: Record<IeltsMistakeLocale, RuleText>;
};

export const IELTS_MISTAKE_RULES: readonly IeltsMistakeRule[] = [
  {
    id: "tfng-not-given",
    group: "reading-tfng",
    text: {
      en: {
        title: "The statement adds something the passage doesn't say → NOT GIVEN",
        detail:
          "Watch for most / only / all / rapidly…, or a result the passage never mentions.",
      },
      vi: {
        title: "Câu hỏi thêm ý mà bài không có → NOT GIVEN",
        detail:
          "Câu hỏi có most / only / all / rapidly…, hoặc suy thêm một kết quả mà bài không nhắc tới.",
      },
    },
  },
  {
    id: "tfng-false",
    group: "reading-tfng",
    text: {
      en: {
        title: "The passage covers it but says something different → FALSE",
        detail:
          "A direct contradiction, a comparison with a different subject, or the passage lists other factors too (so it isn't the only one).",
      },
      vi: {
        title: "Bài có nói tới nhưng nói khác đi → FALSE",
        detail:
          "Nói ngược hẳn, so sánh khác đối tượng, hoặc bài liệt kê thêm yếu tố khác (không phải duy nhất).",
      },
    },
  },
  {
    id: "tfng-same-words",
    group: "reading-tfng",
    text: {
      en: {
        title: "Matching words don't make it TRUE",
        detail: "Check negatives (never / not / no longer) and the verb tense before you choose.",
      },
      vi: {
        title: "Thấy từ giống chưa chắc là TRUE",
        detail: "Đọc kỹ từ phủ định never / not / no longer và thì của động từ trước khi chọn.",
      },
    },
  },
  {
    id: "but-actually",
    group: "listening",
    text: {
      en: {
        title: "Hearing the keyword isn't enough: wait for but / actually / however",
        detail: "Speakers often mention the wrong option first, then correct it.",
      },
      vi: {
        title: "Nghe keyword chưa khoanh, chờ qua but / actually / however",
        detail: "Người nói hay nhắc phương án sai trước rồi mới sửa lại.",
      },
    },
  },
  {
    id: "plan-vs-done",
    group: "listening",
    text: {
      en: {
        title: "Tell plans apart from things already done",
        detail: "planning to / looking into / possibility = not done yet; decided / have done = done.",
      },
      vi: {
        title: "Phân biệt đang dự định và đã làm",
        detail: "planning to / looking into / possibility = chưa làm; decided / have done = đã làm.",
      },
    },
  },
  {
    id: "numbers",
    group: "listening",
    text: {
      en: {
        title: "Easily confused numbers: listen for the stress",
        detail: "13 / 30, 15 / 50, 215 / 250: -teen is stressed at the end, -ty at the start.",
      },
      vi: {
        title: "Số dễ nhầm: nghe trọng âm",
        detail: "13 / 30, 15 / 50, 215 / 250: đuôi -teen nhấn ở cuối, -ty nhấn ở đầu.",
      },
    },
  },
  {
    id: "question-focus",
    group: "both",
    text: {
      en: {
        title: "Read the question closely: WHO / WHAT / WHEN, and which WORD TYPE fits the gap",
        detail:
          "Find the subject before reading / listening; look at the words around the gap to tell noun from adjective; answers follow the question order.",
      },
      vi: {
        title: "Đọc kỹ câu hỏi: hỏi AI / CÁI GÌ / LÚC NÀO, chỗ trống cần TỪ LOẠI gì",
        detail:
          "Xác định đối tượng trước khi đọc / nghe; nhìn từ đứng trước / sau để biết cần danh từ hay tính từ; đáp án đi theo thứ tự câu hỏi.",
      },
    },
  },
  {
    id: "final-check",
    group: "both",
    text: {
      en: {
        title: "Check before you write it down: spelling, -s, word limit",
        detail:
          "A countable noun with no a / the usually needs -s; re-read the word to be sure of its meaning (dogs, not ducks).",
      },
      vi: {
        title: "Soát trước khi chép: chính tả, -s, giới hạn số từ",
        detail:
          "Danh từ đếm được không có a / the thường cần -s; đọc lại từ để chắc đúng nghĩa (dogs, không phải ducks).",
      },
    },
  },
];

export const IELTS_MISTAKE_RULE_IDS = IELTS_MISTAKE_RULES.map((r) => r.id);

export const IELTS_MISTAKE_RULE_GROUP_LABELS: Record<
  IeltsMistakeRule["group"],
  Record<IeltsMistakeLocale, string>
> = {
  "reading-tfng": { en: "Reading T/F/NG", vi: "Reading T/F/NG" },
  listening: { en: "Listening", vi: "Listening" },
  both: { en: "Both", vi: "Cả hai" },
};

export const IELTS_MISTAKE_CATEGORY_LABELS: Record<
  IeltsMistakeCategory,
  Record<IeltsMistakeLocale, string>
> = {
  "tfng-not-given": { en: "NOT GIVEN", vi: "NOT GIVEN" },
  "tfng-false": { en: "FALSE (says otherwise)", vi: "FALSE (nói khác)" },
  "tfng-same-words": { en: "Same words ≠ TRUE", vi: "Từ giống ≠ TRUE" },
  "but-actually": { en: "but / actually trap", vi: "Bẫy but / actually" },
  "plan-vs-done": { en: "Planned vs done", vi: "Dự định vs đã làm" },
  numbers: { en: "Confusable numbers", vi: "Số dễ nhầm" },
  "question-focus": { en: "Read the question", vi: "Đọc kỹ câu hỏi" },
  "final-check": { en: "Spelling / -s check", vi: "Soát chính tả / -s" },
  paraphrase: { en: "Paraphrase", vi: "Paraphrase" },
  vocab: { en: "New word", vi: "Từ vựng mới" },
  other: { en: "Other", vi: "Khác" },
};

export const IELTS_MISTAKE_CATEGORIES = Object.keys(
  IELTS_MISTAKE_CATEGORY_LABELS,
) as IeltsMistakeCategory[];

export function categoryLabel(category: IeltsMistakeCategory, locale: IeltsMistakeLocale): string {
  return IELTS_MISTAKE_CATEGORY_LABELS[category]?.[locale] ?? category;
}

export function isIeltsMistakeCategory(v: unknown): v is IeltsMistakeCategory {
  return typeof v === "string" && v in IELTS_MISTAKE_CATEGORY_LABELS;
}

export function ruleNumber(id: IeltsMistakeCategory): number | null {
  const i = IELTS_MISTAKE_RULE_IDS.indexOf(id as IeltsMistakeRuleId);
  return i >= 0 ? i + 1 : null;
}
