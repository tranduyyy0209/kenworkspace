import {
  countAnsweredQuestions,
  parseStoredAnswers,
  serializeAnswers,
} from "@/lib/ielts-exam-progress-shared";

export type IeltsExamKind = "listening" | "reading";

export type IeltsExamLocalDraft = {
  answers: Record<number, string>;
  currentPart: number;
  updatedAt: string;
  submittedAt: string | null;
};

type RemoteDraft = {
  answers: Record<number, string>;
  currentPart: number;
  updatedAt?: string | null;
  submittedAt?: string | null;
};

function storageKey(
  kind: IeltsExamKind,
  setId: string,
  testId: string,
  scope?: string,
): string {
  const base = `kfc_ielts_${kind}_draft:${setId}:${testId}`;
  return scope ? `${base}:${scope}` : base;
}

export function readIeltsExamLocalDraft(
  kind: IeltsExamKind,
  setId: string,
  testId: string,
  scope?: string,
): IeltsExamLocalDraft | null {
  if (typeof window === "undefined" || !setId || !testId) return null;
  try {
    const raw = localStorage.getItem(storageKey(kind, setId, testId, scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<IeltsExamLocalDraft> & {
      answers?: Record<string, string>;
    };
    if (!parsed || typeof parsed !== "object") return null;
    return {
      answers: parseStoredAnswers(parsed.answers ?? {}),
      currentPart:
        typeof parsed.currentPart === "number" ? parsed.currentPart : 1,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date(0).toISOString(),
      submittedAt:
        typeof parsed.submittedAt === "string" ? parsed.submittedAt : null,
    };
  } catch {
    return null;
  }
}

export function writeIeltsExamLocalDraft(
  kind: IeltsExamKind,
  setId: string,
  testId: string,
  input: {
    answers: Record<number, string>;
    currentPart: number;
    submittedAt?: string | null;
  },
  scope?: string,
): void {
  if (typeof window === "undefined" || !setId || !testId) return;
  const draft: IeltsExamLocalDraft = {
    answers: parseStoredAnswers(serializeAnswers(input.answers)),
    currentPart: input.currentPart,
    updatedAt: new Date().toISOString(),
    submittedAt: input.submittedAt ?? null,
  };
  try {
    localStorage.setItem(
      storageKey(kind, setId, testId, scope),
      JSON.stringify(draft),
    );
  } catch {
    /* quota or private mode */
  }
}

export function clearIeltsExamLocalDraft(
  kind: IeltsExamKind,
  setId: string,
  testId: string,
  scope?: string,
): void {
  if (typeof window === "undefined" || !setId || !testId) return;
  try {
    localStorage.removeItem(storageKey(kind, setId, testId, scope));
  } catch {
    /* ignore */
  }
}

/** In-progress only — picks the draft with more answers; tie-break by updatedAt. */
export function pickBestInProgressDraft(
  local: IeltsExamLocalDraft | null,
  remote: RemoteDraft | null,
): { answers: Record<number, string>; currentPart: number } | null {
  if (remote?.submittedAt) {
    return {
      answers: remote.answers,
      currentPart: remote.currentPart,
    };
  }

  const localInProgress =
    local && !local.submittedAt ? local : null;
  const remoteInProgress =
    remote && !remote.submittedAt ? remote : null;

  if (!localInProgress && !remoteInProgress) return null;
  if (!localInProgress) {
    return {
      answers: remoteInProgress!.answers,
      currentPart: remoteInProgress!.currentPart,
    };
  }
  if (!remoteInProgress) {
    return {
      answers: localInProgress.answers,
      currentPart: localInProgress.currentPart,
    };
  }

  const localCount = countAnsweredQuestions(localInProgress.answers);
  const remoteCount = countAnsweredQuestions(remoteInProgress.answers);
  if (remoteCount > localCount) {
    return {
      answers: remoteInProgress.answers,
      currentPart: remoteInProgress.currentPart,
    };
  }
  if (localCount > remoteCount) {
    return {
      answers: localInProgress.answers,
      currentPart: localInProgress.currentPart,
    };
  }

  const localTime = Date.parse(localInProgress.updatedAt);
  const remoteTime = Date.parse(remoteInProgress.updatedAt ?? "");
  if (Number.isFinite(remoteTime) && remoteTime > localTime) {
    return {
      answers: remoteInProgress.answers,
      currentPart: remoteInProgress.currentPart,
    };
  }
  return {
    answers: localInProgress.answers,
    currentPart: localInProgress.currentPart,
  };
}
