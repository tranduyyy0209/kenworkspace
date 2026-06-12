import type { ListeningEngnovateQuestionField } from "./listening-engnovate-scrape";

export function listeningPartForQuestion(qNum: number): 1 | 2 | 3 | 4 {
  if (qNum <= 10) return 1;
  if (qNum <= 20) return 2;
  if (qNum <= 30) return 3;
  return 4;
}

/** section_id in first-seen DOM order → part 1–4 (legacy helper). */
export function buildListeningSectionPartMap(
  questions: ListeningEngnovateQuestionField[],
): Map<string, 1 | 2 | 3 | 4> {
  const sectionIds: string[] = [];
  for (const q of questions) {
    if (q.sectionId && !sectionIds.includes(q.sectionId)) {
      sectionIds.push(q.sectionId);
    }
  }
  const out = new Map<string, 1 | 2 | 3 | 4>();
  sectionIds.slice(0, 4).forEach((id, index) => {
    out.set(id, (index + 1) as 1 | 2 | 3 | 4);
  });
  return out;
}

function fieldByQuestionNumber(
  questions: ListeningEngnovateQuestionField[],
): Map<number, ListeningEngnovateQuestionField> {
  const out = new Map<number, ListeningEngnovateQuestionField>();
  for (const field of questions) {
    if (field.questionNumber > 0) out.set(field.questionNumber, field);
  }
  return out;
}

function inferMissingField(
  globalQuestionNumber: number,
  fieldsByQ: Map<number, ListeningEngnovateQuestionField>,
  questions: ListeningEngnovateQuestionField[],
): ListeningEngnovateQuestionField | undefined {
  const direct = fieldsByQ.get(globalQuestionNumber);
  if (direct) return direct;

  // Choose-two / shared blocks: reuse nearest prior field in the same Cambridge part.
  for (let q = globalQuestionNumber - 1; q >= 1; q -= 1) {
    const prev = fieldsByQ.get(q);
    if (!prev) continue;
    if (listeningPartForQuestion(q) !== listeningPartForQuestion(globalQuestionNumber)) {
      break;
    }
    const gap = globalQuestionNumber - q;
    return {
      ...prev,
      questionNumber: globalQuestionNumber,
      questionNumberInSection: prev.questionNumberInSection + gap,
    };
  }

  // Last resort: next field in same part (unlikely for explain import).
  for (let q = globalQuestionNumber + 1; q <= 40; q += 1) {
    const next = fieldsByQ.get(q);
    if (!next) continue;
    if (listeningPartForQuestion(q) !== listeningPartForQuestion(globalQuestionNumber)) {
      break;
    }
    const gap = q - globalQuestionNumber;
    return {
      ...next,
      questionNumber: globalQuestionNumber,
      questionNumberInSection: Math.max(1, next.questionNumberInSection - gap),
    };
  }

  return questions[globalQuestionNumber - 1];
}

/** Map global Q 1–40 → explain API params using scraped field names + Cambridge part. */
export function resolveListeningExplainParams(
  globalQuestionNumber: number,
  questions: ListeningEngnovateQuestionField[],
): {
  sectionId: string;
  questionNumberInSection: number;
  partNumber: 1 | 2 | 3 | 4;
} | null {
  const fieldsByQ = fieldByQuestionNumber(questions);
  const field = inferMissingField(globalQuestionNumber, fieldsByQ, questions);
  if (!field?.sectionId) return null;

  return {
    sectionId: field.sectionId,
    questionNumberInSection: field.questionNumberInSection,
    partNumber: listeningPartForQuestion(globalQuestionNumber),
  };
}

/** Align bulk submit results (1–40) with scraped form fields. */
export function listeningFieldsByGlobalQuestion(
  questions: ListeningEngnovateQuestionField[],
): Map<number, ListeningEngnovateQuestionField> {
  return fieldByQuestionNumber(questions);
}
