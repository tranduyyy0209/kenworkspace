"use client";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { ChevronLeft, BookText, Link2, Maximize2, Minimize2 } from "lucide-react";
import { getWritingTest } from "@/lib/writing-data";
import { getWritingContent } from "@/lib/writing-content";
import { useI18n } from "@/components/i18n-provider";
import { WritingTask1WordCount } from "@/components/exam-countdown";
import { getWritingProgress, getPublicWritingByUsername } from "@/lib/writing-progress";
import { saveWritingExamProgress } from "@/lib/ielts-exam-save";
import { useIeltsExamAuthor } from "@/lib/use-ielts-exam-author";
import { useIeltsSharedReviewSync } from "@/lib/use-ielts-shared-review-sync";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import {
    AddFlashcardModal,
    HighlightableSegment,
    HighlightsContext,
    WritingFeedbackPanel,
    WritingReviewButton,
} from "@/components/ielts";
import { CommentEditPopover } from "@/components/ielts/CommentEditPopover";
import {
    InlineReviewPopup,
    type InlineReviewContextType,
} from "@/components/ielts/InlineReviewPopup";
import { IeltsExamLookupStack, type IeltsExamToolbarState } from "@/components/ielts/IeltsExamLookupStack";
import { isNodeInsideEssayEditor } from "@/lib/ielts-selection-essay-editor";
import {
    isIeltsSelectionNoteShortcut,
    shouldIgnoreIeltsSelectionNoteShortcut,
} from "@/lib/ielts-selection-note-shortcut";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { useWritingFeedback } from "@/components/ielts/use-writing-feedback";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import {
    minWordsForWritingFeedback,
    writingFeedbackWordCount,
    essayPlainTextFromHtml,
    WRITING_ESSAY_SEGMENT_IDS,
} from "@/lib/ielts-writing-feedback";
import type { IeltsExamSelectionPendingAction } from "@/hooks/use-ielts-exam-selection";
import type { RichTextEditorHandle } from "@/components/RichTextEditor";
import { parseStoredWritingFeedback } from "@/lib/ielts-writing-feedback-parse";
import {
    emptyGuideProgress,
    getWritingTask1Guide,
    mergeGuideSentencesToHtml,
    parseGuideProgress,
    type WritingTask1GuideProgress,
} from "@/lib/writing-task1-guide";
import type { WritingProgressFeedback } from "@/lib/writing-progress";
import { WritingEssayNotesPanel } from "@/components/ielts-writing/WritingEssayNotesPanel";
import { WritingTask1GuidePanel } from "@/components/ielts-writing/WritingTask1GuidePanel";
import { WritingTask1SplitLayout } from "@/components/ielts-writing/WritingTask1SplitLayout";
import { WritingTask2GuideWorkspace } from "@/components/ielts-writing/WritingTask2GuideWorkspace";
import {
    emptyTask2GuideProgress,
    parseTask2GuideProgress,
    type WritingTask2GuideProgress,
} from "@/lib/writing-task2-guide";
const RichTextEditor = dynamic(
    () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
    { ssr: false, loading: () => <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800"/> },
);
function writingViewPath(username: string, setId: string, testId: string) {
    return `/ielts-writing/view/${encodeURIComponent(username)}/${setId}/${testId}`;
}

export default function WritingTestPage() {
    const { t, locale } = useI18n();
    const { user, ownUsername, authorUsername, isViewingOther } =
        useIeltsExamAuthor();
    const canEditAnswers = !isViewingOther;
    const params = useParams<{
        setId: string;
        testId: string;
    }>();
    const searchParams = useSearchParams();
    const setId = params.setId ?? "";
    const testId = params.testId ?? "";
    const data = useMemo(() => getWritingTest(setId, testId), [setId, testId]);
    const content = useMemo(() => getWritingContent(setId, testId), [setId, testId]);
    const task1Guide = useMemo(
        () =>
            content?.task1.prompt
                ? getWritingTask1Guide(setId, testId, {
                      prompt: content.task1.prompt,
                  })
                : null,
        [setId, testId, content?.task1.prompt],
    );
    const showTask1GuideTab = Boolean(content?.task1.prompt);
    const showTask2GuideTab = Boolean(content?.task2?.prompt);
    const [task1Mode, setTask1Mode] = useState<"free" | "guide">("free");
    const [guideProgress, setGuideProgress] = useState<WritingTask1GuideProgress>(
        () => emptyGuideProgress(task1Guide?.sentences.length ?? 9),
    );
    const [writingFeedback, setWritingFeedback] = useState<WritingProgressFeedback>({});
    const [guideMergedHint, setGuideMergedHint] = useState(false);
    const [task1Html, setTask1Html] = useState("");
    const [task2Html, setTask2Html] = useState("");
    const [task2Mode, setTask2Mode] = useState<"free" | "guide">("free");
    const [task2GuideProgress, setTask2GuideProgress] =
        useState<WritingTask2GuideProgress>(emptyTask2GuideProgress);
    const [shareCopied, setShareCopied] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const { highlights, setHighlights } = useIeltsSharedReviewSync(
        "writing",
        setId,
        testId,
    );
    const [toolbar, setToolbar] = useState<(IeltsExamToolbarState & {
        segmentId: string;
        start: number;
        end: number;
        highlightId?: string;
    }) | null>(null);
    const [essayToolbar, setEssayToolbar] = useState<
        (IeltsExamToolbarState & {
            task: 1 | 2;
            segmentId: string;
            start: number;
            end: number;
            docFrom?: number;
            docTo?: number;
            highlightId?: string;
        }) | null
    >(null);
    const [essayPendingAction, setEssayPendingAction] =
        useState<IeltsExamSelectionPendingAction>(null);
    const [toolbarPendingAction, setToolbarPendingAction] =
        useState<IeltsExamSelectionPendingAction>(null);
    const task1EditorRef = useRef<RichTextEditorHandle>(null);
    const task2EditorRef = useRef<RichTextEditorHandle>(null);
    const [aiReview, setAiReview] = useState<{
        x: number;
        y: number;
        selectedText: string;
        context?: string;
        contextType: InlineReviewContextType;
    } | null>(null);
    const [showFlashcardModal, setShowFlashcardModal] = useState(false);
    const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
    const [flashcardInitialExample, setFlashcardInitialExample] = useState("");
    const [inlineReview, setInlineReview] = useState<{ id: string; comment: string; x: number; y: number } | null>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const progressReadyRef = useRef(false);
    const skipAutosaveRef = useRef(true);
    const AUTOSAVE_MS = 1400;
    const [saveHint, setSaveHint] = useState<"idle" | "saving" | "saved">("idle");
    const {
        task1Feedback,
        task2Feedback,
        loadingTask,
        errorTask,
        requestFeedback,
        hydrateTask1,
        hydrateTask2,
        clearTask1,
        clearTask2,
        clearError,
    } = useWritingFeedback(locale);
    const task1Words = useMemo(() => writingFeedbackWordCount(task1Html), [task1Html]);
    const task2Words = useMemo(() => writingFeedbackWordCount(task2Html), [task2Html]);
    const minWordsT1 = minWordsForWritingFeedback(1);
    const minWordsT2 = minWordsForWritingFeedback(2);
    const task1EssayNotes = useMemo(
        () =>
            highlights.filter(
                (h) =>
                    h.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1 &&
                    h.type === "comment",
            ),
        [highlights],
    );
    const task2EssayNotes = useMemo(
        () =>
            highlights.filter(
                (h) =>
                    h.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2 &&
                    h.type === "comment",
            ),
        [highlights],
    );
    const addHighlight = useCallback((segmentId: string, start: number, end: number, type?: 'comment', comment?: string, snippet?: string): string | null => {
        if (start >= end)
            return null;
        const id = crypto.randomUUID();
        setHighlights((prev) => [
            ...prev,
            {
                id,
                segmentId,
                start,
                end,
                ...(type ? { type } : {}),
                ...(comment !== undefined ? { comment } : {}),
                ...(snippet ? { snippet } : {}),
            },
        ]);
        return id;
    }, [setHighlights]);
    const removeHighlight = useCallback((id: string) => {
        setHighlights((prev) => {
            const target = prev.find((h) => h.id === id);
            if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1) {
                task1EditorRef.current?.removeEssayNoteMark(id);
            } else if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2) {
                task2EditorRef.current?.removeEssayNoteMark(id);
            }
            return prev.filter((h) => h.id !== id);
        });
    }, [setHighlights]);
    const updateHighlightComment = useCallback((id: string, comment: string) => {
        setHighlights((prev) => {
            const target = prev.find((h) => h.id === id);
            if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1) {
                task1EditorRef.current?.updateEssayNoteMarkComment(id, comment);
            } else if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2) {
                task2EditorRef.current?.updateEssayNoteMarkComment(id, comment);
            }
            return prev.map((h) => h.id === id ? { ...h, comment } : h);
        });
    }, [setHighlights]);
    const getSelectionSegmentInfo = useCallback((): {
        segmentId: string;
        start: number;
        end: number;
        highlightId?: string;
        x: number;
        y: number;
    } | null => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed)
            return null;
        if (isNodeInsideEssayEditor(sel.anchorNode))
            return null;
        let el: Node | null = sel.anchorNode;
        if (!el)
            return null;
        while (el && el.nodeType !== Node.ELEMENT_NODE)
            el = el.parentNode;
        const segment = (el as Element)?.closest?.("[data-segment-id]") as HTMLElement | null;
        if (!segment)
            return null;
        const segmentId = segment.getAttribute("data-segment-id");
        if (!segmentId)
            return null;
        try {
            const range = sel.getRangeAt(0);
            const r = document.createRange();
            r.setStart(segment, 0);
            r.setEnd(range.startContainer, range.startOffset);
            const rawStart = r.toString().length;
            r.setStart(segment, 0);
            r.setEnd(range.endContainer, range.endOffset);
            const rawEnd = r.toString().length;
            if (rawStart >= rawEnd)
                return null;
            const start = rawStart;
            const end = rawEnd;
            const rect = range.getBoundingClientRect();
            const highlightId = highlights.find(
                (h) => h.segmentId === segmentId && start < h.end && end > h.start,
            )?.id;
            return {
                segmentId,
                start,
                end,
                highlightId,
                x: rect.left + rect.width / 2,
                y: rect.top - 8,
            };
        }
        catch {
            return null;
        }
    }, [highlights]);
    useEffect(() => {
        const onMouseUp = () => {
            if (!contentRef.current)
                return;
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed) {
                setToolbar(null);
                return;
            }
            if (isNodeInsideEssayEditor(sel.anchorNode)) {
                setToolbar(null);
                setEssayToolbar(null);
                return;
            }
            const info = getSelectionSegmentInfo();
            if (!info || !contentRef.current.contains(sel.anchorNode)) {
                setToolbar(null);
                return;
            }
            const range = sel.getRangeAt(0);
            const anchor = getSelectionAnchor(range);
            if (!anchor) { setToolbar(null); return; }
            setEssayToolbar(null);
            setToolbar({
                anchor,
                segmentId: info.segmentId,
                start: info.start,
                end: info.end,
                highlightId: info.highlightId,
                selectedText: sel.toString(),
                sentenceContext: getSentenceContextFromRange(range),
                hasHighlightId: Boolean(info.highlightId),
            });
        };
        document.addEventListener("mouseup", onMouseUp);
        return () => document.removeEventListener("mouseup", onMouseUp);
    }, [getSelectionSegmentInfo]);
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (!isIeltsSelectionNoteShortcut(e)) return;
            if (shouldIgnoreIeltsSelectionNoteShortcut(e.target)) return;
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
            const range = sel.getRangeAt(0);
            if (isNodeInsideEssayEditor(sel.anchorNode)) return;
            e.preventDefault();
            e.stopPropagation();
            if (toolbar) {
                setToolbarPendingAction("note");
                return;
            }
            if (essayToolbar) {
                setEssayPendingAction("note");
                return;
            }
            const info = getSelectionSegmentInfo();
            if (!info || !contentRef.current?.contains(sel.anchorNode)) return;
            const anchor = getSelectionAnchor(range);
            if (!anchor) return;
            setEssayToolbar(null);
            setToolbar({
                anchor,
                segmentId: info.segmentId,
                start: info.start,
                end: info.end,
                highlightId: info.highlightId,
                selectedText: sel.toString(),
                sentenceContext: getSentenceContextFromRange(range),
                hasHighlightId: Boolean(info.highlightId),
            });
            setToolbarPendingAction("note");
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
    }, [getSelectionSegmentInfo, toolbar, essayToolbar]);
    useEffect(() => {
        if (!setId || !testId) return;
        progressReadyRef.current = false;
        skipAutosaveRef.current = true;
        setTask1Mode("free");
        setTask2Mode("free");
        setGuideMergedHint(false);
        if (task1Guide) {
            setGuideProgress(emptyGuideProgress(task1Guide.sentences.length));
        }
        setTask2GuideProgress(emptyTask2GuideProgress());
        let cancelled = false;
        void (async () => {
            try {
                if (user && !isViewingOther) {
                    const row = await getWritingProgress(setId, testId);
                    if (!row || cancelled) return;
                    setTask1Html(row.task1Html);
                    setTask2Html(row.task2Html);
                    setWritingFeedback(row.feedback ?? {});
                    const storedT1 = parseStoredWritingFeedback(row.feedback?.task1);
                    const storedT2 = parseStoredWritingFeedback(row.feedback?.task2);
                    if (storedT1) hydrateTask1(storedT1);
                    if (storedT2) hydrateTask2(storedT2);
                    if (task1Guide && row.feedback?.task1Guide) {
                        setGuideProgress(
                            parseGuideProgress(
                                row.feedback.task1Guide,
                                task1Guide.sentences.length,
                            ),
                        );
                    }
                    if (row.feedback?.task2Guide) {
                        setTask2GuideProgress(
                            parseTask2GuideProgress(row.feedback.task2Guide),
                        );
                    }
                    return;
                }
                const row = await getPublicWritingByUsername(authorUsername, setId, testId);
                if (!row || cancelled) return;
                setTask1Html(row.task1Html);
                setTask2Html(row.task2Html);
            } catch {
                /* guest or offline */
            } finally {
                if (!cancelled) {
                    progressReadyRef.current = true;
                    skipAutosaveRef.current = false;
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [setId, testId, user, authorUsername, isViewingOther, task1Guide, hydrateTask1, hydrateTask2]);

    useEffect(() => {
        if (task1Feedback?.feedback) {
            setWritingFeedback((prev) => ({
                ...prev,
                task1: task1Feedback.feedback,
            }));
        }
    }, [task1Feedback]);

    useEffect(() => {
        if (task2Feedback?.feedback) {
            setWritingFeedback((prev) => ({
                ...prev,
                task2: task2Feedback.feedback,
            }));
        }
    }, [task2Feedback]);

    useEffect(() => {
        const task = searchParams.get("task");
        if (task !== "1" && task !== "2") return;
        const el = document.getElementById(`writing-task-${task}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, [searchParams, content]);

    useEffect(() => {
        if (!progressReadyRef.current || skipAutosaveRef.current) return;
        if (!setId || !testId || !canEditAnswers) return;
        setSaveHint("saving");
        const timer = window.setTimeout(() => {
            void saveWritingExamProgress({
                user,
                username: ownUsername,
                setId,
                testId,
                task1Html,
                task2Html,
                feedback: {
                    ...writingFeedback,
                    ...(task1Guide ? { task1Guide: guideProgress } : {}),
                    ...(showTask2GuideTab ? { task2Guide: task2GuideProgress } : {}),
                },
            }).then((result) => {
                if (!result.ok) return;
                setSaveHint("saved");
                if (result.dailyWritingWords != null) {
                    void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
                        ({ publishIeltsWritingWordsCounter }) =>
                            publishIeltsWritingWordsCounter(
                                result.dailyWritingWords!,
                                result.dailyWritingCompleted,
                            ),
                    );
                }
            });
        }, AUTOSAVE_MS);
        return () => window.clearTimeout(timer);
    }, [task1Html, task2Html, setId, testId, user, ownUsername, canEditAnswers, writingFeedback, task1Guide, guideProgress, showTask2GuideTab, task2GuideProgress]);

    const handleTask2EssayHtmlSync = useCallback((html: string) => {
        setTask2Html(html);
    }, []);

    const handleMergeGuideToEssay = useCallback(() => {
        if (!task1Guide) return;
        const html = mergeGuideSentencesToHtml(
            guideProgress.sentenceDrafts,
            task1Guide,
        );
        setTask1Html(html);
        setTask1Mode("free");
        setGuideMergedHint(true);
        window.setTimeout(() => setGuideMergedHint(false), 4000);
    }, [task1Guide, guideProgress]);

    const shareUrl =
        typeof window !== "undefined"
            ? `${window.location.origin}${writingViewPath(ownUsername, setId, testId)}`
            : "";

    const copyShareLink = useCallback(() => {
        if (!shareUrl) return;
        void navigator.clipboard.writeText(shareUrl).then(() => {
            setShareCopied(true);
            window.setTimeout(() => setShareCopied(false), 2000);
        });
    }, [shareUrl]);
    const handleHighlightClick = useCallback(() => {
        if (!toolbar)
            return;
        addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
        window.getSelection()?.removeAllRanges();
        setToolbar(null);
    }, [toolbar, addHighlight]);
    const handleUnhighlightClick = useCallback(() => {
        if (!toolbar?.highlightId)
            return;
        removeHighlight(toolbar.highlightId);
        window.getSelection()?.removeAllRanges();
        setToolbar(null);
    }, [toolbar, removeHighlight]);
    const handleFlashcardClick = useCallback((word: string) => {
        setFlashcardInitialWord(word);
        setFlashcardInitialExample(toolbar?.sentenceContext?.trim() ?? "");
        setShowFlashcardModal(true);
        window.getSelection()?.removeAllRanges();
        setToolbar(null);
    }, [toolbar?.sentenceContext]);
    const openAiReview = useCallback((
        anchor: { x: number; top: number },
        selectedText: string,
        context: string | undefined,
        contextType: InlineReviewContextType,
    ) => {
        setAiReview({
            x: anchor.x,
            y: anchor.top,
            selectedText,
            context,
            contextType,
        });
        window.getSelection()?.removeAllRanges();
    }, []);
    const handleEssayAiReview = useCallback((text: string) => {
        if (!essayToolbar)
            return;
        openAiReview(
            essayToolbar.anchor,
            text,
            essayToolbar.sentenceContext ?? undefined,
            essayToolbar.task === 1 ? "writing-task1" : "writing-task2",
        );
        setEssayToolbar(null);
    }, [essayToolbar, openAiReview]);
    const handlePassageAiReview = useCallback((text: string) => {
        if (!toolbar)
            return;
        openAiReview(
            toolbar.anchor,
            text,
            toolbar.sentenceContext ?? undefined,
            "reading",
        );
        setToolbar(null);
    }, [toolbar, openAiReview]);
    const handleCommentClick = useCallback((comment: string) => {
        if (!toolbar) return;
        addHighlight(toolbar.segmentId, toolbar.start, toolbar.end, 'comment', comment);
        window.getSelection()?.removeAllRanges();
        setToolbar(null);
    }, [toolbar, addHighlight]);
    const openEssayToolbar = useCallback((
        task: 1 | 2,
        text: string,
        x: number,
        y: number,
        meta?: {
            approxPlainStart: number;
            approxPlainEnd: number;
            docFrom: number;
            docTo: number;
        },
    ) => {
        setToolbar(null);
        const html = task === 1 ? task1Html : task2Html;
        const segmentId =
            task === 1 ? WRITING_ESSAY_SEGMENT_IDS.task1 : WRITING_ESSAY_SEGMENT_IDS.task2;
        const start = meta?.approxPlainStart ?? 0;
        const end =
            meta?.approxPlainEnd ?? start + Math.max(0, text.trim().length);
        const highlightId = highlights.find(
            (h) => h.segmentId === segmentId && start >= h.start && end <= h.end,
        )?.id;
        setEssayToolbar({
            anchor: { x, top: y - 8, bottom: y },
            selectedText: text,
            sentenceContext: essayPlainTextFromHtml(html),
            hasHighlightId: Boolean(highlightId),
            task,
            segmentId,
            start,
            end,
            docFrom: meta?.docFrom,
            docTo: meta?.docTo,
            highlightId,
        });
    }, [task1Html, task2Html, highlights]);
    const handleEssayCommentClick = useCallback((comment: string) => {
        if (!essayToolbar) return;
        const { task, segmentId, start, end, selectedText, docFrom, docTo } = essayToolbar;
        const id = addHighlight(
            segmentId,
            start,
            end,
            "comment",
            comment,
            selectedText.trim(),
        );
        if (!id) return;
        const ref = task === 1 ? task1EditorRef : task2EditorRef;
        if (
            typeof docFrom === "number" &&
            typeof docTo === "number" &&
            docTo > docFrom
        ) {
            ref.current?.applyEssayNoteAtDocRange(docFrom, docTo, id, comment);
        } else {
            ref.current?.applyEssayNoteAtPlainOffsets(start, end, id, comment);
        }
        window.getSelection()?.removeAllRanges();
        setEssayToolbar(null);
    }, [essayToolbar, addHighlight]);
    const insertEssayTextFromTranslation = useCallback((text: string) => {
        const ref = essayToolbar?.task === 2 ? task2EditorRef : task1EditorRef;
        ref.current?.replaceSelection(text);
    }, [essayToolbar?.task]);
    const openEssayNoteEdit = useCallback(
        (id: string, comment: string, x: number, y: number) => {
            setInlineReview({ id, comment, x, y });
        },
        [],
    );
    const beginAddEssayNote = useCallback(
        (task: 1 | 2) => {
            const ref = task === 1 ? task1EditorRef : task2EditorRef;
            const sel = ref.current?.getSelectionForLookup();
            if (!sel) return;
            openEssayToolbar(task, sel.text, sel.x, sel.y, {
                approxPlainStart: sel.approxPlainStart,
                approxPlainEnd: sel.approxPlainEnd,
                docFrom: sel.docFrom,
                docTo: sel.docTo,
            });
            setEssayPendingAction("note");
        },
        [openEssayToolbar],
    );
    const openEssayNoteEditCentered = useCallback(
        (id: string, comment: string) => {
            openEssayNoteEdit(
                id,
                comment,
                Math.round(window.innerWidth * 0.5),
                Math.min(Math.round(window.innerHeight * 0.35), 320),
            );
        },
        [openEssayNoteEdit],
    );
    useEffect(() => {
        if (!essayToolbar) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLTextAreaElement) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const word = essayToolbar.selectedText.trim();
            if ((e.key === "f" || e.key === "F") && word) {
                e.preventDefault();
                setFlashcardInitialWord(word);
                setFlashcardInitialExample(essayToolbar.sentenceContext?.trim() ?? "");
                setShowFlashcardModal(true);
                setEssayToolbar(null);
            } else if (e.key === "n" || e.key === "N") {
                e.preventDefault();
                setEssayPendingAction("note");
            } else if ((e.key === "e" || e.key === "E") && word) {
                e.preventDefault();
                openAiReview(
                    essayToolbar.anchor,
                    word,
                    essayToolbar.sentenceContext ?? undefined,
                    essayToolbar.task === 1 ? "writing-task1" : "writing-task2",
                );
                setEssayToolbar(null);
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [essayToolbar, openAiReview]);
    const highlightsValue = useMemo(() => ({
        highlights, addHighlight, removeHighlight, updateHighlightComment,
        onCommentClick: (id: string, comment: string, x: number, y: number) => setInlineReview({ id, comment, x, y })
    }), [highlights, addHighlight, removeHighlight, updateHighlightComment]);
    const toggleFullscreen = useCallback(() => {
        if (typeof document === "undefined")
            return;
        const doc = document as Document & {
            webkitFullscreenElement?: Element;
            webkitExitFullscreen?: () => Promise<void>;
        };
        const el = document.documentElement as HTMLElement & {
            webkitRequestFullscreen?: () => Promise<void>;
        };
        if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
            if (el.requestFullscreen)
                el.requestFullscreen();
            else if (el.webkitRequestFullscreen)
                el.webkitRequestFullscreen();
            setIsFullscreen(true);
        }
        else {
            if (doc.exitFullscreen)
                doc.exitFullscreen();
            else if (doc.webkitExitFullscreen)
                doc.webkitExitFullscreen();
            setIsFullscreen(false);
        }
    }, []);
    if (!data)
        notFound();
    return (<IeltsPracticePageShell>
      <nav className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-4 py-2.5 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 sm:px-5 sm:py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
            <BookText className="h-5 w-5"/>
          </div>
          <div className="min-w-0 leading-tight">
            <p className="font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
              {t("ieltsWritingTest")}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {data.set.examLabel} – {data.label}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WritingTask1WordCount
            html={task1Html}
            targetWords={150}
            label={t("writingWordCountUnit")}
            ariaLabel={t("writingTask1WordCountAria")}
          />
          {saveHint === "saved" && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {t("writingSavedToCloud")}
            </span>
          )}
          {shareUrl ? (
            <button
              type="button"
              onClick={copyShareLink}
              title={t("writingTutorLinkHint")}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100 dark:hover:bg-sky-900/60"
            >
              <Link2 className="h-3.5 w-3.5" />
              {shareCopied ? t("writingShareLinkCopied") : t("writingTutorLink")}
            </button>
          ) : null}
          <button type="button" onClick={toggleFullscreen} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" aria-label={t("ariaToggleFullscreen")} title={t("ariaToggleFullscreen")}>
            {isFullscreen ? <Minimize2 className="h-4 w-4"/> : <Maximize2 className="h-4 w-4"/>}
          </button>
          <Link href="/ielts/writing" className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-200 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600" aria-label={t("ariaBackToTestList")}>
            <ChevronLeft className="h-4 w-4"/>
            <span>{t("testList")}</span>
          </Link>
        </div>
      </nav>

      {content ? (<div ref={contentRef} className="relative space-y-8 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
          <HighlightsContext.Provider value={highlightsValue}>
          
          <section id="writing-task-1" className="border-b border-zinc-200 pb-6 dark:border-zinc-700">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {t("writingTask1")}
                </h2>
                {task1Mode !== "guide" ? (
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {t("writingTask1Desc")}
                  </p>
                ) : null}
              </div>
              {showTask1GuideTab ? (
                <div
                  className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                  role="tablist"
                  aria-label={t("writingTask1")}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={task1Mode === "free"}
                    onClick={() => setTask1Mode("free")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      task1Mode === "free"
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {t("writingTabFreeWrite")}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={task1Mode === "guide"}
                    onClick={() => setTask1Mode("guide")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      task1Mode === "guide"
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {t("writingTabGuided")}
                  </button>
                </div>
              ) : null}
            </div>
            {task1Mode === "guide" && task1Guide ? (
              <>
                {guideMergedHint ? (
                  <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                    {t("writingGuideMergedToast")}
                  </p>
                ) : null}
                <WritingTask1SplitLayout
                  imageUrl={content.task1.imageUrl}
                  imageAlt={t("writingTask1ImageAlt")}
                  prompt={
                    <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 sm:text-[15px] sm:leading-7">
                      <HighlightableSegment id="writing-task1-prompt">
                        {content.task1.prompt}
                      </HighlightableSegment>
                    </p>
                  }
                >
                  <WritingTask1GuidePanel
                    guide={task1Guide}
                    prompt={content.task1.prompt}
                    imageUrl={content.task1.imageUrl}
                    referenceVisualShownAside
                    progress={guideProgress}
                    readOnly={!canEditAnswers}
                    locale={locale}
                    onProgressChange={setGuideProgress}
                    onMergeToEssay={handleMergeGuideToEssay}
                    t={t}
                  />
                </WritingTask1SplitLayout>
              </>
            ) : (
              <WritingTask1SplitLayout
                imageUrl={content.task1.imageUrl}
                imageAlt={t("writingTask1ImageAlt")}
                prompt={
                  <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 sm:text-[15px] sm:leading-7">
                    <HighlightableSegment id="writing-task1-prompt">
                      {content.task1.prompt}
                    </HighlightableSegment>
                  </p>
                }
              >
                <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {t("writingTask1Label")}
                </label>
                <RichTextEditor
                  ref={task1EditorRef}
                  readOnly={!canEditAnswers}
                  value={task1Html}
                  onChange={setTask1Html}
                  placeholder={t("writingTask1Placeholder")}
                  minHeightClassName="min-h-[280px] lg:min-h-[360px]"
                  essayNoteHighlights={task1EssayNotes}
                  essayNoteSegmentId={WRITING_ESSAY_SEGMENT_IDS.task1}
                  onEssayNoteMarkClick={openEssayNoteEdit}
                  onTextSelected={(text, x, y, meta) => {
                    openEssayToolbar(1, text, x, y, meta);
                  }}
                  onNoteShortcut={() => beginAddEssayNote(1)}
                  onTextSelectionCleared={() => setEssayToolbar(null)}
                />
                <WritingEssayNotesPanel
                  notes={task1EssayNotes}
                  plainText={task1EditorRef.current?.getPlainText() ?? ""}
                  editorRef={task1EditorRef}
                  readOnly={!canEditAnswers}
                  onAddNote={() => beginAddEssayNote(1)}
                  onEditNote={openEssayNoteEditCentered}
                  onDeleteNote={removeHighlight}
                  t={t}
                />
                <WritingReviewButton
                  task={1}
                  wordCount={task1Words}
                  minWords={minWordsT1}
                  loading={loadingTask === 1}
                  disabled={!content}
                  onClick={() => {
                    clearError();
                    void requestFeedback({
                      task: 1,
                      prompt: content.task1.prompt,
                      imageUrl: content.task1.imageUrl,
                      essayHtml: task1Html,
                    });
                  }}
                  t={t}
                />
                {errorTask?.task === 1 ? (
                  <p
                    className="mt-2 text-sm text-rose-600 dark:text-rose-400"
                    role="alert"
                  >
                    {errorTask.message === "too_short"
                      ? t("writingFeedbackErrorShort")
                      : errorTask.message === "network"
                        ? t("writingFeedbackErrorNetwork")
                        : t("writingFeedbackErrorGeneric")}
                  </p>
                ) : null}
                {task1Feedback ? (
                  <WritingFeedbackPanel
                    task={1}
                    feedback={task1Feedback.feedback}
                    imageFallback={task1Feedback.imageFallback}
                    uniformBands={task1Feedback.uniformBands}
                    onDismiss={clearTask1}
                    t={t}
                  />
                ) : null}
              </WritingTask1SplitLayout>
            )}
          </section>

          
          <section id="writing-task-2" className="pt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("writingTask2")}
              </h2>
              {showTask2GuideTab ? (
                <div
                  className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                  role="tablist"
                  aria-label={t("writingTask2")}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={task2Mode === "free"}
                    onClick={() => setTask2Mode("free")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      task2Mode === "free"
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {t("writingTabFreeWrite")}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={task2Mode === "guide"}
                    onClick={() => setTask2Mode("guide")}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                      task2Mode === "guide"
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    {t("writingTabGuidedT2")}
                  </button>
                </div>
              ) : null}
            </div>
            <p className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">
              {t("writingTask2Desc")}
            </p>
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                <HighlightableSegment id="writing-task2-prompt">
                  {content.task2.prompt}
                </HighlightableSegment>
              </p>
            </div>
            {task2Mode === "guide" && showTask2GuideTab ? (
              <WritingTask2GuideWorkspace
                prompt={content.task2.prompt}
                progress={task2GuideProgress}
                readOnly={!canEditAnswers}
                onProgressChange={setTask2GuideProgress}
                onEssayHtmlSync={handleTask2EssayHtmlSync}
                locale={locale}
                t={t}
                editorPanel={
                  <>
                    <RichTextEditor
                      ref={task2EditorRef}
                      readOnly={!canEditAnswers}
                      value={task2Html}
                      onChange={setTask2Html}
                      placeholder={t("writingTask2Placeholder")}
                      minHeightClassName="min-h-[300px]"
                      essayNoteHighlights={task2EssayNotes}
                      essayNoteSegmentId={WRITING_ESSAY_SEGMENT_IDS.task2}
                      onEssayNoteMarkClick={openEssayNoteEdit}
                      onTextSelected={(text, x, y, meta) => {
                        openEssayToolbar(2, text, x, y, meta);
                      }}
                      onNoteShortcut={() => beginAddEssayNote(2)}
                      onTextSelectionCleared={() => setEssayToolbar(null)}
                    />
                    <WritingEssayNotesPanel
                      notes={task2EssayNotes}
                      plainText={task2EditorRef.current?.getPlainText() ?? ""}
                      editorRef={task2EditorRef}
                      readOnly={!canEditAnswers}
                      onAddNote={() => beginAddEssayNote(2)}
                      onEditNote={openEssayNoteEditCentered}
                      onDeleteNote={removeHighlight}
                      t={t}
                    />
                <WritingReviewButton
                  task={2}
                  wordCount={task2Words}
                  minWords={minWordsT2}
                  loading={loadingTask === 2}
                  disabled={!content}
                  onClick={() => {
                    clearError();
                    void requestFeedback({
                      task: 2,
                      prompt: content.task2.prompt,
                      imageUrl: null,
                      essayHtml: task2Html,
                    });
                  }}
                  t={t}
                />
                {errorTask?.task === 2 ? (
                  <p
                    className="mt-2 text-sm text-rose-600 dark:text-rose-400"
                    role="alert"
                  >
                    {errorTask.message === "too_short"
                      ? t("writingFeedbackErrorShort")
                      : errorTask.message === "network"
                        ? t("writingFeedbackErrorNetwork")
                        : t("writingFeedbackErrorGeneric")}
                  </p>
                ) : null}
                {task2Feedback ? (
                  <WritingFeedbackPanel
                    task={2}
                    feedback={task2Feedback.feedback}
                    uniformBands={task2Feedback.uniformBands}
                    onDismiss={clearTask2}
                    t={t}
                  />
                ) : null}
                  </>
                }
              />
            ) : (
              <>
                <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {t("writingTask2Label")}
                </label>
                <RichTextEditor
                  ref={task2EditorRef}
                  readOnly={!canEditAnswers}
                  value={task2Html}
                  onChange={setTask2Html}
                  placeholder={t("writingTask2Placeholder")}
                  minHeightClassName="min-h-[300px]"
                  essayNoteHighlights={task2EssayNotes}
                  essayNoteSegmentId={WRITING_ESSAY_SEGMENT_IDS.task2}
                  onEssayNoteMarkClick={openEssayNoteEdit}
                  onTextSelected={(text, x, y, meta) => {
                    openEssayToolbar(2, text, x, y, meta);
                  }}
                  onNoteShortcut={() => beginAddEssayNote(2)}
                  onTextSelectionCleared={() => setEssayToolbar(null)}
                />
                <WritingEssayNotesPanel
                  notes={task2EssayNotes}
                  plainText={task2EditorRef.current?.getPlainText() ?? ""}
                  editorRef={task2EditorRef}
                  readOnly={!canEditAnswers}
                  onAddNote={() => beginAddEssayNote(2)}
                  onEditNote={openEssayNoteEditCentered}
                  onDeleteNote={removeHighlight}
                  t={t}
                />
                <WritingReviewButton
                  task={2}
                  wordCount={task2Words}
                  minWords={minWordsT2}
                  loading={loadingTask === 2}
                  disabled={!content}
                  onClick={() => {
                    clearError();
                    void requestFeedback({
                      task: 2,
                      prompt: content.task2.prompt,
                      imageUrl: null,
                      essayHtml: task2Html,
                    });
                  }}
                  t={t}
                />
                {errorTask?.task === 2 ? (
                  <p className="mt-2 text-sm text-rose-600 dark:text-rose-400" role="alert">
                    {errorTask.message === "too_short"
                      ? t("writingFeedbackErrorShort")
                      : errorTask.message === "network"
                        ? t("writingFeedbackErrorNetwork")
                        : t("writingFeedbackErrorGeneric")}
                  </p>
                ) : null}
                {task2Feedback ? (
                  <WritingFeedbackPanel
                    task={2}
                    feedback={task2Feedback.feedback}
                    uniformBands={task2Feedback.uniformBands}
                    onDismiss={clearTask2}
                    t={t}
                  />
                ) : null}
              </>
            )}
          </section>
          {toolbar && (
            <IeltsExamLookupStack
              toolbar={toolbar}
              dismissRootRef={contentRef}
              showHighlightButtons={true}
              onHighlight={handleHighlightClick}
              onUnhighlight={handleUnhighlightClick}
              onFlashcard={handleFlashcardClick}
              onAiReview={handlePassageAiReview}
              onComment={handleCommentClick}
              onClose={() => setToolbar(null)}
              pendingAction={toolbarPendingAction}
              onPendingActionHandled={() => setToolbarPendingAction(null)}
            />
          )}
          {essayToolbar && (
            <IeltsExamLookupStack
              toolbar={essayToolbar}
              dismissRootRef={contentRef}
              showHighlightButtons={false}
              onHighlight={() => {}}
              onUnhighlight={() => {}}
              onFlashcard={(word) => {
                setFlashcardInitialWord(word);
                setFlashcardInitialExample(essayToolbar.sentenceContext?.trim() ?? "");
                setShowFlashcardModal(true);
                setEssayToolbar(null);
              }}
              onAiReview={handleEssayAiReview}
              onComment={handleEssayCommentClick}
              onInsertText={insertEssayTextFromTranslation}
              pendingAction={essayPendingAction}
              onPendingActionHandled={() => setEssayPendingAction(null)}
              onClose={() => setEssayToolbar(null)}
            />
          )}
          {aiReview && (
            <InlineReviewPopup
              x={aiReview.x}
              y={aiReview.y}
              selectedText={aiReview.selectedText}
              context={aiReview.context}
              contextType={aiReview.contextType}
              onClose={() => setAiReview(null)}
            />
          )}
          {showFlashcardModal && (<AddFlashcardModal initialWord={flashcardInitialWord} initialExample={flashcardInitialExample} onClose={() => { setShowFlashcardModal(false); setFlashcardInitialWord(""); setFlashcardInitialExample(""); }}/>)}
          {inlineReview && (
            <CommentEditPopover
              x={inlineReview.x}
              y={inlineReview.y}
              initialComment={inlineReview.comment}
              onSave={(comment) => { updateHighlightComment(inlineReview.id, comment); setInlineReview(null); }}
              onDelete={() => { removeHighlight(inlineReview.id); setInlineReview(null); }}
              onClose={() => setInlineReview(null)}
            />
          )}
          </HighlightsContext.Provider>
        </div>) : (<div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">
            {t("writingNoContent")}
          </p>
        </div>)}
    </IeltsPracticePageShell>);
}
