import type { SpeakingRecordingClip } from "@/lib/ielts-speaking-recordings";
import { notifyIeltsHubProgressChanged } from "@/lib/ielts-hub-progress-events";

const API = "/api/ielts";

function questionApiPath(questionId: string, suffix = ""): string {
    return `${API}/questions/${encodeURIComponent(questionId)}${suffix}`;
}
export type SpeakingPart = "1" | "2" | "3";
export type Topic = {
    id: string;
    name: string;
    isPublic?: boolean;
    createdAt: string;
};
export type SpeakingQuestion = {
    id: string;
    topicId: string;
    text: string;
    part: SpeakingPart;
    createdAt: string;
};
export type SpeakingQuestionWithTopic = SpeakingQuestion & {
    topicName: string;
};
export type VocabItem = {
    word: string;
    explanation?: string;
    example?: string;
    examples?: string[];
    sentences?: string[];
};
export type SpeakingFluencySnapshot = {
    wordCount: number;
    durationSec: number;
    wordsPerMinute: number;
    fillerCount: number;
    sentenceCount: number;
    avgWordsPerSentence: number;
};

export type PracticeAttempt = {
    answer: string;
    /** @deprecated use overall_band */
    score?: number;
    overall_band?: number;
    /** Legacy plain-text feedback */
    feedback?: string;
    /** Structured IELTS speaking feedback (4 criteria + edits) */
    feedbackDetail?: unknown;
    improvedAnswer?: string;
    shareId?: string;
    audioPath?: string;
    fluency?: SpeakingFluencySnapshot;
    practicedAt: string;
};
export type QuestionPracticeData = {
    draft: string;
    history: PracticeAttempt[];
    meta?: {
        shareId?: string;
        lastAudioPath?: string;
        lastTranscript?: string;
        selectedRecordingId?: string;
        recordings?: SpeakingRecordingClip[];
    };
};
async function getJson<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as {
            error?: string;
        }).error || res.statusText);
    }
    return res.json() as Promise<T>;
}
async function postJson<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as {
            error?: string;
        }).error || res.statusText);
    }
    return res.json() as Promise<T>;
}
async function patchJson(url: string, body: unknown): Promise<void> {
    const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as {
            error?: string;
        }).error || res.statusText);
    }
}
async function deleteReq(url: string): Promise<void> {
    const res = await fetch(url, { method: "DELETE" });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as {
            error?: string;
        }).error || res.statusText);
    }
}
export async function getTopics(): Promise<Topic[]> {
    const data = await getJson<{
        id: string;
        name: string;
        isPublic?: boolean;
        is_public?: boolean;
        created_at: string;
    }[]>(`${API}/topics`);
    return data
        .map((r) => ({
            id: r.id,
            name: r.name,
            isPublic: r.isPublic ?? r.is_public !== false,
            createdAt: r.created_at,
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
export async function addTopic(name: string): Promise<Topic> {
    const r = await postJson<{
        id: string;
        name: string;
        created_at: string;
    }>(`${API}/topics`, { name });
    return { id: r.id, name: r.name, createdAt: r.created_at };
}
export async function getTopic(id: string): Promise<Topic | null> {
    try {
        const r = await getJson<{
            id: string;
            name: string;
            isPublic?: boolean;
            is_public?: boolean;
            created_at: string;
        }>(`${API}/topics/${id}`);
        return {
            id: r.id,
            name: r.name,
            isPublic: r.isPublic ?? r.is_public !== false,
            createdAt: r.created_at,
        };
    }
    catch {
        return null;
    }
}
export async function updateTopic(
    id: string,
    updates: { name?: string; isPublic?: boolean },
): Promise<void> {
    await patchJson(`${API}/topics/${id}`, updates);
}
export async function deleteTopic(id: string): Promise<void> {
    await deleteReq(`${API}/topics/${id}`);
}
export async function getQuestions(topicId: string): Promise<SpeakingQuestion[]> {
    const data = await getJson<{
        id: string;
        topic_id: string;
        text: string;
        part: string;
        created_at: string;
    }[]>(`${API}/topics/${topicId}/questions`);
    return (data ?? [])
        .map((r) => ({
        id: r.id,
        topicId: r.topic_id,
        text: r.text,
        part: r.part as SpeakingPart,
        createdAt: r.created_at,
    }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
export async function getQuestionsByPart(topicId: string, part: SpeakingPart): Promise<SpeakingQuestion[]> {
    const all = await getQuestions(topicId);
    return all.filter((q) => q.part === part);
}
export async function getAllQuestionsByPart(): Promise<{
    part1: SpeakingQuestionWithTopic[];
    part2: SpeakingQuestionWithTopic[];
    part3: SpeakingQuestionWithTopic[];
}> {
    const data = await getJson<{
        part1: {
            id: string;
            topicId: string;
            topicName: string;
            text: string;
            part: string;
            createdAt: string;
        }[];
        part2: {
            id: string;
            topicId: string;
            topicName: string;
            text: string;
            part: string;
            createdAt: string;
        }[];
        part3: {
            id: string;
            topicId: string;
            topicName: string;
            text: string;
            part: string;
            createdAt: string;
        }[];
    }>(`${API}/exam-questions`);
    const map = (r: {
        id: string;
        topicId: string;
        topicName: string;
        text: string;
        part: string;
        createdAt: string;
    }) => ({
        id: r.id,
        topicId: r.topicId,
        topicName: r.topicName ?? "",
        text: r.text,
        part: r.part as SpeakingPart,
        createdAt: r.createdAt,
    });
    return {
        part1: (data.part1 ?? []).map(map),
        part2: (data.part2 ?? []).map(map),
        part3: (data.part3 ?? []).map(map),
    };
}
export async function addQuestion(topicId: string, part: SpeakingPart, text: string): Promise<SpeakingQuestion> {
    const trimmed = text.trim();
    if (!trimmed)
        throw new Error("Question text is required.");
    const data = await postJson<{
        count: number;
    }>(`${API}/topics/${topicId}/questions`, { part, text: trimmed });
    const list = await getJson<{
        id: string;
        topic_id: string;
        text: string;
        part: string;
        created_at: string;
    }[]>(`${API}/topics/${topicId}/questions`);
    const added = list.find((q) => q.text === trimmed && q.part === part);
    if (!added)
        throw new Error("Failed to get added question");
    return {
        id: added.id,
        topicId: added.topic_id,
        text: added.text,
        part: added.part as SpeakingPart,
        createdAt: added.created_at,
    };
}
export async function addQuestions(topicId: string, part: SpeakingPart, textBlock: string): Promise<number> {
    const trimmed = textBlock.trim();
    if (!trimmed)
        return 0;
    if (part === "2") {
        const data = await postJson<{
            count: number;
        }>(`${API}/topics/${topicId}/questions`, {
            part,
            texts: [trimmed],
        });
        return data.count ?? 0;
    }
    const normalized = textBlock.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const texts = normalized
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    if (texts.length === 0)
        return 0;
    const data = await postJson<{
        count: number;
    }>(`${API}/topics/${topicId}/questions`, {
        part,
        texts,
    });
    return data.count ?? 0;
}
export async function addQuestionsBulk(
    topicId: string,
    items: { part: SpeakingPart; text: string }[],
): Promise<number> {
    if (!items.length) return 0;
    const byPart: Record<SpeakingPart, string[]> = { "1": [], "2": [], "3": [] };
    for (const item of items) {
        const trimmed = item.text.trim();
        if (trimmed) byPart[item.part].push(trimmed);
    }
    let count = 0;
    for (const part of ["1", "2", "3"] as const) {
        const texts = byPart[part];
        if (!texts.length) continue;
        if (part === "2") {
            for (const text of texts) {
                const n = await addQuestions(topicId, part, text);
                count += n;
            }
        } else {
            const data = await postJson<{ count: number }>(
                `${API}/topics/${topicId}/questions`,
                { part, texts },
            );
            count += data.count ?? texts.length;
        }
    }
    return count;
}
export async function deleteQuestion(id: string): Promise<void> {
    await deleteReq(questionApiPath(id));
}
export async function updateQuestion(id: string, updates: {
    text?: string;
    part?: SpeakingPart;
}): Promise<void> {
    await patchJson(questionApiPath(id), updates);
}
export async function getQuestionCountByTopic(topicId: string): Promise<number> {
    const counts = await getJson<Record<string, number>>(`${API}/question-counts`);
    return counts[topicId] ?? 0;
}
export async function getTopicVocab(topicId: string): Promise<VocabItem[]> {
    const data = await getJson<VocabItem[]>(`${API}/topics/${topicId}/vocab`);
    return Array.isArray(data) ? data : [];
}
export async function addTopicVocabItem(topicId: string, word: string, explanation?: string, example?: string): Promise<void> {
    await postJson(`${API}/topics/${topicId}/vocab`, {
        word: word.trim(),
        explanation: explanation?.trim() ?? "",
        example: example?.trim() ?? "",
    });
    if (typeof window !== "undefined") {
        import("@/lib/vocab-save-daily-counter")
            .then(({ fallbackIncrementVocabSaveCounterClient }) =>
                fallbackIncrementVocabSaveCounterClient(1),
            )
            .catch(() => {});
    }
}
export async function addTopicVocabItems(
    topicId: string,
    items: { word: string; explanation?: string; example?: string }[],
): Promise<void> {
    const cleaned = items
        .map((item) => ({
            word: item.word.trim(),
            explanation: item.explanation?.trim() ?? "",
            example: item.example?.trim() ?? "",
        }))
        .filter((item) => item.word.length > 0);
    if (!cleaned.length) return;
    await postJson(`${API}/topics/${topicId}/vocab`, { items: cleaned });
    if (typeof window !== "undefined") {
        import("@/lib/vocab-save-daily-counter")
            .then(({ fallbackIncrementVocabSaveCounterClient }) =>
                fallbackIncrementVocabSaveCounterClient(cleaned.length),
            )
            .catch(() => {});
    }
}
export async function updateTopicVocabItem(topicId: string, index: number, word: string, explanation?: string, example?: string): Promise<void> {
    await patchJson(`${API}/topics/${topicId}/vocab`, {
        index,
        word: word.trim(),
        explanation: explanation?.trim() ?? "",
        example: example?.trim() ?? "",
    });
}
export async function removeTopicVocabItem(topicId: string, index: number): Promise<void> {
    await deleteReq(`${API}/topics/${topicId}/vocab?index=${index}`);
}
export async function getPracticeRecord(questionId: string): Promise<QuestionPracticeData> {
    try {
        const data = await getJson<{
            draft: string;
            history: unknown[];
            meta?: {
        shareId?: string;
        lastAudioPath?: string;
        lastTranscript?: string;
        selectedRecordingId?: string;
        recordings?: SpeakingRecordingClip[];
    };
        }>(questionApiPath(questionId, "/practice"));
        const history = (Array.isArray(data.history) ? data.history : []).filter((h): h is PracticeAttempt => h != null &&
            typeof h === "object" &&
            typeof (h as PracticeAttempt).answer === "string" &&
            typeof (h as PracticeAttempt).practicedAt === "string");
        const meta =
            data.meta && typeof data.meta === "object"
                ? {
                      shareId:
                          typeof data.meta.shareId === "string"
                              ? data.meta.shareId
                              : undefined,
                      lastAudioPath:
                          typeof data.meta.lastAudioPath === "string"
                              ? data.meta.lastAudioPath
                              : undefined,
                      lastTranscript:
                          typeof data.meta.lastTranscript === "string"
                              ? data.meta.lastTranscript
                              : undefined,
                      selectedRecordingId:
                          typeof data.meta.selectedRecordingId === "string"
                              ? data.meta.selectedRecordingId
                              : undefined,
                      recordings: Array.isArray(data.meta.recordings)
                          ? data.meta.recordings
                          : undefined,
                  }
                : undefined;
        return {
            draft: typeof data.draft === "string" ? data.draft : "",
            history,
            meta,
        };
    }
    catch {
        return { draft: "", history: [] };
    }
}
export async function saveDraft(
    questionId: string,
    transcript: string,
    opts?: {
        lastAudioPath?: string;
        shareId?: string;
        recordings?: SpeakingRecordingClip[];
        selectedRecordingId?: string;
        /** Only update draft text — do not change saved audio on share link */
        textOnly?: boolean;
        mockSession?: boolean;
        mockConversation?: import("@/lib/speaking-cam-mock-session").CamMockConversationTurn[];
        mockOverallBand?: number;
        mockCompletedAt?: string;
        recordingSource?: import("@/lib/speaking-cam-recording-status").CamRecordingSource;
    },
): Promise<void> {
    await postJson(questionApiPath(questionId, "/practice"), {
        draft: transcript,
        ...(opts?.textOnly
            ? { textOnly: true }
            : {
                  ...(opts?.lastAudioPath ? { lastAudioPath: opts.lastAudioPath } : {}),
                  ...(opts?.shareId ? { shareId: opts.shareId } : {}),
                  ...(opts?.selectedRecordingId
                      ? { selectedRecordingId: opts.selectedRecordingId }
                      : {}),
                  ...(opts?.recordings ? { recordings: opts.recordings } : {}),
                  ...(opts?.recordingSource
                      ? { recordingSource: opts.recordingSource }
                      : {}),
              }),
        ...(opts?.mockSession ? { mockSession: true } : {}),
        ...(opts?.mockConversation ? { mockConversation: opts.mockConversation } : {}),
        ...(typeof opts?.mockOverallBand === "number"
            ? { mockOverallBand: opts.mockOverallBand }
            : {}),
        ...(opts?.mockCompletedAt ? { mockCompletedAt: opts.mockCompletedAt } : {}),
    });
}

export async function saveSpeakingSelection(input: {
    questionId: string;
    questionText: string;
    part: SpeakingPart;
    topicName?: string;
    transcript: string;
    audioPath: string;
    durationSec?: number;
    clipText?: string;
    recordedAt?: string;
}): Promise<{ shareId: string }> {
    const data = await postJson<{ shareId: string }>(
        "/api/ielts-speaking/save-selection",
        input,
    );
    notifyIeltsHubProgressChanged();
    return { shareId: data.shareId };
}

export async function fetchSpeakingClipUrl(audioPath: string): Promise<string | null> {
    const res = await fetch(
        `/api/ielts-speaking/audio-url?path=${encodeURIComponent(audioPath)}`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { url?: string };
    return typeof json.url === "string" ? json.url : null;
}
export async function addPracticeAttempt(questionId: string, attempt: PracticeAttempt): Promise<void> {
    await postJson(questionApiPath(questionId, "/practice"), { attempt });
    notifyIeltsHubProgressChanged();
}
