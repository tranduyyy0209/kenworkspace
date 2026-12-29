"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import {
    CalendarDays,
    Check,
    ChevronLeft,
    ChevronRight,
    Loader2,
    MessageCircle,
    Pencil,
    PenLine,
    Trash2,
} from "lucide-react";
import { AddFlashcardModal } from "@/components/ielts";
import { IeltsExamLookupStack, type IeltsExamToolbarState } from "@/components/ielts/IeltsExamLookupStack";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import {
    DiaryChatRoom,
    DiaryChatTopicBar,
    DiaryFixes,
    postDiary,
    showDiaryError,
} from "@/components/notes/DiaryChatView";
import { DiaryMotivationPanel } from "@/components/notes/DiaryMotivationPanel";
import { addCalendarDaysYmd, appLocalDateYmd } from "@/lib/app-timezone";
import {
    DIARY_CHAT_REVIEW_MIN_WORDS,
    DIARY_PAGE_TEXT_MAX,
    chatWords,
    chatWordsOn,
    type DiaryChat,
} from "@/lib/diary-chat/shared";
import { getDiaryPageReviews, saveDiaryPageReview, type DiaryPageReview } from "@/lib/diary-page-review";
import type { RichTextEditorHandle } from "@/components/RichTextEditor";
import {
    diaryEntryListLabel,
    diaryMonthLabel,
    isDefaultDiaryTitle,
    localDateYmd,
} from "@/lib/diary-note-utils";
import {
    clearCustomDiaryPrompt,
    getCustomDiaryPrompt,
    setCustomDiaryPrompt,
    type CustomDiaryPrompt,
} from "@/lib/diary-custom-prompt";
import type { DiaryMoodId } from "@/lib/diary-mood";
import { setDiaryMood } from "@/lib/diary-mood";
import { insertDiaryQuickModeBelowPrompt } from "@/lib/diary-body-block";
import {
    DIARY_WORD_GOAL,
    computeDiaryStreak,
    compareToYesterday,
    computeWeeklyDiaryStats,
    countDiaryGoalWords,
} from "@/lib/diary-stats";
import {
    diaryCheckWordCount,
    diaryHtmlToCheckText,
} from "@/lib/diary-check-text";
import { getUsedVocab } from "@/lib/diary-vocab-match";
import {
    detectUsedQuickModesFromHtml,
    diaryQuickModeHtml,
    type DiaryQuickModeId,
} from "@/lib/diary-templates";

const DIARY_FLASHCARD_SELECTION_MAX_LEN = 500;
/** No typing for this long = finished: the AI picks the mistakes for the Mistake log. */
const DIARY_MISTAKE_SCAN_IDLE_MS = 2 * 60_000;
/** A little over the quiet time the server asks for (5 minutes). */
const DIARY_CHAT_SCAN_IDLE_MS = 5.5 * 60_000;

const RichTextEditor = dynamic(
    () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
    {
        ssr: false,
        loading: () => (
            <div
                className="min-h-[min(45dvh,280px)] animate-pulse rounded-lg bg-zinc-100 md:min-h-[260px] dark:bg-zinc-800/60"
                aria-hidden
            />
        ),
    },
);

type DiaryEntry = {
    id: string;
    title: string;
    body: string;
    diaryDate: string | null;
    updatedAt: string;
};

function parseDiaryEntry(raw: Record<string, unknown>): DiaryEntry | null {
    const id = String(raw.id ?? "");
    if (!id) {
        return null;
    }
    const nt = raw.noteType ?? raw.note_type;
    if (nt !== "diary") {
        return null;
    }
    const diaryDate =
        typeof raw.diaryDate === "string"
            ? raw.diaryDate
            : typeof raw.diary_date === "string"
              ? raw.diary_date
              : null;
    return {
        id,
        title: typeof raw.title === "string" ? raw.title : "",
        body: typeof raw.body === "string" ? raw.body : "",
        diaryDate,
        updatedAt: String(raw.updatedAt ?? raw.updated_at ?? ""),
    };
}

function groupByMonth(entries: DiaryEntry[], locale: "en" | "vi") {
    const groups = new Map<string, DiaryEntry[]>();
    const order: string[] = [];
    for (const e of entries) {
        const key =
            e.diaryDate && e.diaryDate.length >= 7 ? e.diaryDate.slice(0, 7) : "unknown";
        if (!groups.has(key)) {
            order.push(key);
            groups.set(key, []);
        }
        groups.get(key)!.push(e);
    }
    return order.map((key) => ({
        key,
        label:
            key === "unknown"
                ? "…"
                : diaryMonthLabel(`${key}-01`, locale),
        items: groups.get(key)!,
    }));
}

function sortDiaryEntriesNewestFirst(list: DiaryEntry[]): DiaryEntry[] {
    return [...list].sort((a, b) => {
        const da = a.diaryDate ?? "";
        const db = b.diaryDate ?? "";
        if (da !== db) {
            return db.localeCompare(da);
        }
        return b.updatedAt.localeCompare(a.updatedAt);
    });
}

/** Closest remaining entry by calendar distance to the deleted `diaryDate`. */
function pickNearestDiaryAfterDelete(
    deleted: DiaryEntry,
    remaining: DiaryEntry[],
): string | null {
    if (remaining.length === 0) {
        return null;
    }
    const del = deleted.diaryDate;
    if (!del) {
        return remaining[0]!.id;
    }
    const delT = new Date(`${del}T12:00:00`).getTime();
    if (!Number.isFinite(delT)) {
        return remaining[0]!.id;
    }
    let best = remaining[0]!;
    let bestDist = Infinity;
    for (const e of remaining) {
        const d = e.diaryDate;
        if (!d) {
            continue;
        }
        const t = new Date(`${d}T12:00:00`).getTime();
        if (!Number.isFinite(t)) {
            continue;
        }
        const dist = Math.abs(t - delT);
        if (dist < bestDist) {
            bestDist = dist;
            best = e;
        }
        else if (dist === bestDist && d > (best.diaryDate ?? "")) {
            best = e;
        }
    }
    return best.id;
}

/** What they wrote that day, on the page and in its chats. */
function dayText(body: string, chats: DiaryChat[]): string {
    const said = chats.flatMap((c) => c.messages.filter((m) => m.role === "user").map((m) => m.text));
    return [diaryHtmlToCheckText(body), ...said].filter(Boolean).join("\n");
}

/** A two-word title from the AI; null when it failed. */
async function askTitle(text: string, diaryDate: string, locale: "en" | "vi"): Promise<string | null> {
    try {
        const res = await authFetch("/api/diary/suggest-title", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: text.slice(0, 6000), diaryDate, locale }),
        });
        const { title } = (await res.json()) as { title?: string };
        return res.ok && title ? title : null;
    } catch {
        return null;
    }
}

const AUTO_TITLE_MIN_WORDS = 20;
/** Per visit: each one is a small AI call. */
const AUTO_TITLE_MAX = 3;

