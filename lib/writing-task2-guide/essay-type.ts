export type Task2EssayType =
  | "opinion"
  | "discussion"
  | "advantages_disadvantages"
  | "problem_solution"
  | "two_part";

export type Task2EssayTypeMeta = {
  type: Task2EssayType;
  labelEn: string;
  labelVi: string;
  questionAsksEn: string[];
  questionAsksVi: string[];
  quizCorrectEn: string;
  quizCorrectVi: string;
  quizDistractorsEn: string[];
  quizDistractorsVi: string[];
};

const META: Record<Task2EssayType, Task2EssayTypeMeta> = {
  opinion: {
    type: "opinion",
    labelEn: "Opinion Essay",
    labelVi: "Bài Opinion",
    questionAsksEn: ["What is your opinion?", "To what extent do you agree or disagree?"],
    questionAsksVi: ["Ý kiến của bạn là gì?", "Bạn đồng ý/không đồng ý đến mức nào?"],
    quizCorrectEn: "Give your opinion with reasons and examples",
    quizCorrectVi: "Nêu quan điểm của bạn kèm lý do và ví dụ",
    quizDistractorsEn: [
      "Discuss both sides without giving your view",
      "List advantages and disadvantages only",
      "Describe a problem without solutions",
    ],
    quizDistractorsVi: [
      "Thảo luận hai quan điểm mà không nêu ý kiến",
      "Chỉ liệt kê ưu nhược điểm",
      "Mô tả vấn đề mà không đưa giải pháp",
    ],
  },
  discussion: {
    type: "discussion",
    labelEn: "Discussion Essay",
    labelVi: "Bài Discussion",
    questionAsksEn: [
      "Discuss both views",
      "Give your own opinion",
    ],
    questionAsksVi: [
      "Thảo luận cả hai quan điểm",
      "Nêu ý kiến của bạn",
    ],
    quizCorrectEn: "Discuss both sides and give your own opinion",
    quizCorrectVi: "Thảo luận hai quan điểm và nêu ý kiến của bạn",
    quizDistractorsEn: [
      "Only give your opinion in the introduction",
      "Write two unrelated paragraphs",
      "Ignore one side of the argument",
    ],
    quizDistractorsVi: [
      "Chỉ nêu ý kiến ở mở bài",
      "Viết hai đoạn không liên quan",
      "Bỏ qua một quan điểm",
    ],
  },
  advantages_disadvantages: {
    type: "advantages_disadvantages",
    labelEn: "Advantages / Disadvantages Essay",
    labelVi: "Bài Advantages / Disadvantages",
    questionAsksEn: [
      "What are the advantages and disadvantages?",
      "Do advantages outweigh disadvantages? (if asked)",
    ],
    questionAsksVi: [
      "Ưu điểm và nhược điểm là gì?",
      "Ưu điểm có lớn hơn nhược điểm không? (nếu đề hỏi)",
    ],
    quizCorrectEn: "Discuss advantages and disadvantages (and your view if required)",
    quizCorrectVi: "Thảo luận ưu và nhược điểm (và quan điểm nếu đề yêu cầu)",
    quizDistractorsEn: [
      "Only describe advantages",
      "Give solutions to a problem",
      "Write a story from your experience",
    ],
    quizDistractorsVi: [
      "Chỉ nêu ưu điểm",
      "Đưa giải pháp cho vấn đề",
      "Kể chuyện cá nhân",
    ],
  },
  problem_solution: {
    type: "problem_solution",
    labelEn: "Problem / Solution Essay",
    labelVi: "Bài Problem / Solution",
    questionAsksEn: ["What problems does this cause?", "What solutions can you suggest?"],
    questionAsksVi: ["Vấn đề gì xảy ra?", "Giải pháp nào bạn đề xuất?"],
    quizCorrectEn: "Explain the problem(s) and suggest practical solution(s)",
    quizCorrectVi: "Giải thích vấn đề và đề xuất giải pháp thực tế",
    quizDistractorsEn: [
      "Only discuss causes with no solutions",
      "Give your personal opinion about the topic only",
      "Compare two unrelated topics",
    ],
    quizDistractorsVi: [
      "Chỉ nói nguyên nhân, không có giải pháp",
      "Chỉ nêu ý kiến cá nhân",
      "So sánh hai chủ đề không liên quan",
    ],
  },
  two_part: {
    type: "two_part",
    labelEn: "Two-part Question Essay",
    labelVi: "Bài Two-part Question",
    questionAsksEn: ["Answer both parts of the question clearly"],
    questionAsksVi: ["Trả lời rõ cả hai phần của câu hỏi"],
    quizCorrectEn: "Answer both questions in the prompt with reasons/examples",
    quizCorrectVi: "Trả lời cả hai câu hỏi trong đề, có lý do/ví dụ",
    quizDistractorsEn: [
      "Answer only the first question",
      "Write a general essay without addressing both parts",
      "Copy the prompt without answering",
    ],
    quizDistractorsVi: [
      "Chỉ trả lời câu hỏi đầu",
      "Viết chung chung, không trả lời đủ hai phần",
      "Paraphrase đề mà không trả lời",
    ],
  },
};

export function getTask2EssayTypeMeta(type: Task2EssayType): Task2EssayTypeMeta {
  return META[type];
}

export function detectTask2EssayType(prompt: string): Task2EssayType {
  const p = prompt.toLowerCase();

  if (
    /discuss both (views|sides|opinions)/.test(p) ||
    (/discuss/.test(p) && /both/.test(p) && /opinion/.test(p))
  ) {
    return "discussion";
  }
  if (
    /advantages and disadvantages|advantages outweigh|disadvantages outweigh/.test(p)
  ) {
    return "advantages_disadvantages";
  }
  if (
    (/problem/.test(p) && /solution/.test(p)) ||
    /what problems|what measures|how can.*solve|ways to solve/.test(p)
  ) {
    return "problem_solution";
  }
  if (
    /agree or disagree|to what extent|what is your opinion|do you agree/.test(p)
  ) {
    return "opinion";
  }

  const questionMarks = (prompt.match(/\?/g) ?? []).length;
  if (questionMarks >= 2 || /why.*\?.*what|what.*\?.*why/.test(p.replace(/\s+/g, " "))) {
    return "two_part";
  }

  return "opinion";
}

export function buildAnalysisQuiz(
  type: Task2EssayType,
  locale: "en" | "vi",
): { options: string[]; correctIndex: number } {
  const meta = META[type];
  const correct = locale === "vi" ? meta.quizCorrectVi : meta.quizCorrectEn;
  const distractors =
    locale === "vi" ? meta.quizDistractorsVi : meta.quizDistractorsEn;
  const options = [correct, ...distractors.slice(0, 3)];
  return { options, correctIndex: 0 };
}
