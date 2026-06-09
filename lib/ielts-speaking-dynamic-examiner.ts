export type ExaminerTurnAction = "follow_up" | "next_topic" | "close_part";

export type ExaminerTurnHistoryItem = {
  role: "examiner" | "candidate";
  text: string;
};

export type ExaminerTurnResponse = {
  action: ExaminerTurnAction;
  examinerText: string;
};

export async function fetchExaminerTurn(input: {
  part: "1" | "3";
  anchorQuestion: string;
  topicName?: string;
  candidateAnswer: string;
  history: ExaminerTurnHistoryItem[];
  remainingSec: number;
  followUpCount: number;
}): Promise<ExaminerTurnResponse> {
  const res = await fetch("/api/ielts-speaking/examiner-turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) {
    return { action: "next_topic", examinerText: "" };
  }
  return {
    action: data.action ?? "next_topic",
    examinerText: typeof data.examinerText === "string" ? data.examinerText : "",
  };
}