export function DiaryNotesView() {
    const { t, locale } = useI18n();
    const loc = locale === "vi" ? "vi" : "en";

    const [entries, setEntries] = useState<DiaryEntry[]>([]);
    const [loadError, setLoadError] = useState(false);
    const [loadingList, setLoadingList] = useState(true);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [writeBusy, setWriteBusy] = useState(false);
    const [hydratedNoteId, setHydratedNoteId] = useState<string | null>(null);
    const [postHydrateEpoch, setPostHydrateEpoch] = useState(0);
    const [editingListId, setEditingListId] = useState<string | null>(null);
    const [listRenameDraft, setListRenameDraft] = useState("");
    const [entryToDelete, setEntryToDelete] = useState<DiaryEntry | null>(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const listRenameInputRef = useRef<HTMLInputElement | null>(null);
    const listRenameCommittingRef = useRef(false);
    const skipRenameBlurRef = useRef(false);
    const diaryEditorRootRef = useRef<HTMLDivElement | null>(null);
    const diaryRteRef = useRef<RichTextEditorHandle | null>(null);
    const [diarySelToolbar, setDiarySelToolbar] = useState<IeltsExamToolbarState | null>(null);
    const [showFlashcardModal, setShowFlashcardModal] = useState(false);
    const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
    const [flashcardInitialExample, setFlashcardInitialExample] = useState("");
    const [customPrompt, setCustomPrompt] = useState<CustomDiaryPrompt | null>(null);
    const [customPromptBusy, setCustomPromptBusy] = useState(false);
    const customCheckInFlight = useRef(false);
    const customCheckTimerRef = useRef<number | null>(null);
    const [moodTick, setMoodTick] = useState(0);
    const [diaryListOpen, setDiaryListOpen] = useState(true);
    /** Phone only (< md): the list and the open entry take turns filling the screen (opens on the list). */
    const [mobileEntryOpen, setMobileEntryOpen] = useState(false);
    /** Done was pressed: the title and the English check are on their way. */
    const [finishing, setFinishing] = useState(false);
    const [pageReviews, setPageReviews] = useState<DiaryPageReview[]>([]);
    const pageFixesRef = useRef<HTMLDivElement | null>(null);
    /** Chat messages still waiting for a reply. */
    const [chatsWaiting, setChatsWaiting] = useState(0);
    const diaryCounterSyncRef = useRef<number | null>(null);
    /** What they switched to by hand; otherwise a day with a chat opens on it, any other on the editor. */
    const [pickedView, setPickedView] = useState<{ id: string; view: "write" | "chat" } | null>(null);
    const [chats, setChats] = useState<DiaryChat[]>([]);
    const [chatsLoading, setChatsLoading] = useState(true);
    const [openChatId, setOpenChatId] = useState<string | null>(null);

    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const skipAutosaveRef = useRef(true);
    const saveNoteRef = useRef<
        | ((
              noteId: string,
              nextTitle: string,
              nextBody: string,
              options?: { keepalive?: boolean },
          ) => Promise<void>)
        | null
    >(null);
    const serverBaselineRef = useRef<{
        id: string | null;
        title: string;
        body: string;
        updatedAt: string;
    }>({ id: null, title: "", body: "", updatedAt: "" });
    const persistStateRef = useRef({
        selectedId: null as string | null,
        title: "",
        body: "",
    });
    const entriesRef = useRef(entries);
    entriesRef.current = entries;
    const selectedIdRef = useRef(selectedId);
    selectedIdRef.current = selectedId;
    const customPromptRef = useRef(customPrompt);
    customPromptRef.current = customPrompt;

    const selected = entries.find((e) => e.id === selectedId) ?? null;
    const isEditorReady = Boolean(selectedId && hydratedNoteId === selectedId);

    persistStateRef.current = { selectedId, title, body };

    /** Days already written and still named only by their date get a short title by themselves. */
    const titledRef = useRef(false);
    const titleRecentDays = useCallback(
        async (list: DiaryEntry[], allChats: DiaryChat[]) => {
            const today = localDateYmd(new Date());
            const since = addCalendarDaysYmd(today, -14);
            const chatsOf = (e: DiaryEntry) => allChats.filter((c) => c.date === e.diaryDate);
            const todo = list.filter(
                (e) =>
                    e.diaryDate &&
                    e.diaryDate < today &&
                    e.diaryDate >= since &&
                    isDefaultDiaryTitle(e.title, e.diaryDate, loc) &&
                    diaryCheckWordCount(e.body) + chatsOf(e).reduce((n, c) => n + chatWords(c), 0) >=
                        AUTO_TITLE_MIN_WORDS,
            );
            for (const e of todo.slice(0, AUTO_TITLE_MAX)) {
                try {
                    const next = await askTitle(dayText(e.body, chatsOf(e)), e.diaryDate!, loc);
                    // Not while they have that day open: the editor saves its own title.
                    if (!next || persistStateRef.current.selectedId === e.id) return;
                    const saved = await authFetch(`/api/notes/${e.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ title: next }),
                    });
                    if (!saved.ok) return;
                    setEntries((prev) => prev.map((x) => (x.id === e.id ? { ...x, title: next } : x)));
                } catch {
                    return;
                }
            }
        },
        [loc],
    );

    const loadDiary = useCallback(async () => {
        setLoadingList(true);
        setLoadError(false);
        try {
            const res = await authFetch("/api/notes?scope=diary");
            if (res.status === 401) {
                setEntries([]);
                setSelectedId(null);
                return;
            }
            if (!res.ok) {
                setLoadError(true);
                toast.error(t("notesLoadFailed"));
                setEntries([]);
                return;
            }
            const data = await res.json();
            const rawList = Array.isArray(data) ? data : [];
            const list = sortDiaryEntriesNewestFirst(
                rawList
                    .map((x) => parseDiaryEntry(x as Record<string, unknown>))
                    .filter((x): x is DiaryEntry => x != null),
            );
            setEntries(list);
            const todayYmd = localDateYmd(new Date());
            const todayEntry = list.find((e) => e.diaryDate === todayYmd);
            setSelectedId((prev) => {
                if (prev && list.some((e) => e.id === prev)) {
                    return prev;
                }
                /** Chỉ auto-mở entry hôm nay; không tạo sẵn, không ép mở ngày khác. */
                return todayEntry?.id ?? null;
            });
        } catch {
            setLoadError(true);
            toast.error(t("notesLoadFailed"));
            setEntries([]);
        } finally {
            setLoadingList(false);
        }
    }, [t]);

    useEffect(() => {
        void loadDiary();
    }, [loadDiary]);

    useEffect(() => {
        try {
            const stored = localStorage.getItem("diary-list-open");
            if (stored === "0") setDiaryListOpen(false);
        } catch {
            /* ignore */
        }
    }, []);

    useEffect(() => {
        let alive = true;
        authFetch("/api/diary/chat")
            .then(async (res) => {
                if (!res.ok) return;
                const data = (await res.json()) as { chats: DiaryChat[] };
                if (!alive) return;
                // Keep a chat started while the list was loading.
                setChats((prev) => [
                    ...prev.filter((c) => !data.chats.some((x) => x.id === c.id)),
                    ...data.chats,
                ]);
            })
            .catch(() => undefined)
            .finally(() => {
                if (alive) setChatsLoading(false);
            });
        return () => {
            alive = false;
        };
    }, []);

    // Once per visit, when both the pages and the chats are here.
    useEffect(() => {
        if (loadingList || chatsLoading || titledRef.current) return;
        titledRef.current = true;
        void titleRecentDays(entries, chats);
    }, [loadingList, chatsLoading, entries, chats, titleRecentDays]);

    useEffect(() => {
        setPageReviews(getDiaryPageReviews());
    }, []);

    const setDiaryListOpenPersisted = useCallback((open: boolean) => {
        setDiaryListOpen(open);
        try {
            localStorage.setItem("diary-list-open", open ? "1" : "0");
        } catch {
            /* ignore */
        }
    }, []);

    // Re-read on every entry switch ("Write today" included): a topic only
    // lives for its own day, even when this tab stayed open overnight.
    useEffect(() => {
        setCustomPrompt(getCustomDiaryPrompt());
    }, [selectedId]);

    useEffect(() => {
        setDiarySelToolbar(null);
    }, [selectedId]);

    useEffect(() => {
        if (!isEditorReady) {
            setDiarySelToolbar(null);
        }
    }, [isEditorReady]);

    useEffect(() => {
        const onMouseUp = () => {
            const root = diaryEditorRootRef.current;
            if (!root) {
                setDiarySelToolbar(null);
                return;
            }
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
                setDiarySelToolbar(null);
                return;
            }
            const anchor = sel.anchorNode;
            const focusNode = sel.focusNode;
            if (
                !anchor ||
                !focusNode ||
                !root.contains(anchor) ||
                !root.contains(focusNode)
            ) {
                setDiarySelToolbar(null);
                return;
            }
            const raw = sel
                .toString()
                .replace(/\s+/g, " ")
                .trim();
            if (!raw || raw.length > DIARY_FLASHCARD_SELECTION_MAX_LEN) {
                setDiarySelToolbar(null);
                return;
            }
            const range = sel.getRangeAt(0);
            const selAnchor = getSelectionAnchor(range);
            if (!selAnchor) {
                setDiarySelToolbar(null);
                return;
            }
            setDiarySelToolbar({
                anchor: selAnchor,
                selectedText: raw,
                sentenceContext: getSentenceContextFromRange(range),
                hasHighlightId: false,
            });
        };
        document.addEventListener("mouseup", onMouseUp);
        return () => document.removeEventListener("mouseup", onMouseUp);
    }, [isEditorReady, selectedId]);

    useEffect(() => {
        if (!diarySelToolbar) {
            return;
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setDiarySelToolbar(null);
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [diarySelToolbar]);

    const openFlashcardFromSelection = useCallback((word: string) => {
        window.getSelection()?.removeAllRanges();
        setFlashcardInitialExample(diarySelToolbar?.sentenceContext?.trim() ?? "");
        setDiarySelToolbar(null);
        setFlashcardInitialWord(word.trim());
        setShowFlashcardModal(true);
    }, [diarySelToolbar?.sentenceContext]);

    const insertTextFromTranslation = useCallback((text: string) => {
        diaryRteRef.current?.replaceSelection(text);
    }, []);

    const finishHydrate = useCallback((noteId: string | null) => {
        setHydratedNoteId(noteId);
        queueMicrotask(() => {
            window.setTimeout(() => {
                skipAutosaveRef.current = false;
                setPostHydrateEpoch((e) => e + 1);
            }, 0);
        });
    }, []);

    useEffect(() => {
        skipAutosaveRef.current = true;
        if (!selectedId) {
            setTitle("");
            setBody("");
            serverBaselineRef.current = {
                id: null,
                title: "",
                body: "",
                updatedAt: "",
            };
            finishHydrate(null);
            return;
        }
        const e = entriesRef.current.find((x) => x.id === selectedId);
        if (!e) {
            setTitle("");
            setBody("");
            finishHydrate(null);
            return;
        }
        setTitle(e.title);
        setBody(e.body);
        serverBaselineRef.current = {
            id: e.id,
            title: e.title,
            body: e.body,
            updatedAt: e.updatedAt,
        };
        finishHydrate(e.id);
    }, [selectedId, finishHydrate]);

    const saveNote = useCallback(
        async (
            noteId: string,
            nextTitle: string,
            nextBody: string,
            options?: { keepalive?: boolean },
        ) => {
            try {
                const payload = JSON.stringify({ title: nextTitle, body: nextBody });
                const payloadBytes = new TextEncoder().encode(payload).length;
                const useKeepalive =
                    Boolean(options?.keepalive) &&
                    payloadBytes > 0 &&
                    payloadBytes < 60_000;
                const res = await authFetch(`/api/notes/${noteId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: payload,
                    ...(useKeepalive ? { keepalive: true as const } : {}),
                });
                if (!res.ok) {
                    toast.error(t("notesSaveFailed"));
                    return;
                }
                const updated = (await res.json()) as Record<string, unknown>;
                const nextT = String(updated.title ?? "");
                const nextB = String(updated.body ?? "");
                const nextU = String(updated.updatedAt ?? "");
                setEntries((prev) =>
                    prev.map((n) =>
                        String(n.id) === noteId
                            ? { ...n, title: nextT, body: nextB, updatedAt: nextU }
                            : n,
                    ),
                );
                if (serverBaselineRef.current.id === noteId) {
                    serverBaselineRef.current = {
                        id: noteId,
                        title: nextT,
                        body: nextB,
                        updatedAt: nextU,
                    };
                }
            } catch {
                toast.error(t("notesSaveFailed"));
            }
        },
        [t],
    );

    useEffect(() => {
        saveNoteRef.current = saveNote;
    }, [saveNote]);

    useEffect(() => {
        if (skipAutosaveRef.current) {
            return;
        }
        if (!selectedId) {
            return;
        }
        if (hydratedNoteId !== selectedId) {
            return;
        }
        const b = serverBaselineRef.current;
        if (b.id !== selectedId) {
            return;
        }
        if (title === b.title && body === b.body) {
            return;
        }
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = setTimeout(() => {
            saveTimeoutRef.current = null;
            if (skipAutosaveRef.current) {
                return;
            }
            const p = persistStateRef.current;
            const bl = serverBaselineRef.current;
            if (!p.selectedId) {
                return;
            }
            if (hydratedNoteId !== p.selectedId) {
                return;
            }
            if (bl.id !== p.selectedId) {
                return;
            }
            if (p.title === bl.title && p.body === bl.body) {
                return;
            }
            void saveNote(p.selectedId, p.title, p.body);
        }, 300);
        return () => {
            if (saveTimeoutRef.current) {
                clearTimeout(saveTimeoutRef.current);
                saveTimeoutRef.current = null;
            }
        };
    }, [title, body, selectedId, saveNote, postHydrateEpoch, hydratedNoteId]);

    const flushPendingSave = useCallback(async () => {
        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
            saveTimeoutRef.current = null;
        }
        const { selectedId: sid, title: nt, body: nb } = persistStateRef.current;
        const bl = serverBaselineRef.current;
        if (!sid) {
            return;
        }
        if (hydratedNoteId !== sid) {
            return;
        }
        if (bl.id !== sid) {
            return;
        }
        if (nt === bl.title && nb === bl.body) {
            return;
        }
        const fn = saveNoteRef.current;
        if (fn) {
            await fn(sid, nt, nb, { keepalive: true });
        }
    }, [hydratedNoteId]);

    useEffect(() => {
        const onVis = () => {
            if (document.visibilityState === "hidden") {
                void flushPendingSave();
            }
        };
        const flushSync = () => {
            void flushPendingSave();
        };
        window.addEventListener("pagehide", flushSync);
        window.addEventListener("beforeunload", flushSync);
        document.addEventListener("visibilitychange", onVis);
        return () => {
            window.removeEventListener("pagehide", flushSync);
            window.removeEventListener("beforeunload", flushSync);
            document.removeEventListener("visibilitychange", onVis);
            void flushPendingSave();
        };
    }, [flushPendingSave]);

    useEffect(() => {
        if (!editingListId) {
            return;
        }
        const tmr = window.setTimeout(() => {
            listRenameInputRef.current?.focus();
        }, 0);
        return () => window.clearTimeout(tmr);
    }, [editingListId]);

    const finishListRename = useCallback(
        async (noteId: string, raw: string) => {
            if (listRenameCommittingRef.current) {
                return;
            }
            const trimmed = raw.trim();
            if (!trimmed) {
                setEditingListId(null);
                return;
            }
            const entry = entriesRef.current.find((x) => x.id === noteId);
            if (!entry) {
                setEditingListId(null);
                return;
            }
            if (trimmed === entry.title) {
                setEditingListId(null);
                return;
            }
            listRenameCommittingRef.current = true;
            try {
                if (noteId === selectedIdRef.current) {
                    await flushPendingSave();
                }
                const res = await authFetch(`/api/notes/${noteId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ title: trimmed }),
                });
                if (!res.ok) {
                    toast.error(t("notesSaveFailed"));
                    return;
                }
                const updated = (await res.json()) as Record<string, unknown>;
                const nextT = String(updated.title ?? trimmed);
                const nextU = String(updated.updatedAt ?? "");
                setEntries((prev) =>
                    prev.map((n) =>
                        n.id === noteId
                            ? { ...n, title: nextT, updatedAt: nextU || n.updatedAt }
                            : n,
                    ),
                );
                if (selectedIdRef.current === noteId) {
                    setTitle(nextT);
                    serverBaselineRef.current = {
                        ...serverBaselineRef.current,
                        id: noteId,
                        title: nextT,
                        body: serverBaselineRef.current.body,
                        updatedAt: nextU || serverBaselineRef.current.updatedAt,
                    };
                }
                setEditingListId(null);
            } catch {
                toast.error(t("notesSaveFailed"));
            } finally {
                listRenameCommittingRef.current = false;
            }
        },
        [flushPendingSave, t],
    );

    const cancelListRename = useCallback(() => {
        skipRenameBlurRef.current = true;
        setEditingListId(null);
    }, []);

    const confirmDeleteDiaryEntry = useCallback(async () => {
        const ent = entryToDelete;
        if (!ent) {
            return;
        }
        setDeleteBusy(true);
        try {
            await flushPendingSave();
            const res = await authFetch(`/api/notes/${ent.id}`, { method: "DELETE" });
            if (!res.ok) {
                toast.error(t("notesSaveFailed"));
                return;
            }
            const remaining = entriesRef.current.filter((x) => x.id !== ent.id);
            const sorted = sortDiaryEntriesNewestFirst(remaining);
            setEntries(sorted);
            setEntryToDelete(null);
            setEditingListId((cur) => (cur === ent.id ? null : cur));
            const nextId = pickNearestDiaryAfterDelete(ent, sorted);
            if (ent.id === selectedIdRef.current) {
                setSelectedId(nextId);
                if (!nextId) {
                    setHydratedNoteId(null);
                }
            }
            toast.success(t("toastNoteDeleted"));
        } catch {
            toast.error(t("notesSaveFailed"));
        } finally {
            setDeleteBusy(false);
        }
    }, [entryToDelete, flushPendingSave, t]);

    const writeToday = useCallback(async (starterBody?: string) => {
        setWriteBusy(true);
        try {
            const ymd = localDateYmd(new Date());
            const res = await authFetch("/api/notes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    noteType: "diary",
                    diaryDate: ymd,
                    locale: loc,
                    ...(starterBody ? { body: starterBody } : {}),
                }),
            });
            if (res.status === 503) {
                toast.error(t("notesDiaryMigrationHint"));
                return;
            }
            if (!res.ok) {
                toast.error(t("notesSaveFailed"));
                return;
            }
            const raw = (await res.json()) as Record<string, unknown>;
            const ent = parseDiaryEntry(raw);
            if (!ent) {
                toast.error(t("notesLoadFailed"));
                return;
            }
            setEntries((prev) => {
                const rest = prev.filter((x) => x.id !== ent.id);
                return sortDiaryEntriesNewestFirst([ent, ...rest]);
            });
            setSelectedId(ent.id);
            if (starterBody && !ent.body.trim()) {
                setBody(starterBody);
            }
        } catch {
            toast.error(t("notesSaveFailed"));
        } finally {
            setWriteBusy(false);
        }
    }, [loc, t]);

    const monthGroups = groupByMonth(entries, loc);
    const todayYmd = localDateYmd(new Date());
    const streakInfo = useMemo(
        () =>
            computeDiaryStreak(
                [
                    ...entries.map((e) => e.diaryDate),
                    ...chats.filter((c) => chatWords(c) > 0).map((c) => c.date),
                ],
                todayYmd,
            ),
        [entries, chats, todayYmd],
    );
    const editorWordCount = useMemo(
        () => (selectedId && isEditorReady ? countDiaryGoalWords(body) : 0),
        [selectedId, isEditorReady, body],
    );
    const usedQuickModes = useMemo(
        () =>
            selectedId && isEditorReady
                ? detectUsedQuickModesFromHtml(body)
                : new Set<DiaryQuickModeId>(),
        [selectedId, isEditorReady, body],
    );
    const usedVocab = useMemo(
        () =>
            selectedId && isEditorReady && customPrompt
                ? getUsedVocab(diaryHtmlToCheckText(body), customPrompt.vocab)
                : new Set<string>(),
        [selectedId, isEditorReady, body, customPrompt],
    );
    const weeklyStats = useMemo(() => {
        const stats = computeWeeklyDiaryStats(entries, todayYmd);
        const inChats = chats
            .filter((c) => stats.dayKeys.includes(c.date))
            .reduce((n, c) => n + chatWords(c), 0);
        return { ...stats, totalWords: stats.totalWords + inChats };
    }, [entries, chats, todayYmd]);
    const yesterdayCompare = useMemo(
        () =>
            compareToYesterday(entries, todayYmd, editorWordCount),
        [entries, todayYmd, editorWordCount],
    );
    const isToday = selected?.diaryDate === todayYmd;
    const dayChats = selected ? chats.filter((c) => c.date === selected.diaryDate).reverse() : [];
    const openChat = dayChats.find((c) => c.id === openChatId) ?? dayChats.at(-1) ?? null;
    const canChat = isToday || dayChats.length > 0;
    const chatting =
        canChat && (pickedView?.id === selected?.id ? pickedView?.view === "chat" : dayChats.length > 0);
    const switchView = (view: "write" | "chat") => {
        if (selected) setPickedView({ id: selected.id, view });
    };
    const chatStarted = (chat: DiaryChat) => {
        setChats((prev) => [chat, ...prev]);
        setOpenChatId(chat.id);
        if (selected) setPickedView({ id: selected.id, view: "chat" });
    };
    // The daily goal counts today's entry and today's chats together.
    const todayEntry = entries.find((e) => e.diaryDate === todayYmd);
    const editingToday = isEditorReady && selected?.diaryDate === todayYmd;
    const todayEntryWords = editingToday
        ? editorWordCount
        : countDiaryGoalWords(todayEntry?.body ?? "");
    const todayWords = todayEntryWords + chatWordsOn(chats, appLocalDateYmd());
    useEffect(() => {
        if (todayWords <= 0) {
            return;
        }
        if (diaryCounterSyncRef.current) {
            clearTimeout(diaryCounterSyncRef.current);
        }
        diaryCounterSyncRef.current = window.setTimeout(() => {
            void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
                ({ syncDiaryWordCounter }) => syncDiaryWordCounter(todayWords),
            );
        }, 1200);
        return () => {
            if (diaryCounterSyncRef.current) {
                clearTimeout(diaryCounterSyncRef.current);
            }
        };
    }, [todayWords]);

    // Today's entry, long enough and left alone for a while: its mistakes go to
    // Mistake log (/ielts/mistakes) in the background. The server reads each entry
    // once; if the page is closed first, the Mistake log catches up when opened.
    const reachedDiaryGoal = editorWordCount >= DIARY_WORD_GOAL;
    useEffect(() => {
        if (!reachedDiaryGoal || selected?.diaryDate !== todayYmd) {
            return;
        }
        const timer = window.setTimeout(() => {
            void authFetch("/api/ielts-mistakes/diary/scan", { method: "POST" }).catch(() => undefined);
        }, DIARY_MISTAKE_SCAN_IDLE_MS);
        return () => window.clearTimeout(timer);
    }, [reachedDiaryGoal, title, body, selected?.diaryDate, todayYmd]);

    // A chat that has gone quiet: the same, from what they wrote in it.
    const lastChatWords = chats.reduce(
        (last, c) => {
            const m = c.messages.findLast((x) => x.role === "user");
            return m && m.at > last ? m.at : last;
        },
        "",
    );
    useEffect(() => {
        const left = Date.parse(lastChatWords) + DIARY_CHAT_SCAN_IDLE_MS - Date.now();
        // Older than that: the Mistake log catches up when opened.
        if (!(left > 0)) return;
        const timer = window.setTimeout(() => {
            void authFetch("/api/ielts-mistakes/diary/scan", { method: "POST" }).catch(() => undefined);
        }, left);
        return () => window.clearTimeout(timer);
    }, [lastChatWords]);

    const generateCustomPrompt = useCallback(
        async (topic: string) => {
            if (customPromptBusy) return;
            setCustomPromptBusy(true);
            try {
                const res = await authFetch("/api/diary/custom-prompt", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ topic }),
                });
                const data = (await res.json()) as {
                    questions?: string[];
                    vocab?: string[];
                    error?: string;
                };
                if (!res.ok || !Array.isArray(data.questions)) {
                    toast.error(
                        typeof data.error === "string"
                            ? data.error
                            : t("notesDiaryCustomError"),
                    );
                    return;
                }
                const next: CustomDiaryPrompt = {
                    topic,
                    questions: data.questions.map((question, i) => ({
                        id: `${Date.now()}-${i}`,
                        question,
                        answered: false,
                    })),
                    vocab: Array.isArray(data.vocab) ? data.vocab : [],
                };
                setCustomPrompt(next);
                setCustomDiaryPrompt(next);
                // Topic + questions already show in the prompt card above — don't copy a
                // "Prompt:" line into the entry (it also pulled the cursor into the editor).
                if (!selectedId) {
                    await writeToday();
                }
            } catch {
                toast.error(t("notesDiaryCustomError"));
            } finally {
                setCustomPromptBusy(false);
            }
        },
        [body, customPromptBusy, selectedId, t, writeToday],
    );

    const resetCustomPrompt = useCallback(() => {
        clearCustomDiaryPrompt();
        setCustomPrompt(null);
    }, []);

    const toggleCustomPromptQuestion = useCallback((id: string) => {
        setCustomPrompt((prev) => {
            if (!prev) return prev;
            const next: CustomDiaryPrompt = {
                ...prev,
                questions: prev.questions.map((q) =>
                    q.id === id ? { ...q, answered: !q.answered } : q,
                ),
            };
            setCustomDiaryPrompt(next);
            return next;
        });
    }, []);

    useEffect(() => {
        if (!isEditorReady) return;
        if (customCheckTimerRef.current) {
            clearTimeout(customCheckTimerRef.current);
        }
        customCheckTimerRef.current = window.setTimeout(() => {
            void (async () => {
                const current = customPromptRef.current;
                if (!current || current.questions.every((q) => q.answered)) return;
                if (customCheckInFlight.current) return;
                const plain = diaryHtmlToCheckText(body);
                if (!plain) return;
                customCheckInFlight.current = true;
                try {
                    const res = await authFetch("/api/diary/custom-prompt/check", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            questions: current.questions.map((q) => q.question),
                            text: plain.slice(0, 8000),
                        }),
                    });
                    if (!res.ok) return;
                    const data = (await res.json()) as { answered?: boolean[] };
                    if (!Array.isArray(data.answered)) return;
                    const answeredFlags = data.answered;
                    setCustomPrompt((prev) => {
                        if (!prev) return prev;
                        const merged: CustomDiaryPrompt = {
                            ...prev,
                            questions: prev.questions.map((q, i) => ({
                                ...q,
                                answered: q.answered || answeredFlags[i] === true,
                            })),
                        };
                        setCustomDiaryPrompt(merged);
                        return merged;
                    });
                } catch {
                    /* silent auto-check failure */
                } finally {
                    customCheckInFlight.current = false;
                }
            })();
        }, 1500);
        return () => {
            if (customCheckTimerRef.current) {
                clearTimeout(customCheckTimerRef.current);
            }
        };
    }, [body, isEditorReady]);

    const applyQuickMode = useCallback(
        async (mode: DiaryQuickModeId, moodId?: DiaryMoodId) => {
            const used = detectUsedQuickModesFromHtml(body);
            if (used.has(mode)) {
                return;
            }
            const ymd = selected?.diaryDate ?? todayYmd;
            if (mode === "mood" && moodId) {
                setDiaryMood(ymd, moodId);
                setMoodTick((n) => n + 1);
            }
            const starter = diaryQuickModeHtml(mode, moodId);
            if (!selectedId) {
                await writeToday(starter);
                return;
            }
            setBody(insertDiaryQuickModeBelowPrompt(body, starter));
        },
        [body, selected?.diaryDate, todayYmd, selectedId, writeToday],
    );

    const dayWords = isToday
        ? todayWords
        : editorWordCount + dayChats.reduce((n, c) => n + chatWords(c), 0);
    // What Done still has to do for the day shown: a title (never over their own), then
    // the English of the page and of each chat, only where something is new.
    const pageText = isEditorReady ? diaryHtmlToCheckText(body).slice(0, DIARY_PAGE_TEXT_MAX) : "";
    const pageReview = pageReviews.find((r) => r.id === selectedId) ?? null;
    const needsTitle = isDefaultDiaryTitle(title, selected?.diaryDate ?? null, loc);
    const pageToCheck = editorWordCount >= DIARY_CHAT_REVIEW_MIN_WORDS && pageReview?.text !== pageText;
    const chatsToCheck = dayChats.filter(
        (c) => chatWords(c) >= DIARY_CHAT_REVIEW_MIN_WORDS && c.review?.count !== c.messages.length,
    );
    const enoughWords = isEditorReady && dayWords >= DIARY_WORD_GOAL;
    const dayDone = enoughWords && !needsTitle && !pageToCheck && chatsToCheck.length === 0;

    const finishDay = async () => {
        if (!selectedId || !selected?.diaryDate || !enoughWords || dayDone || finishing || chatsWaiting > 0) return;
        const noteId = selectedId;
        const diaryDate = selected.diaryDate;
        setFinishing(true);
        const doTitle = async () => {
            const next = await askTitle(dayText(body, dayChats), diaryDate, loc);
            if (!next) return "ai";
            await finishListRename(noteId, next);
        };
        const checkPage = async () => {
            const { fixes, error } = await postDiary("review", { text: pageText });
            if (!fixes) return error ?? "ai";
            setPageReviews(saveDiaryPageReview({ id: noteId, text: pageText, fixes }));
        };
        const checkChat = async (id: string) => {
            const { chat, error } = await postDiary(`chat/${id}/review`, {});
            if (!chat) return error ?? "ai";
            setChats((prev) => prev.map((c) => (c.id === chat.id ? chat : c)));
        };
        const errors = (
            await Promise.all([
                needsTitle ? doTitle() : undefined,
                pageToCheck ? checkPage() : undefined,
                ...chatsToCheck.map((c) => checkChat(c.id)),
            ])
        ).filter((e) => e !== undefined);
        setFinishing(false);
        // What worked stays; pressing Done again only does the rest.
        if (errors.length) showDiaryError(errors.find((e) => e === "budget") ?? errors[0]!, t);
        if (selectedIdRef.current !== noteId) return;
        // Show the side that was checked.
        if (chatting && pageToCheck && chatsToCheck.length === 0) switchView("write");
        if (!chatting && !pageToCheck && chatsToCheck.length > 0) switchView("chat");
        window.setTimeout(() => pageFixesRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 100);
    };

    const motivationPanelProps = {
        streak: streakInfo.streak,
        wroteToday: streakInfo.wroteToday,
        atRisk: streakInfo.atRisk,
        yesterdayCompare,
        weekly: weeklyStats,
        customPrompt,
        customPromptBusy,
        usedVocab,
        onGenerateCustomPrompt: (topic: string) => void generateCustomPrompt(topic),
        onResetCustomPrompt: resetCustomPrompt,
        onToggleCustomPromptQuestion: toggleCustomPromptQuestion,
        onQuickMode: (mode: DiaryQuickModeId, moodId?: DiaryMoodId) =>
            void applyQuickMode(mode, moodId),
        quickModeDisabled: writeBusy,
        usedQuickModes,
        t,
    };

    return (
        <div className={`${chatting ? "h-[calc(100dvh-7rem)]" : "h-[min(100dvh,100vh)]"} flex max-h-[min(100dvh,100vh)] min-h-0 flex-col overflow-hidden rounded-none border-0 border-zinc-200 bg-zinc-50 md:h-[calc(100vh-4rem)] md:max-h-[calc(100vh-4rem)] md:rounded-xl md:border md:border-zinc-200 dark:border-zinc-800 dark:bg-zinc-950 md:dark:border-zinc-800`}>
            <div className="flex min-h-0 flex-1 flex-col md:flex-row md:overflow-hidden">
                <aside
                    className={[
                        "min-h-0 shrink-0 flex-col overflow-hidden border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-950",
                        !diaryListOpen
                            ? "hidden md:w-0 md:overflow-hidden md:border-0"
                            : mobileEntryOpen
                              ? "hidden md:flex md:w-80 md:border-r"
                              : "flex w-full flex-1 md:w-80 md:flex-none md:border-r",
                    ].join(" ")}
                >
                    <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-zinc-200 px-2 py-2.5 dark:border-zinc-800 sm:gap-2 sm:px-3">
                        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                <PenLine className="h-4 w-4" strokeWidth={2.25} />
                            </span>
                            <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-lg">
                                {t("notesDiary")}
                            </h1>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setMobileEntryOpen(true);
                                    void writeToday();
                                }}
                                disabled={writeBusy}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 sm:px-3 sm:text-sm"
                            >
                                {writeBusy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : null}
                                {t("notesDiaryWriteToday")}
                            </button>
                            <button
                                type="button"
                                onClick={() => setDiaryListOpenPersisted(false)}
                                className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                title={t("notesDiaryCloseList")}
                                aria-label={t("notesDiaryCloseList")}
                            >
                                <ChevronLeft className="h-4 w-4" strokeWidth={2.25} />
                            </button>
                        </div>
                    </header>
                    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                        {loadingList ? (
                            <div className="flex justify-center py-10 text-zinc-400 dark:text-zinc-500">
                                <Loader2 className="h-7 w-7 animate-spin" />
                            </div>
                        ) : loadError ? (
                            <p className="px-1 text-center text-sm text-zinc-500 dark:text-zinc-400">
                                {t("notesLoadFailed")}
                            </p>
                        ) : entries.length === 0 ? (
                            <p className="px-2 text-center text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                                {t("notesDiaryEmpty")}
                            </p>
                        ) : (
                            <div className="flex flex-col gap-5">
                                {monthGroups.map((g) => (
                                    <section key={g.key}>
                                        <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                            {g.label}
                                        </h2>
                                        <ul className="flex flex-col gap-1.5">
                                            {g.items.map((e) => {
                                                const on = e.id === selectedId;
                                                const isToday =
                                                    Boolean(e.diaryDate) &&
                                                    e.diaryDate === todayYmd;
                                                const rowShell = [
                                                    "group flex items-stretch gap-0.5 rounded-lg border text-sm transition",
                                                    on
                                                        ? "border-transparent bg-amber-50 shadow-sm dark:bg-amber-950/25"
                                                        : isToday
                                                          ? "border-amber-200/70 bg-amber-50/45 text-zinc-800 ring-1 ring-amber-200/50 dark:border-amber-800/50 dark:bg-amber-950/25 dark:text-zinc-100 dark:ring-amber-800/35"
                                                          : "border-transparent text-zinc-700 hover:border-neutral-200 hover:bg-neutral-50 dark:text-zinc-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-900/50",
                                                ].join(" ");
                                                const editing = editingListId === e.id;
                                                return (
                                                    <li key={e.id}>
                                                        <div className={rowShell}>
                                                            {editing ? (
                                                                <input
                                                                    ref={listRenameInputRef}
                                                                    value={listRenameDraft}
                                                                    onChange={(ev) =>
                                                                        setListRenameDraft(
                                                                            ev.target.value,
                                                                        )
                                                                    }
                                                                    onKeyDown={(ev) => {
                                                                        if (ev.key === "Enter") {
                                                                            ev.preventDefault();
                                                                            void finishListRename(
                                                                                e.id,
                                                                                ev.currentTarget
                                                                                    .value,
                                                                            );
                                                                        }
                                                                        if (ev.key === "Escape") {
                                                                            ev.preventDefault();
                                                                            cancelListRename();
                                                                        }
                                                                    }}
                                                                    onBlur={(ev) => {
                                                                        if (
                                                                            skipRenameBlurRef.current
                                                                        ) {
                                                                            skipRenameBlurRef.current =
                                                                                false;
                                                                            return;
                                                                        }
                                                                        void finishListRename(
                                                                            e.id,
                                                                            ev.currentTarget.value,
                                                                        );
                                                                    }}
                                                                    onFocus={(ev) => {
                                                                        if (
                                                                            isDefaultDiaryTitle(
                                                                                e.title,
                                                                                e.diaryDate,
                                                                                loc,
                                                                            )
                                                                        ) {
                                                                            ev.target.select();
                                                                        }
                                                                    }}
                                                                    className="mx-1 my-1 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-500"
                                                                    aria-label={t(
                                                                        "notesDiaryRenameAria",
                                                                    )}
                                                                />
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setEditingListId(
                                                                                null,
                                                                            );
                                                                            setSelectedId(e.id);
                                                                            setMobileEntryOpen(true);
                                                                        }}
                                                                        className="flex min-w-0 flex-1 items-start gap-2 px-2 py-2 text-left"
                                                                    >
                                                                        <CalendarDays
                                                                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500"
                                                                            strokeWidth={2}
                                                                            aria-hidden
                                                                        />
                                                                        <span className="min-w-0 flex-1">
                                                                            <span className="line-clamp-2 font-medium leading-snug">
                                                                                {diaryEntryListLabel(
                                                                                    e.title,
                                                                                    e.diaryDate,
                                                                                    loc,
                                                                                )}
                                                                            </span>
                                                                            {chats
                                                                                .filter((c) => c.date === e.diaryDate)
                                                                                .map((c) => (
                                                                                    <span
                                                                                        key={c.id}
                                                                                        className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400"
                                                                                    >
                                                                                        <MessageCircle
                                                                                            className="h-3 w-3 shrink-0"
                                                                                            aria-hidden
                                                                                        />
                                                                                        <span className="truncate">{c.topic}</span>
                                                                                    </span>
                                                                                ))}
                                                                            {isToday ? (
                                                                                <span className="mt-0.5 inline-block rounded-full bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-950 dark:bg-amber-800/60 dark:text-amber-50">
                                                                                    {t(
                                                                                        "notesDiaryToday",
                                                                                    )}
                                                                                </span>
                                                                            ) : null}
                                                                        </span>
                                                                    </button>
                                                                    <div className="flex shrink-0 items-start gap-0.5 py-1 pr-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                                                                        <button
                                                                            type="button"
                                                                            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                                                            title={t(
                                                                                "notesDiaryRenameAria",
                                                                            )}
                                                                            aria-label={t(
                                                                                "notesDiaryRenameAria",
                                                                            )}
                                                                            onMouseDown={(ev) =>
                                                                                ev.preventDefault()
                                                                            }
                                                                            onClick={(ev) => {
                                                                                ev.stopPropagation();
                                                                                setEditingListId(
                                                                                    e.id,
                                                                                );
                                                                                setListRenameDraft(
                                                                                    e.title ||
                                                                                        e.diaryDate ||
                                                                                        "",
                                                                                );
                                                                            }}
                                                                        >
                                                                            <Pencil
                                                                                className="h-3.5 w-3.5"
                                                                                strokeWidth={2}
                                                                            />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="rounded-md p-1.5 text-zinc-500 hover:bg-red-100 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                                                                            title={t(
                                                                                "notesDiaryDeleteAria",
                                                                            )}
                                                                            aria-label={t(
                                                                                "notesDiaryDeleteAria",
                                                                            )}
                                                                            onMouseDown={(ev) =>
                                                                                ev.preventDefault()
                                                                            }
                                                                            onClick={(ev) => {
                                                                                ev.stopPropagation();
                                                                                setEntryToDelete(
                                                                                    e,
                                                                                );
                                                                            }}
                                                                        >
                                                                            <Trash2
                                                                                className="h-3.5 w-3.5"
                                                                                strokeWidth={2}
                                                                            />
                                                                        </button>
                                                                    </div>
                                                                </>
                                                            )}
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </section>
                                ))}
                            </div>
                        )}
                    </div>
                </aside>

                <main
                    className={[
                        "min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-zinc-950",
                        diaryListOpen && !mobileEntryOpen ? "hidden md:flex" : "flex",
                    ].join(" ")}
                >
                    {!selected ? (
                        <div className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-4 py-8 sm:py-12">
                            <div className="hidden w-full max-w-lg min-w-0 md:block">
                                <DiaryMotivationPanel
                                    key={`diary-motivation-empty-${moodTick}`}
                                    {...motivationPanelProps}
                                    wordCount={todayWords}
                                />
                            </div>
                            <p className="hidden max-w-sm text-center text-sm text-zinc-600 md:block dark:text-zinc-400">
                                {entries.length === 0
                                    ? t("notesDiaryEmptyMotivation")
                                    : t("notesDiaryNoTodayYet")}
                            </p>
                            <button
                                type="button"
                                onClick={() => void writeToday()}
                                disabled={writeBusy}
                                className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                            >
                                {writeBusy ? (
                                    <Loader2
                                        className="h-4 w-4 shrink-0 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <CalendarDays
                                        className="h-4 w-4 shrink-0"
                                        strokeWidth={2}
                                        aria-hidden
                                    />
                                )}
                                {t("notesDiaryWriteToday")}
                            </button>
                            {diaryListOpen && entries.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setMobileEntryOpen(false)}
                                    className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-800 md:hidden dark:text-zinc-400 dark:hover:text-zinc-100"
                                >
                                    <ChevronLeft className="h-4 w-4" strokeWidth={2.25} />
                                    {t("notesDiaryOpenList")}
                                </button>
                            ) : null}
                        </div>
                    ) : (
                        <>
                            <div className="shrink-0 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800 sm:px-5 sm:py-3">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                        {!diaryListOpen ? (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setDiaryListOpenPersisted(true)
                                                }
                                                className="shrink-0 rounded-lg border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                                title={t("notesDiaryOpenList")}
                                                aria-label={t("notesDiaryOpenList")}
                                            >
                                                <ChevronRight
                                                    className="h-4 w-4"
                                                    strokeWidth={2.25}
                                                />
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => setMobileEntryOpen(false)}
                                                className="shrink-0 rounded-lg border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-50 md:hidden dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                                title={t("notesDiaryOpenList")}
                                                aria-label={t("notesDiaryOpenList")}
                                            >
                                                <ChevronLeft
                                                    className="h-4 w-4"
                                                    strokeWidth={2.25}
                                                />
                                            </button>
                                        )}
                                        <h2 className="text-base font-semibold leading-snug text-zinc-900 dark:text-zinc-50 sm:text-lg">
                                            {diaryEntryListLabel(
                                                selected.title,
                                                selected.diaryDate,
                                                loc,
                                            )}
                                        </h2>
                                        {selected.diaryDate === todayYmd ? (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-900/50 dark:text-amber-100">
                                                {t("notesDiaryToday")}
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-0.5">
                                        {canChat ? (
                                            <div className="mr-1 inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
                                                {(["write", "chat"] as const).map((x) => {
                                                    const on = (x === "chat") === chatting;
                                                    const Icon = x === "chat" ? MessageCircle : PenLine;
                                                    return (
                                                        <button
                                                            key={x}
                                                            type="button"
                                                            aria-pressed={on}
                                                            onClick={() => switchView(x)}
                                                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold sm:text-sm ${
                                                                on
                                                                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50"
                                                                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                                                            }`}
                                                        >
                                                            <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                                                            {t(x === "write" ? "diaryTabWrite" : "diaryTabChat")}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : null}
                                        <button
                                            type="button"
                                            disabled={!enoughWords || dayDone || finishing || chatsWaiting > 0}
                                            onClick={() => void finishDay()}
                                            title={`${dayWords}/${DIARY_WORD_GOAL}`}
                                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed sm:text-sm ${
                                                dayDone
                                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                                    : enoughWords
                                                      ? "bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                                                      : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
                                            }`}
                                        >
                                            {finishing ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                                            ) : (
                                                <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
                                            )}
                                            {t("diaryDone")}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEntryToDelete(selected)}
                                            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-red-400"
                                            title={t("notesDiaryDeleteAria")}
                                            aria-label={t("notesDiaryDeleteAria")}
                                        >
                                            <Trash2 className="h-4 w-4" strokeWidth={2} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div
                                ref={diaryEditorRootRef}
                                className={`min-h-0 flex-1 overflow-x-hidden px-3 py-3 sm:px-5 sm:py-4 ${
                                    chatting ? "flex flex-col overflow-y-hidden" : "overflow-y-auto"
                                }`}
                            >
                                <div
                                    className={`mb-2 w-full min-w-0 shrink-0 md:block ${chatting ? "" : "hidden"}`}
                                >
                                    <DiaryMotivationPanel
                                        key={`diary-motivation-${moodTick}`}
                                        {...motivationPanelProps}
                                        wordCount={dayWords}
                                        prompt={
                                            !chatting ? undefined : isToday ? (
                                                <DiaryChatTopicBar
                                                    onStarted={chatStarted}
                                                    t={t}
                                                />
                                            ) : (
                                                <></>
                                            )
                                        }
                                        compact
                                    />
                                </div>
                                {chatting ? (
                                    <DiaryChatRoom
                                        chat={openChat}
                                        dayChats={dayChats}
                                        loading={chatsLoading}
                                        onStarted={chatStarted}
                                        onOpen={setOpenChatId}
                                        onChange={setChats}
                                        locked={finishing}
                                        onWaiting={(on) => setChatsWaiting((n) => n + (on ? 1 : -1))}
                                        t={t}
                                    />
                                ) : isEditorReady ? (
                                    <>
                                        <RichTextEditor
                                            ref={diaryRteRef}
                                            key={selectedId}
                                            value={body}
                                            onChange={setBody}
                                            readOnly={false}
                                            placeholder={t("bodyPlaceholder")}
                                            minHeightClassName="min-h-[60dvh] md:min-h-[260px]"
                                            compactSpacing
                                            defaultLineHeight="1.5"
                                            lineHeightStorageKey="ken-diary-editor-line-height"
                                            spellCheck
                                            spellCheckLang="en"
                                        />
                                        {pageReview ? (
                                            <div ref={pageFixesRef}>
                                                <DiaryFixes fixes={pageReview.fixes} t={t} />
                                            </div>
                                        ) : null}
                                    </>
                                ) : (
                                    <div
                                        className="min-h-[min(45dvh,280px)] animate-pulse rounded-lg bg-zinc-100 md:min-h-[260px] dark:bg-zinc-800/60"
                                        aria-hidden
                                    />
                                )}
                            </div>
                        </>
                    )}
                </main>
            </div>

            {diarySelToolbar ? (
                <IeltsExamLookupStack
                    toolbar={diarySelToolbar}
                    dismissRootRef={diaryEditorRootRef}
                    showHighlightButtons={false}
                    onHighlight={() => {}}
                    onUnhighlight={() => {}}
                    onFlashcard={openFlashcardFromSelection}
                    onInsertText={insertTextFromTranslation}
                    onClose={() => setDiarySelToolbar(null)}
                />
            ) : null}

            {showFlashcardModal ? (
                <AddFlashcardModal
                    initialWord={flashcardInitialWord}
                    initialExample={flashcardInitialExample}
                    onClose={() => {
                        setShowFlashcardModal(false);
                        setFlashcardInitialWord("");
                        setFlashcardInitialExample("");
                    }}
                    onSaved={() => toast.success(t("flashcardSavedFromSelection"))}
                />
            ) : null}

            {entryToDelete ? (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
                    onClick={() => !deleteBusy && setEntryToDelete(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="diary-delete-title"
                >
                    <div
                        className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
                        onClick={(ev) => ev.stopPropagation()}
                    >
                        <h2
                            id="diary-delete-title"
                            className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
                        >
                            {t("notesDiaryDeleteConfirm")}
                        </h2>
                        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                            {t("notesDiaryDeleteWarn")}
                        </p>
                        <div className="mt-6 flex justify-end gap-2">
                            <button
                                type="button"
                                disabled={deleteBusy}
                                onClick={() => setEntryToDelete(null)}
                                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                            >
                                {t("cancel")}
                            </button>
                            <button
                                type="button"
                                disabled={deleteBusy}
                                onClick={() => void confirmDeleteDiaryEntry()}
                                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-700"
                            >
                                {deleteBusy ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                ) : null}
                                {t("deleteButton")}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
