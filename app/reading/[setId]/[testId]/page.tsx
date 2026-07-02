"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, BookText, ChevronLeft, ChevronRight, LayoutGrid, Link2, Loader2, Maximize2, Minimize2, Download, X } from "lucide-react";
import { IeltsReadingPrintSheet } from "@/components/reading/IeltsReadingPrintSheet";
import "@/components/ielts/ielts-exam-pdf.css";
import { exportIeltsExamToPdf } from "@/lib/export-ielts-exam-pdf";
import { AddFlashcardModal, HighlightableSegment, HighlightsContext, IeltsExamLookupStack, useFullscreen, getSelectionHighlightInfo, questionNavAnsweredClass, questionNavUnansweredClass, qBadgeBorderCorrectClass, qBadgeBorderNeutralClass, qBadgeBorderWrongClass, questionBoardUnansweredClass, } from "@/components/ielts";
import { CommentEditPopover } from "@/components/ielts/CommentEditPopover";
import { InlineReviewPopup } from "@/components/ielts/InlineReviewPopup";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { useIeltsExamSelection } from "@/hooks/use-ielts-exam-selection";
import type { ReadingTestResolved } from "@/lib/reading-data";
import type { ReadingContentMap } from "@/lib/reading-content";
import {
    buildReadingAnswerLocators,
    isReadingContentReady,
} from "@/lib/reading-content-client-utils";
import { splitReadingPassageParagraphs } from "@/lib/reading-passage-format";
import { getNormalizedAnswer } from "@/lib/ielts-utils";
import { saveReadingExamProgress } from "@/lib/ielts-exam-save";
import {
    clearIeltsExamLocalDraft,
    pickBestInProgressDraft,
    readIeltsExamLocalDraft,
    writeIeltsExamLocalDraft,
} from "@/lib/ielts-exam-local-draft";
import { markLocalPracticeSectionComplete } from "@/lib/ielts-practice-section-progress";
import { useIeltsExamAuthor } from "@/lib/use-ielts-exam-author";
import { useIeltsSharedReviewSync } from "@/lib/use-ielts-shared-review-sync";
import {
    READING_PART_COUNTS,
    READING_PART_STARTS,
    computeBandFromAnswers,
    getPublicReading,
    parseStoredAnswers,
} from "@/lib/reading-progress";
import { collectReadingChooseTwoPairs } from "@/lib/reading-choose-two";
import {
    formatListeningResultCorrectAnswer,
    isListeningQuestionCorrect,
} from "@/lib/listening-choose-two-score";
import { markReadingPartDailyTaskIfComplete } from "@/lib/daily-task-ielts-mark";
import { readingPracticeSectionKey } from "@/lib/reading-practice-catalog";
import { authFetch } from "@/lib/auth-context";
import { IeltsResultModal } from "@/components/ielts-result-modal";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import { ExamTimer } from "@/components/exam-countdown";
import { Tooltip } from "@/components/ui/Tooltip";
import { PassageWithAnswerHighlights } from "@/components/reading/PassageWithAnswerHighlights";
import { ReadingBlockRenderer } from "@/components/reading/ReadingBlockRenderer";
import { ReadingExplanationProvider } from "@/components/reading/ReadingExplanationContext";
import { getReadingEngnovateMeta } from "@/lib/reading-engnovate-explanation-ids";
import { scrollPassageToEvidenceQuote } from "@/lib/ielts-explanation/scroll-to-evidence";
import { buildEvidenceByQuestionFromResults } from "@/lib/reading-evidence-match";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import type { ReadingQuestionResult } from "@/lib/ielts-explanation/map-submit-results";
import { indexReadingQuestionResultsFull } from "@/lib/ielts-explanation/map-submit-results";
import {
    mapSubmitSourceToStoredSource,
    restoreReadingReviewFromStored,
    storedReviewFromSubmitResults,
    type StoredReadingExplanationEntry,
} from "@/lib/reading-progress-review";
import {
    buildReviewFromBundledEvidenceAsync,
    bundledToStoredExplanationsAsync,
    getBundledReadingEvidenceRowsAsync,
    hasBundledReadingEvidence,
} from "@/lib/reading-bundled-evidence";
import { IeltsQuestionTutorProvider } from "@/components/ielts/IeltsQuestionTutorProvider";
import { buildReadingQuestionTutorContext } from "@/lib/ielts-question-tutor-build";
import {
    blockOverlapsQuestionRange,
    parseReadingSectionPracticeParams,
    readingSectionPracticeDraftScope,
} from "@/lib/reading-practice-by-type";
import {
    buildReadingQuestionTypeMap,
    readingBlockTypeI18nKey,
} from "@/lib/reading-block-label";
import {
    IELTS_EXAM_SPLIT_DEFAULT_PCT,
    IELTS_EXAM_SPLIT_MAX_PCT,
    IELTS_EXAM_SPLIT_MIN_PCT,
    IeltsExamSplitLayout,
} from "@/components/ielts/IeltsExamSplitLayout";
import { useIeltsExamSplitResize, beginIeltsExamSplitDrag } from "@/components/ielts/useIeltsExamSplitResize";
import { IeltsExamPageShell } from "@/components/ielts/IeltsExamPageShell";
import { IeltsExamSectionFrame } from "@/components/ielts/IeltsExamSectionFrame";
import {
    ThanhLoanSolutionPanel,
    splitThanhLoanHtml,
} from "@/components/reading/ThanhLoanSolutionPanel";
import {
    getThanhLoanReadingPartHtml,
    hasThanhLoanReadingContent,
} from "@/lib/thanh-loan-reading-content";
import { ReadingPassageChatPanel } from "@/components/ielts/ReadingPassageChatPanel";
import { ReadingParaphraseNotesPanel } from "@/components/ielts/ReadingParaphraseNotesPanel";
import { useParaphraseHighlight } from "@/hooks/use-paraphrase-highlight";
const TOTAL_PARTS = 3;
const READING_PART_KEYS: Record<number, TranslationKey> = {
    1: "readingPart1",
    2: "readingPart2",
    3: "readingPart3",
};
const AUTOSAVE_MS = 1400;

function readingPartForQuestion(qNum: number): 1 | 2 | 3 {
    if (qNum <= READING_PART_COUNTS[0]) return 1;
    if (qNum <= READING_PART_COUNTS[0] + READING_PART_COUNTS[1]) return 2;
    return 3;
}

export default function ReadingTestPage() {
    const { t } = useI18n();
    const { user, ownUsername, authorUsername, isViewingOther } = useIeltsExamAuthor();
    const canEditAnswers = !isViewingOther;
    const params = useParams<{
        setId: string;
        testId: string;
    }>();
    const setId = params.setId ?? "";
    const testId = params.testId ?? "";
    const searchParams = useSearchParams();
    const sectionPractice = useMemo(
        () => parseReadingSectionPracticeParams(searchParams),
        [searchParams],
    );
    const sectionDraftScope = useMemo(
        () =>
            sectionPractice
                ? readingSectionPracticeDraftScope(sectionPractice)
                : undefined,
        [sectionPractice],
    );
    const [data, setData] = useState<ReadingTestResolved | null | "not-found">(null);
    const [content, setContent] = useState<ReadingContentMap | null>(null);
    const [testLoading, setTestLoading] = useState(true);
    useEffect(() => {
        if (!setId || !testId) return;
        setTestLoading(true);
        fetch(`/api/reading/test?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`)
            .then(async (res) => {
                if (res.status === 404) { setData("not-found"); return; }
                if (!res.ok) return;
                const json = await res.json();
                setData(json.data ?? "not-found");
                setContent(json.content ?? null);
            })
            .catch(() => setData("not-found"))
            .finally(() => setTestLoading(false));
    }, [setId, testId]);
    const resolvedData = data === "not-found" ? null : (data as ReadingTestResolved | null);
    const chooseTwoPairs = useMemo(
        () => collectReadingChooseTwoPairs(content),
        [content],
    );
    const [currentPart, setCurrentPart] = useState<1 | 2 | 3>(1);
    const [answers, setAnswers] = useState<Record<number, string>>({});
    const [submitted, setSubmitted] = useState(false);
    const [showResultModal, setShowResultModal] = useState(false);
    const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
    const { highlights, setHighlights } = useIeltsSharedReviewSync(
        "reading",
        setId,
        testId,
        submitted,
    );
    const [showFlashcardModal, setShowFlashcardModal] = useState(false);
    const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
    const [flashcardInitialExample, setFlashcardInitialExample] = useState("");
    const [inlineReview, setInlineReview] = useState<{ id: string; comment: string; x: number; y: number } | null>(null);
    const [aiReview, setAiReview] = useState<{
        x: number;
        y: number;
        selectedText: string;
        context?: string;
    } | null>(null);
    const [showQuestionBoard, setShowQuestionBoard] = useState(false);
    const dailyTaskMarkedRef = useRef(false);
    const previousAnswersRef = useRef<Record<number, string>>({});
    const progressReadyRef = useRef(false);
    const skipAutosaveRef = useRef(true);
    const { isFullscreen, toggleFullscreen } = useFullscreen();
    const passageScrollRef = useRef<HTMLDivElement>(null);
    const questionsRef = useRef<HTMLDivElement>(null);
    const examContentRef = useRef<HTMLDivElement>(null);
    const splitContainerRef = useRef<HTMLDivElement>(null);
    const pdfSourceRef = useRef<HTMLDivElement>(null);
    const isDraggingSplitRef = useRef(false);
    const [pdfExporting, setPdfExporting] = useState(false);
    const [shareCopied, setShareCopied] = useState(false);
    const [thanhLoanAvailable, setThanhLoanAvailable] = useState(false);
    const [passagePanel, setPassagePanel] = useState<
        "passage" | "translate" | "analysis" | "chat" | "para"
    >("passage");
    const [thanhLoanPart, setThanhLoanPart] = useState<{
        html: string;
        sourceUrl: string;
        title: string;
    } | null>(null);
    const [thanhLoanLoading, setThanhLoanLoading] = useState(false);
    const [passagePct, setPassagePct] = useState(IELTS_EXAM_SPLIT_DEFAULT_PCT);
    const [explanationsByQuestion, setExplanationsByQuestion] = useState<
        Record<number, ParsedExplanation>
    >({});
    const [submitResultsByQuestion, setSubmitResultsByQuestion] = useState<
        Record<number, ReadingQuestionResult>
    >({});
    const [autoOpenExplanationFor, setAutoOpenExplanationFor] = useState<number | null>(null);
    const [submittingExplanations, setSubmittingExplanations] = useState(false);
    const engnovateMeta = useMemo(
        () => getReadingEngnovateMeta(setId, testId),
        [setId, testId],
    );
    const hasReviewEvidence = useMemo(
        () =>
            hasBundledReadingEvidence(setId, testId) ||
            Boolean(engnovateMeta) ||
            Object.keys(explanationsByQuestion).length > 0,
        [setId, testId, engnovateMeta, explanationsByQuestion],
    );

    useEffect(() => {
        let cancelled = false;
        void hasThanhLoanReadingContent(setId, testId).then((ok) => {
            if (!cancelled) setThanhLoanAvailable(ok);
        });
        return () => {
            cancelled = true;
        };
    }, [setId, testId]);

    useEffect(() => {
        if (!thanhLoanAvailable || !submitted) {
            setThanhLoanPart(null);
            setPassagePanel("passage");
            return;
        }
        let cancelled = false;
        setThanhLoanLoading(true);
        void getThanhLoanReadingPartHtml(setId, testId, currentPart).then(
            (row) => {
                if (cancelled) return;
                setThanhLoanPart(row);
                setThanhLoanLoading(false);
                if (row) setPassagePanel("analysis");
                else setPassagePanel("passage");
            },
        );
        return () => {
            cancelled = true;
        };
    }, [thanhLoanAvailable, submitted, setId, testId, currentPart]);
    const [bundledEvidenceRows, setBundledEvidenceRows] = useState<
        Record<number, { correctAnswer: string; evidenceText: string }> | null
    >(null);

    useEffect(() => {
        let cancelled = false;
        const load = () => {
            void getBundledReadingEvidenceRowsAsync(setId, testId).then((rows) => {
                if (!cancelled) setBundledEvidenceRows(rows);
            });
        };
        if (typeof window.requestIdleCallback === "function") {
            const id = window.requestIdleCallback(load, { timeout: 12_000 });
            return () => {
                cancelled = true;
                window.cancelIdleCallback(id);
            };
        }
        const t = window.setTimeout(load, 500);
        return () => {
            cancelled = true;
            window.clearTimeout(t);
        };
    }, [setId, testId]);

    const applyBundledReview = useCallback(
        async (answerMap: Record<number, string>) => {
            const restored = await buildReviewFromBundledEvidenceAsync(setId, testId, answerMap);
            if (!restored) return null;
            setExplanationsByQuestion(restored.explanationsByQuestion);
            setSubmitResultsByQuestion(restored.submitResultsByQuestion);
            return bundledToStoredExplanationsAsync(setId, testId);
        },
        [setId, testId],
    );
    const correctAnswers = resolvedData?.correctAnswers;
    const buildTutorContext = useCallback(
        (qNum: number) => {
            if (!setId || !testId) return null;
            const bundled = bundledEvidenceRows?.[qNum];
            const online = explanationsByQuestion[qNum];
            const expected = correctAnswers?.[qNum];
            const correctLabel =
                expected == null
                    ? undefined
                    : Array.isArray(expected)
                      ? expected.join(" / ")
                      : String(expected);
            return buildReadingQuestionTutorContext({
                setId,
                testId,
                questionNumber: qNum,
                userAnswer:
                    typeof answers[qNum] === "string"
                        ? answers[qNum]
                        : answers[qNum] != null
                          ? String(answers[qNum])
                          : undefined,
                correctAnswer: correctLabel,
                bundledEvidence:
                    online?.evidenceText?.trim() || bundled?.evidenceText?.trim(),
                content,
                testLabel: resolvedData ? `${resolvedData.set.title} — ${resolvedData.label}` : undefined,
            });
        },
        [setId, testId, answers, correctAnswers, explanationsByQuestion, bundledEvidenceRows, content, data],
    );
    const hasContent = isReadingContentReady(content);
    const addHighlight = useCallback((segmentId: string, start: number, end: number, type?: 'comment', comment?: string): string | null => {
        if (start >= end)
            return null;
        const id = crypto.randomUUID();
        setHighlights((prev) => [
            ...prev,
            { id, segmentId, start, end, ...(type ? { type } : {}), ...(comment !== undefined ? { comment } : {}) },
        ]);
        return id;
    }, []);
    const removeHighlight = useCallback((id: string) => {
        setHighlights((prev) => prev.filter((h) => h.id !== id));
    }, []);
    const updateHighlightComment = useCallback((id: string, comment: string) => {
        setHighlights((prev) => prev.map((h) => h.id === id ? { ...h, comment } : h));
    }, []);
    const getSelectionSegmentInfo = useCallback(() => {
        return getSelectionHighlightInfo(window.getSelection(), highlights);
    }, [highlights]);

    const {
        toolbar,
        clearToolbar,
        pendingAction,
        consumePendingAction,
        preserveSelection,
    } = useIeltsExamSelection({
        scopeRefs: [passageScrollRef, questionsRef],
        getSegmentInfo: getSelectionSegmentInfo,
        isDraggingRef: isDraggingSplitRef,
        actions: {
            highlight: ({ segmentId, start, end }) =>
                addHighlight(segmentId, start, end),
            unhighlight: removeHighlight,
            flashcard: (word, sentenceContext) => {
                setFlashcardInitialWord(word);
                setFlashcardInitialExample(sentenceContext?.trim() ?? "");
                setShowFlashcardModal(true);
            },
            explain: (text, sentenceContext) => {
                const sel = window.getSelection();
                const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
                const anchor = range ? getSelectionAnchor(range) : null;
                setAiReview({
                    x: anchor?.x ?? window.innerWidth / 2,
                    y: anchor?.top ?? 120,
                    selectedText: text,
                    context: sentenceContext ?? undefined,
                });
            },
        },
    });

    const handleHighlightClick = useCallback(() => {
        if (!toolbar)
            return;
        addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
        window.getSelection()?.removeAllRanges();
        clearToolbar();
    }, [toolbar, addHighlight]);
    const handleUnhighlightClick = useCallback(() => {
        if (!toolbar?.highlightId)
            return;
        removeHighlight(toolbar.highlightId);
        window.getSelection()?.removeAllRanges();
        clearToolbar();
    }, [toolbar, removeHighlight]);
    const handleFlashcardClick = useCallback((word: string) => {
        setFlashcardInitialWord(word);
        setFlashcardInitialExample(toolbar?.sentenceContext?.trim() ?? "");
        setShowFlashcardModal(true);
        window.getSelection()?.removeAllRanges();
        clearToolbar();
    }, [toolbar?.sentenceContext]);
    const handleAiReview = useCallback((text: string) => {
        if (!toolbar)
            return;
        setAiReview({
            x: toolbar.anchor.x,
            y: toolbar.anchor.top,
            selectedText: text,
            context: toolbar.sentenceContext ?? undefined,
        });
        window.getSelection()?.removeAllRanges();
        clearToolbar();
    }, [toolbar]);
    const highlightsValue = useMemo(() => ({
        highlights, addHighlight, removeHighlight, updateHighlightComment,
        onCommentClick: (id: string, comment: string, x: number, y: number) => setInlineReview({ id, comment, x, y })
    }), [highlights, addHighlight, removeHighlight, updateHighlightComment]);
    const updateAnswer = useCallback((qNum: number, value: string) => {
        if (!canEditAnswers) return;
        setAnswers((prev) => ({ ...prev, [qNum]: value }));
    }, [canEditAnswers]);
    const isCorrect = useCallback((qNum: number): boolean | null => {
        if (!submitted || !correctAnswers || correctAnswers[qNum] === undefined)
            return null;
        if (chooseTwoPairs.length > 0) {
            return isListeningQuestionCorrect(
                qNum,
                answers,
                correctAnswers,
                chooseTwoPairs,
            );
        }
        const user = getNormalizedAnswer(answers[qNum] ?? "");
        const expected = correctAnswers[qNum];
        if (Array.isArray(expected)) {
            return expected.some((e) => getNormalizedAnswer(e) === user);
        }
        return getNormalizedAnswer(expected) === user;
    }, [submitted, correctAnswers, answers, chooseTwoPairs]);
    const getChooseTwoSelection = useCallback(
        (primaryQ: number, secondaryQ?: number) => {
            if (secondaryQ !== undefined) {
                return [answers[primaryQ] ?? "", answers[secondaryQ] ?? ""]
                    .filter(Boolean)
                    .map((s) => s.trim().toUpperCase());
            }
            return (answers[primaryQ] ?? "")
                .split(",")
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
                .slice(0, 2);
        },
        [answers],
    );
    const toggleChooseTwo = useCallback(
        (primaryQ: number, secondaryQ: number, letter: string) => {
            if (!canEditAnswers) return;
            const selected = getChooseTwoSelection(primaryQ, secondaryQ);
            const L = letter.toUpperCase();
            const next = selected.includes(L)
                ? selected.filter((x) => x !== L)
                : selected.length >= 2
                  ? [...selected.slice(1), L]
                  : [...selected, L];
            const sorted = [...next].sort();
            setAnswers((prev) => ({
                ...prev,
                [primaryQ]: sorted[0] ?? "",
                [secondaryQ]: sorted[1] ?? "",
            }));
        },
        [canEditAnswers, getChooseTwoSelection],
    );
    const correctCount = correctAnswers
        ? (sectionPractice
              ? Array.from(
                    { length: sectionPractice.to - sectionPractice.from + 1 },
                    (_, i) => sectionPractice.from + i,
                ).filter((q) => isCorrect(q) === true).length
              : Object.keys(correctAnswers).filter(
                    (q) => isCorrect(Number(q)) === true,
                ).length)
        : 0;
    const totalCount = sectionPractice
        ? sectionPractice.to - sectionPractice.from + 1
        : correctAnswers
          ? Object.keys(correctAnswers).length
          : 40;
    const resultText = correctAnswers
        ? t("resultCorrect").replace("{count}", String(correctCount)).replace("{total}", String(totalCount))
        : t("submittedNoKey");
    const handleSubmit = useCallback(() => {
        clearToolbar();
        setSubmitted(true);
        setShowResultModal(true);
        setAutoOpenExplanationFor(null);
        const previous = previousAnswersRef.current;
        void markReadingPartDailyTaskIfComplete(previous, answers);
        previousAnswersRef.current = answers;
        if (!setId || !testId || !canEditAnswers) return;

        const sectionKey = sectionPractice
            ? readingPracticeSectionKey({
                  setId,
                  testId,
                  part: sectionPractice.part,
                  questionStart: sectionPractice.from,
                  questionEnd: sectionPractice.to,
              })
            : null;

        if (sectionKey) {
            markLocalPracticeSectionComplete("reading", sectionKey);
        }

        if (sectionPractice) {
            writeIeltsExamLocalDraft(
                "reading",
                setId,
                testId,
                {
                    answers,
                    currentPart: sectionPractice.part,
                    submittedAt: new Date().toISOString(),
                },
                sectionDraftScope,
            );
            if (correctAnswers) {
                const { correctCount, totalCount, band } = computeBandFromAnswers(
                    answers,
                    correctAnswers,
                    chooseTwoPairs,
                );
                void saveReadingExamProgress({
                    user,
                    username: ownUsername,
                    setId,
                    testId,
                    answers,
                    currentPart: sectionPractice.part,
                    submitted: true,
                    sectionKey,
                    correctCount,
                    totalCount,
                    band,
                });
            } else {
                void saveReadingExamProgress({
                    user,
                    username: ownUsername,
                    setId,
                    testId,
                    answers,
                    currentPart: sectionPractice.part,
                    submitted: true,
                    sectionKey,
                });
            }
        } else {
            clearIeltsExamLocalDraft("reading", setId, testId);
        }

        setSubmittingExplanations(true);
        void (async () => {
            let storedExplanations: Record<number, StoredReadingExplanationEntry> | undefined;

            try {
                const res = await fetch("/api/ielts/reading/submit", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        setId,
                        testId,
                        answers,
                    }),
                });
                const payload = (await res.json()) as
                    | {
                          success: true;
                          explanationsByQuestion: Record<number, ParsedExplanation>;
                          results: ReadingQuestionResult[];
                          source?: "bundled" | "database" | "engnovate";
                      }
                    | { success: false; error?: string };
                if (payload.success && payload.results?.length) {
                    setExplanationsByQuestion(payload.explanationsByQuestion ?? {});
                    setSubmitResultsByQuestion(
                        indexReadingQuestionResultsFull(payload.results),
                    );
                    storedExplanations = storedReviewFromSubmitResults(
                        payload.results,
                        mapSubmitSourceToStoredSource(payload.source),
                    );
                }
            } catch (err) {
                console.error("[reading] bulk submit failed", err);
            } finally {
                setSubmittingExplanations(false);
            }

            if (!storedExplanations) {
                storedExplanations = (await applyBundledReview(answers)) ?? undefined;
            }

            if (sectionPractice) {
                return;
            }

            const progressBase = {
                user,
                username: ownUsername,
                setId,
                testId,
                answers,
                currentPart,
                submitted: true as const,
                ...(correctAnswers ? { correctAnswers } : {}),
                ...(storedExplanations
                    ? { explanationsByQuestion: storedExplanations }
                    : {}),
            };

            if (correctAnswers) {
                const { correctCount, totalCount, band } = computeBandFromAnswers(
                    answers,
                    correctAnswers,
                    chooseTwoPairs,
                );
                void saveReadingExamProgress({
                    ...progressBase,
                    correctCount,
                    totalCount,
                    band,
                });
            } else {
                void saveReadingExamProgress(progressBase);
            }
        })();
    }, [answers, chooseTwoPairs, correctAnswers, currentPart, setId, testId, user, ownUsername, canEditAnswers, applyBundledReview, sectionPractice, sectionDraftScope]);
    useEffect(() => {
        if (sectionPractice) {
            setCurrentPart(sectionPractice.part);
        }
    }, [sectionPractice?.part, sectionPractice?.from, sectionPractice?.to]);
    useEffect(() => {
        if (!submitted || !setId || !testId) return;
        if (Object.keys(explanationsByQuestion).length > 0) return;
        void applyBundledReview(answers);
    }, [submitted, setId, testId, answers, explanationsByQuestion, applyBundledReview]);
    useEffect(() => {
        if (!setId || !testId) return;
        progressReadyRef.current = false;
        skipAutosaveRef.current = true;
        setSubmitted(false);
        setExplanationsByQuestion({});
        setSubmitResultsByQuestion({});
        setAutoOpenExplanationFor(null);

        if (sectionPractice) {
            const localDraft = readIeltsExamLocalDraft(
                "reading",
                setId,
                testId,
                sectionDraftScope,
            );
            if (localDraft?.submittedAt) {
                setAnswers(localDraft.answers);
                setCurrentPart(sectionPractice.part);
                if (hasBundledReadingEvidence(setId, testId)) {
                    void applyBundledReview(localDraft.answers);
                }
                setSubmitted(true);
            } else if (localDraft && !localDraft.submittedAt) {
                setAnswers(localDraft.answers);
                setCurrentPart(sectionPractice.part);
            } else {
                setAnswers({});
                setCurrentPart(sectionPractice.part);
            }
            progressReadyRef.current = true;
            skipAutosaveRef.current = false;
            return;
        }

        const localDraft = readIeltsExamLocalDraft("reading", setId, testId);
        if (localDraft && !localDraft.submittedAt) {
            setAnswers(localDraft.answers);
            const part = localDraft.currentPart;
            setCurrentPart(part >= 1 && part <= 3 ? (part as 1 | 2 | 3) : 1);
        } else {
            setAnswers({});
            setCurrentPart(1);
        }
        let cancelled = false;
        void (async () => {
            try {
                const localDraft = readIeltsExamLocalDraft("reading", setId, testId);
                let remote:
                    | {
                          answers: Record<number, string>;
                          currentPart: number;
                          updatedAt?: string | null;
                          submittedAt?: string | null;
                          explanationsByQuestion?: Record<
                              number,
                              StoredReadingExplanationEntry
                          >;
                      }
                    | null = null;

                if (user && !isViewingOther) {
                    const res = await authFetch(
                        `/api/reading/progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
                    );
                    if (res.ok && !cancelled) {
                        const row = await res.json();
                        if (row) {
                            const part = Number(row.currentPart);
                            remote = {
                                answers: parseStoredAnswers(row.answers),
                                currentPart: part >= 1 && part <= 3 ? part : 1,
                                updatedAt:
                                    typeof row.updatedAt === "string" ? row.updatedAt : null,
                                submittedAt:
                                    typeof row.submittedAt === "string" ? row.submittedAt : null,
                                explanationsByQuestion:
                                    row.explanationsByQuestion &&
                                    typeof row.explanationsByQuestion === "object"
                                        ? (row.explanationsByQuestion as Record<
                                              number,
                                              StoredReadingExplanationEntry
                                          >)
                                        : undefined,
                            };
                        }
                    }
                } else {
                    const row = await getPublicReading(
                        isViewingOther ? authorUsername : ownUsername,
                        setId,
                        testId,
                    );
                    if (row && !cancelled) {
                        remote = {
                            answers: row.answers,
                            currentPart: row.currentPart,
                            updatedAt: null,
                            submittedAt: row.submittedAt,
                            explanationsByQuestion: row.explanationsByQuestion,
                        };
                    }
                }

                if (cancelled) return;

                if (remote?.submittedAt) {
                    clearIeltsExamLocalDraft("reading", setId, testId);
                    setAnswers(remote.answers);
                    setCurrentPart(remote.currentPart as 1 | 2 | 3);
                    if (
                        remote.explanationsByQuestion &&
                        Object.keys(remote.explanationsByQuestion).length > 0
                    ) {
                        const restored = restoreReadingReviewFromStored(
                            remote.answers,
                            remote.explanationsByQuestion,
                        );
                        setExplanationsByQuestion(restored.explanationsByQuestion);
                        setSubmitResultsByQuestion(restored.submitResultsByQuestion);
                    } else {
                        setExplanationsByQuestion({});
                        setSubmitResultsByQuestion({});
                    }
                    setSubmitted(true);
                    return;
                }

                const best = pickBestInProgressDraft(localDraft, remote);
                if (best) {
                    setAnswers(best.answers);
                    setCurrentPart(best.currentPart as 1 | 2 | 3);
                }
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
    }, [
        setId,
        testId,
        user,
        authorUsername,
        ownUsername,
        isViewingOther,
        sectionPractice,
        sectionDraftScope,
        applyBundledReview,
    ]);
    useEffect(() => {
        if (!progressReadyRef.current || !setId || !testId || submitted || !canEditAnswers) {
            return;
        }
        writeIeltsExamLocalDraft(
            "reading",
            setId,
            testId,
            {
                answers,
                currentPart,
                submittedAt: null,
            },
            sectionDraftScope,
        );
    }, [
        answers,
        currentPart,
        submitted,
        setId,
        testId,
        canEditAnswers,
        sectionDraftScope,
    ]);
    useEffect(() => {
        if (!progressReadyRef.current || skipAutosaveRef.current) return;
        if (!setId || !testId || submitted || !canEditAnswers || sectionPractice) return;
        const timer = window.setTimeout(() => {
            const prev = previousAnswersRef.current;
            void markReadingPartDailyTaskIfComplete(prev, answers);
            previousAnswersRef.current = answers;
            void saveReadingExamProgress({
                user,
                username: ownUsername,
                setId,
                testId,
                answers,
                currentPart,
                submitted: false,
            });
        }, AUTOSAVE_MS);
        return () => window.clearTimeout(timer);
    }, [answers, currentPart, submitted, setId, testId, user, ownUsername, canEditAnswers, sectionPractice]);
    useIeltsExamSplitResize(
        splitContainerRef,
        isDraggingSplitRef,
        setPassagePct,
        IELTS_EXAM_SPLIT_MIN_PCT,
        IELTS_EXAM_SPLIT_MAX_PCT,
    );
    const handleDownloadPdf = useCallback(async () => {
        if (!pdfSourceRef.current || pdfExporting) return;
        setPdfExporting(true);
        try {
            await exportIeltsExamToPdf(
                pdfSourceRef.current,
                `IELTS-Reading-${setId}-${testId}`,
                { layoutMinWidthPx: 1100 },
            );
        } catch (err) {
            console.error("[reading] PDF export failed", err);
            window.alert(t("pdfExportFailed"));
        } finally {
            setPdfExporting(false);
        }
    }, [pdfExporting, setId, testId, t]);
    const shareUrl =
        typeof window !== "undefined" && setId && testId
            ? `${window.location.origin}/reading/${setId}/${testId}?author=${encodeURIComponent(ownUsername)}`
            : "";
    const copyShareLink = useCallback(() => {
        if (!shareUrl) return;
        void navigator.clipboard.writeText(shareUrl).then(() => {
            setShareCopied(true);
            window.setTimeout(() => setShareCopied(false), 2000);
        });
    }, [shareUrl]);
    const handleJumpToEvidence = useCallback(
        (quotes: string[], questionNumber?: number) => {
            scrollPassageToEvidenceQuote(
                passageScrollRef.current,
                quotes,
                questionNumber,
            );
        },
        [],
    );
    const handleReviewQuestionFocus = useCallback(
        (qNum: number) => {
            const part = readingPartForQuestion(qNum);
            const partChanged = part !== currentPart;
            setCurrentPart(part);
            setAutoOpenExplanationFor(qNum);
            window.setTimeout(() => {
                document
                    .getElementById(`reading-answer-${qNum}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                const explanation =
                    explanationsByQuestion[qNum] ??
                    submitResultsByQuestion[qNum]?.explanation;
                const quote =
                    explanation?.evidenceText?.trim() ??
                    explanation?.passageExplanation?.trim();
                handleJumpToEvidence(quote ? [quote] : [], qNum);
            }, partChanged ? 320 : 160);
        },
        [
            currentPart,
            explanationsByQuestion,
            submitResultsByQuestion,
            handleJumpToEvidence,
        ],
    );
    const evidenceByQuestion = useMemo(
        () => buildEvidenceByQuestionFromResults(submitResultsByQuestion),
        [submitResultsByQuestion],
    );
    const questionCorrectnessFromSubmit = useMemo(() => {
        const out: Record<number, boolean> = {};
        for (const [key, row] of Object.entries(submitResultsByQuestion)) {
            out[Number(key)] = row.isCorrect;
        }
        return out;
    }, [submitResultsByQuestion]);
    const getExplanationParams = useCallback(
        (qNum: number) => {
            if (!engnovateMeta) return null;
            const field = engnovateMeta.questions.find((q) => q.questionNumber === qNum);
            if (!field) return null;
            const part =
                qNum <= READING_PART_COUNTS[0]
                    ? 1
                    : qNum <= READING_PART_COUNTS[0] + READING_PART_COUNTS[1]
                      ? 2
                      : 3;
            return {
                testId: engnovateMeta.postId,
                sectionId: field.sectionId,
                partNumber: part as 1 | 2 | 3,
                questionNumberInSection: field.questionNumberInSection,
                questionNumber: qNum,
            };
        },
        [engnovateMeta],
    );
    const handleResultQuestionClick = useCallback((qNum: number) => {
        setShowResultModal(false);
        handleReviewQuestionFocus(qNum);
    }, [handleReviewQuestionFocus]);
    const answerLocators = useMemo(() => {
        if (!content || !("passages" in content)) return {};
        return buildReadingAnswerLocators(content as ReadingContentMap, currentPart);
    }, [content, currentPart]);
    const questionTypeByNum = useMemo((): Map<number, string> => {
        if (!content || !isReadingContentReady(content)) return new Map();
        const typed = content as ReadingContentMap;
        const partBlocks = typed.parts[currentPart].blocks;
        const visible = sectionPractice
            ? partBlocks.filter((block) =>
                  blockOverlapsQuestionRange(
                      block,
                      sectionPractice.from,
                      sectionPractice.to,
                  ),
              )
            : partBlocks;
        return buildReadingQuestionTypeMap(visible, (block) => {
            const key = readingBlockTypeI18nKey(block);
            return key ? t(key as TranslationKey) : null;
        });
    }, [content, currentPart, sectionPractice, t]);
    const thanhLoanSplit = useMemo(() => {
        if (!thanhLoanPart?.html) return null;
        const { translateHtml, analysisHtml } = splitThanhLoanHtml(
            thanhLoanPart.html,
        );
        return {
            hasTranslate: Boolean(translateHtml.trim()),
            hasAnalysis: Boolean(analysisHtml.trim()),
        };
    }, [thanhLoanPart?.html]);
    if (testLoading || (!resolvedData && data === null)) {
        return (<div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-400" /></div>);
    }
    if (data === "not-found" || !resolvedData)
        notFound();
    if (!hasContent || !content) {
        return (<div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          <BookText className="h-5 w-5"/>
          <span>
            {resolvedData.set.examLabel} – {resolvedData.label}
          </span>
        </div>
        <p className="text-zinc-600 dark:text-zinc-400">
          {t("readingNoContent")}
        </p>
        <Link href="/ielts/reading" className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
          <ArrowLeft className="h-4 w-4"/>
          {t("backToTests")}
        </Link>
      </div>);
    }
    const typedContent = content as ReadingContentMap;
    const passage = typedContent.passages.find((p) => p.part === currentPart);
    const partBlocks = typedContent.parts[currentPart].blocks;
    const visibleBlocks = sectionPractice
        ? partBlocks.filter((block) =>
              blockOverlapsQuestionRange(
                  block,
                  sectionPractice.from,
                  sectionPractice.to,
              ),
          )
        : partBlocks;
    const partStart = READING_PART_STARTS[currentPart - 1];
    const partEnd = partStart + READING_PART_COUNTS[currentPart - 1] - 1;
    const sectionQuestionsLabel = sectionPractice
        ? t("readingSectionQuestions")
              .replace("{section}", String(sectionPractice.part))
              .replace("{start}", String(sectionPractice.from))
              .replace("{end}", String(sectionPractice.to))
        : t("readingSectionQuestions")
              .replace("{section}", String(currentPart))
              .replace("{start}", String(partStart))
              .replace("{end}", String(partEnd));
    const activeQuestionNumbers = sectionPractice
        ? Array.from(
              { length: sectionPractice.to - sectionPractice.from + 1 },
              (_, i) => sectionPractice.from + i,
          )
        : Array.from(
              { length: READING_PART_COUNTS[currentPart - 1] },
              (_, i) => partStart + i,
          );
    const showThanhLoanTabs = submitted && thanhLoanAvailable;
    const passageHeader = (
        <div className="shrink-0 border-b border-zinc-200 bg-zinc-50/80 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950/80">
            {submitted ? (
                <div className="mb-1.5 flex flex-wrap gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-600 dark:bg-zinc-900">
                    <button
                        type="button"
                        onClick={() => setPassagePanel("passage")}
                        className={`rounded-md px-2 py-0.5 font-medium transition ${
                            passagePanel === "passage"
                                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                        }`}
                    >
                        {t("thanhLoanSolutionTabPassage")}
                    </button>
                    {showThanhLoanTabs && thanhLoanSplit?.hasTranslate !== false ? (
                        <button
                            type="button"
                            onClick={() => setPassagePanel("translate")}
                            className={`rounded-md px-2 py-0.5 font-medium transition ${
                                passagePanel === "translate"
                                    ? "bg-sky-700 text-white dark:bg-sky-500"
                                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                            }`}
                        >
                            {t("thanhLoanSolutionSubtabTranslate")}
                        </button>
                    ) : null}
                    {showThanhLoanTabs && thanhLoanSplit?.hasAnalysis !== false ? (
                        <button
                            type="button"
                            onClick={() => setPassagePanel("analysis")}
                            className={`rounded-md px-2 py-0.5 font-medium transition ${
                                passagePanel === "analysis"
                                    ? "bg-sky-700 text-white dark:bg-sky-500"
                                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                            }`}
                        >
                            {t("thanhLoanSolutionSubtabAnalysis")}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => setPassagePanel("chat")}
                        className={`rounded-md px-2 py-0.5 font-medium transition ${
                            passagePanel === "chat"
                                ? "bg-violet-600 text-white dark:bg-violet-500"
                                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                        }`}
                    >
                        Chat
                    </button>
                    <button
                        type="button"
                        onClick={() => setPassagePanel("para")}
                        className={`rounded-md px-2 py-0.5 font-medium transition ${
                            passagePanel === "para"
                                ? "bg-amber-600 text-white dark:bg-amber-500"
                                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                        }`}
                    >
                        Para
                    </button>
                </div>
            ) : null}
            <h3 className="min-w-0 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {passage?.title}
            </h3>
            {submitted && correctAnswers ? (
                <div className="mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
                    {activeQuestionNumbers.map((qNum) => {
                        const correct = isCorrect(qNum);
                        const base =
                            "flex h-6 min-w-6 shrink-0 items-center justify-center rounded border px-1 text-[10px] font-semibold transition hover:opacity-90";
                        const color =
                            correct === true
                                ? qBadgeBorderCorrectClass
                                : correct === false
                                  ? qBadgeBorderWrongClass
                                  : qBadgeBorderNeutralClass;
                        return (
                            <Tooltip
                                key={qNum}
                                content={t("scrollToQuestionTooltip").replace(
                                    "{n}",
                                    String(qNum),
                                )}
                            >
                                <button
                                    type="button"
                                    onClick={() => handleReviewQuestionFocus(qNum)}
                                    className={`${base} ${color}`}
                                >
                                    {qNum}
                                </button>
                            </Tooltip>
                        );
                    })}
                </div>
            ) : null}
        </div>
    );
    const passageParagraphs = splitReadingPassageParagraphs(
        passage?.content ?? "",
    );
    const passageBody = (
        <div className="ielts-reading-passage-body flex min-h-0 flex-1 flex-col text-base leading-relaxed text-zinc-700 select-text dark:text-zinc-300">
            {passagePanel === "para" ? null : passagePanel === "chat" && setId && testId ? (
                <ReadingPassageChatPanel
                    passageText={passage?.content ?? ""}
                    passageTitle={passage?.title}
                />
            ) : (passagePanel === "translate" || passagePanel === "analysis") &&
            thanhLoanPart ? (
                <ThanhLoanSolutionPanel
                    html={thanhLoanPart.html}
                    sourceUrl={thanhLoanPart.sourceUrl}
                    title={thanhLoanPart.title}
                    part={currentPart}
                    view={passagePanel as "translate" | "analysis"}
                    onJumpToQuestionNumber={(n) => handleReviewQuestionFocus(n)}
                />
            ) : thanhLoanLoading &&
              (passagePanel === "translate" || passagePanel === "analysis") ? (
                <div className="flex flex-1 items-center justify-center py-12 text-sm text-zinc-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t("loadingDots")}
                </div>
            ) : submitted ? (
                <div
                    data-segment-id={`passage-${currentPart}`}
                    className="highlight-segment whitespace-pre-line"
                >
                    <PassageWithAnswerHighlights
                        content={passage?.content ?? ""}
                        correctAnswers={correctAnswers}
                        partStart={partStart}
                        partCount={READING_PART_COUNTS[currentPart - 1]}
                        submitted={submitted}
                        answerLocators={answerLocators}
                        evidenceByQuestion={evidenceByQuestion}
                        questionCorrectness={questionCorrectnessFromSubmit}
                    />
                </div>
            ) : (
                <HighlightableSegment
                    id={`passage-${currentPart}`}
                    className="block whitespace-pre-line"
                >
                    {passageParagraphs.join("\n\n")}
                </HighlightableSegment>
            )}
            {setId && testId ? (
                <div
                    className={
                        passagePanel === "para"
                            ? "flex min-h-0 flex-1 flex-col"
                            : "hidden"
                    }
                >
                    {/* Stays mounted across tab switches so in-progress input isn't lost. */}
                    <ReadingParaphraseNotesPanel
                        setId={setId}
                        testId={testId}
                        currentPart={currentPart}
                        passageText={passage?.content ?? ""}
                        getQuestionsText={() => questionsRef.current?.innerText ?? ""}
                    />
                </div>
            ) : null}
        </div>
    );
    const questionsBody = (
        <div className="space-y-0">
            {visibleBlocks.map((block, i) => (
                <div key={i} className="ielts-reading-question-block scroll-mt-20">
                    <ReadingBlockRenderer
                        block={block}
                        blockIndex={i}
                        answers={answers}
                        updateAnswer={updateAnswer}
                        isCorrect={isCorrect}
                        submitted={submitted}
                        noParserRules={content?.noParserRules}
                        getCorrectAnswerText={
                            correctAnswers
                                ? (q) => {
                                      const expected = correctAnswers[q];
                                      if (expected === undefined) return undefined;
                                      if (chooseTwoPairs.length > 0) {
                                          return formatListeningResultCorrectAnswer(
                                              q,
                                              expected,
                                              correctAnswers,
                                              chooseTwoPairs,
                                          );
                                      }
                                      return expected;
                                  }
                                : undefined
                        }
                        getChooseTwoSelection={getChooseTwoSelection}
                        toggleChooseTwo={toggleChooseTwo}
                        showExplanation={submitted && hasReviewEvidence}
                        getExplanationParams={getExplanationParams}
                        onJumpToEvidence={handleJumpToEvidence}
                        reviewedStoragePrefix={`reading-explanation:${setId}:${testId}`}
                        autoOpenExplanationFor={autoOpenExplanationFor}
                    />
                </div>
            ))}
        </div>
    );
    const partTitle = (part: 1 | 2 | 3) =>
        t("partLabel").replace("{n}", String(part));
    const questionsLabel = (part: 1 | 2 | 3, start: number, end: number) =>
        t("readingSectionQuestions")
            .replace("{section}", String(part))
            .replace("{start}", String(start))
            .replace("{end}", String(end));

    return (<>
    <IeltsExamPageShell>
      <nav className="shrink-0 flex flex-col gap-2 rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-4 py-2 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
              <BookText className="h-4 w-4"/>
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
                {t("ieltsReadingTest")}
              </p>
              <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
                {resolvedData.set.examLabel} – {resolvedData.label}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ExamTimer totalMinutes={60}/>
            {shareUrl ? (
              <Tooltip content={t("ieltsTutorLinkHint")}>
                <button
                  type="button"
                  onClick={copyShareLink}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-sky-900 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100 dark:hover:bg-sky-900/60"
                  aria-label={t("ieltsTutorLink")}
                >
                  <Link2 className="h-4 w-4" />
                  <span className="hidden text-sm font-medium sm:inline">
                    {shareCopied ? t("ieltsShareLinkCopied") : t("ieltsTutorLink")}
                  </span>
                </button>
              </Tooltip>
            ) : null}
            <Tooltip content={t("readingDownloadPdfHint")}>
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={pdfExporting}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-zinc-700 hover:bg-zinc-100 disabled:cursor-wait disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                aria-label={t("readingDownloadPdf")}
              >
                {pdfExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span className="hidden text-sm font-medium sm:inline">
                  {pdfExporting ? t("pdfExporting") : t("readingDownloadPdf")}
                </span>
              </button>
            </Tooltip>
            <Tooltip content={t("ariaToggleFullscreen")}>
              <button type="button" onClick={toggleFullscreen} className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200" aria-label={t("ariaToggleFullscreen")}>
                {isFullscreen ? <Minimize2 className="h-4 w-4"/> : <Maximize2 className="h-4 w-4"/>}
              </button>
            </Tooltip>
            <Tooltip content={t("ariaBackToTestList")}>
              <Link href={sectionPractice ? "/ielts/reading?view=type" : "/ielts/reading"} className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-zinc-200 px-2.5 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600" aria-label={t("ariaBackToTestList")}>
                <ChevronLeft className="h-4 w-4"/>
                <span>{sectionPractice ? t("ieltsHubByQuestionType") : t("testList")}</span>
              </Link>
            </Tooltip>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <Tooltip content={t("questionBoard")}>
              <button type="button" onClick={() => setShowQuestionBoard(true)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800" aria-label={t("questionBoard")}>
                <LayoutGrid className="h-4 w-4"/>
              </button>
            </Tooltip>
            <Tooltip content={t("ariaPreviousPart")}>
              <button type="button" aria-label={t("ariaPreviousPart")} disabled={sectionPractice != null || currentPart === 1} onClick={() => setCurrentPart((p) => Math.max(1, p - 1) as 1 | 2 | 3)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800">
                <ChevronLeft className="h-4 w-4"/>
              </button>
            </Tooltip>
            <span className="rounded bg-zinc-900 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900">
              {t("partLabel").replace("{n}", String(sectionPractice?.part ?? currentPart))}
            </span>
            <span className="text-sm font-semibold">{sectionQuestionsLabel}</span>
            <Tooltip content={t("ariaNextPart")}>
              <button type="button" aria-label={t("ariaNextPart")} disabled={sectionPractice != null || currentPart === TOTAL_PARTS} onClick={() => setCurrentPart((p) => Math.min(TOTAL_PARTS, p + 1) as 1 | 2 | 3)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800">
                <ChevronRight className="h-4 w-4"/>
              </button>
            </Tooltip>
          </div>
          {!submitted ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {!sectionPractice
                ? [1, 2, 3].map((section) => {
                const start = READING_PART_STARTS[section - 1];
                const count = READING_PART_COUNTS[section - 1];
                const done = Array.from({ length: count }, (_, i) => start + i).filter((q) => (answers[q] ?? "").trim() !== "").length;
                const isCurrent = currentPart === section;
                return (
                  <Tooltip key={section} content={t("goToSectionTooltip").replace("{n}", String(section))}>
                    <button
                      type="button"
                      onClick={() => setCurrentPart(section as 1 | 2 | 3)}
                      className={`flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors hover:opacity-90 ${isCurrent
                        ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900"
                        : "border-zinc-200 bg-white text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"}`}
                      aria-current={isCurrent ? "true" : undefined}
                    >
                      <span className="font-medium">{t("sectionLabel").replace("{n}", String(section))}</span>
                      <span className="text-zinc-400">|</span>
                      <span>{t("doneCount").replace("{done}", String(done)).replace("{total}", String(count))}</span>
                    </button>
                  </Tooltip>
                );
              })
                : null}
              <Tooltip content={t("submit")}>
                <button type="button" onClick={() => setShowSubmitConfirm(true)} className="cursor-pointer rounded-lg bg-zinc-900 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
                  {t("submit")}
                </button>
              </Tooltip>
            </div>
          ) : null}
        </div>
        {!submitted ? (
          <div className="flex flex-wrap gap-1 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
            {activeQuestionNumbers.map((qNum) => {
              const answered = (answers[qNum] ?? "").trim() !== "";
              const typeLabel = questionTypeByNum.get(qNum);
              const tooltip = typeLabel
                ? t("readingQuestionNavType")
                      .replace("{n}", String(qNum))
                      .replace("{type}", typeLabel)
                : t("scrollToQuestionTooltip").replace("{n}", String(qNum));
              return (
                <Tooltip key={qNum} content={tooltip}>
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById(`reading-answer-${qNum}`)
                        ?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    className={`inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-1 text-xs font-medium transition hover:opacity-90 ${answered
                      ? questionNavAnsweredClass
                      : questionNavUnansweredClass}`}
                  >
                    {qNum}
                  </button>
                </Tooltip>
              );
            })}
          </div>
        ) : null}
      </nav>

      {isViewingOther ? (
        <div className="shrink-0 border-b border-sky-200 bg-sky-50 px-4 py-1.5 text-center text-xs font-medium text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100">
          {t("ieltsViewingAsAuthor").replace("{user}", authorUsername)}
        </div>
      ) : null}

      <IeltsExamSectionFrame
        footer={
        submitted ? (<div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <p className="text-base text-zinc-600 dark:text-zinc-400">
              {resultText}
            </p>
            {thanhLoanAvailable && thanhLoanPart ? null : null}
            <div className="flex flex-wrap gap-2">
              <Tooltip content={t("retake")}>
                <button type="button" onClick={() => {
                setAnswers({});
                setSubmitted(false);
                setShowResultModal(false);
                setCurrentPart(sectionPractice?.part ?? 1);
                setPassagePanel("passage");
                setExplanationsByQuestion({});
                setSubmitResultsByQuestion({});
                setAutoOpenExplanationFor(null);
                dailyTaskMarkedRef.current = false;
                skipAutosaveRef.current = true;
                clearIeltsExamLocalDraft("reading", setId, testId, sectionDraftScope);
                if (sectionPractice) {
                    skipAutosaveRef.current = false;
                    return;
                }
                clearIeltsExamLocalDraft("reading", setId, testId);
                if (setId && testId) {
                    void saveReadingExamProgress({
                        user,
                        username: ownUsername,
                        setId,
                        testId,
                        answers: {},
                        currentPart: 1,
                        submitted: false,
                    }).finally(() => {
                        skipAutosaveRef.current = false;
                    });
                } else {
                    skipAutosaveRef.current = false;
                }
            }} className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
                  ↺ {t("retake")}
                </button>
              </Tooltip>
              <Tooltip content={t("resultDetails")}>
                <button type="button" onClick={() => setShowResultModal(true)} className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
                  {t("resultDetails")}
                </button>
              </Tooltip>
            </div>
          </div>) : undefined
        }
      >
        <HighlightsContext.Provider value={highlightsValue}>
        <IeltsQuestionTutorProvider buildContext={buildTutorContext}>
        <ReadingExplanationProvider
          explanations={explanationsByQuestion}
          results={submitResultsByQuestion}
        >
        <IeltsExamSplitLayout
          contentRef={examContentRef}
          splitRef={splitContainerRef}
          leftWidthPct={passagePct}
          resizerAriaLabel={t("readingExamSplitResize")}
          onResizerDragStart={() => {
            isDraggingSplitRef.current = true;
            beginIeltsExamSplitDrag();
          }}
          leftHeader={passageHeader}
          leftScroll={passageBody}
          leftScrollRef={passageScrollRef}
          leftScrollClassName="ielts-reading-passage-scroll"
          rightScroll={questionsBody}
          rightScrollRef={questionsRef}
          rightScrollClassName="space-y-5 px-4 py-4 pb-5 text-base text-zinc-800 dark:text-zinc-100"
        />
        {toolbar ? (
            <IeltsExamLookupStack
                toolbar={toolbar}
                dismissRootRef={examContentRef}
                showHighlightButtons
                onHighlight={handleHighlightClick}
                onUnhighlight={handleUnhighlightClick}
                onFlashcard={handleFlashcardClick}
                onAiReview={handleAiReview}
                onClose={clearToolbar}
                pendingAction={pendingAction}
                onPendingActionHandled={consumePendingAction}
                onPreserveSelection={preserveSelection}
            />
        ) : null}
        {aiReview && (
            <InlineReviewPopup
                x={aiReview.x}
                y={aiReview.y}
                selectedText={aiReview.selectedText}
                context={aiReview.context}
                contextType="reading"
                onClose={() => setAiReview(null)}
            />
        )}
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
        </ReadingExplanationProvider>
        </IeltsQuestionTutorProvider>
        </HighlightsContext.Provider>
      </IeltsExamSectionFrame>

      {showQuestionBoard && (<div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 sm:items-center" onClick={() => setShowQuestionBoard(false)} role="dialog" aria-modal="true" aria-labelledby="question-board-title">
          <div className="w-full max-w-md rounded-t-2xl bg-white shadow-xl dark:bg-zinc-900 sm:max-h-[85vh] sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-5 w-5 text-zinc-500 dark:text-zinc-400"/>
                <h2 id="question-board-title" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {t("questionBoard")}
                </h2>
              </div>
              <Tooltip content={t("ariaClose")}>
                <button type="button" onClick={() => setShowQuestionBoard(false)} className="cursor-pointer rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200" aria-label={t("ariaClose")}>
                  <X className="h-5 w-5"/>
                </button>
              </Tooltip>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-4 sm:max-h-[calc(85vh-8rem)]">
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 40 }, (_, i) => {
                const qNum = i + 1;
                const answered = (answers[qNum] ?? "").trim() !== "";
                const section = qNum <= 13 ? 1 : qNum <= 26 ? 2 : 3;
                return (<Tooltip key={qNum} content={t("scrollToQuestionTooltip").replace("{n}", String(qNum))}>
                      <button type="button" onClick={() => {
                        setCurrentPart(section as 1 | 2 | 3);
                        setShowQuestionBoard(false);
                    }} className={`flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition ${answered
                        ? questionNavAnsweredClass
                        : questionBoardUnansweredClass}`}>
                        {qNum}
                      </button>
                    </Tooltip>);
            })}
              </div>
            </div>
          </div>
        </div>)}

      {showSubmitConfirm && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="reading-submit-confirm-title">
          <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2 id="reading-submit-confirm-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t("submitConfirmTitle")}
            </h2>
            <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">
              {t("submitConfirmBody")}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Tooltip content={t("cancel")}>
                <button type="button" onClick={() => setShowSubmitConfirm(false)} className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
                  {t("cancel")}
                </button>
              </Tooltip>
              <Tooltip content={t("submit")}>
                <button type="button" onClick={() => {
                setShowSubmitConfirm(false);
                handleSubmit();
            }} className="cursor-pointer rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
                  {t("submit")}
                </button>
              </Tooltip>
            </div>
          </div>
        </div>)}

      {showResultModal && correctAnswers && (
        <IeltsResultModal
          onClose={() => setShowResultModal(false)}
          correctAnswers={correctAnswers}
          answers={answers}
          isCorrect={isCorrect}
          totalCount={Object.keys(correctAnswers).length}
          onQuestionClick={
            Object.keys(explanationsByQuestion).length > 0
              ? handleResultQuestionClick
              : undefined
          }
          explanationsLoading={submittingExplanations}
        />
      )}

      {showFlashcardModal && (<AddFlashcardModal initialWord={flashcardInitialWord} initialExample={flashcardInitialExample} onClose={() => {
                setShowFlashcardModal(false);
                setFlashcardInitialExample("");
            }}/>)}

    </IeltsExamPageShell>

      <div ref={pdfSourceRef} className="ielts-exam-pdf-source">
        <IeltsReadingPrintSheet
          examLabel={resolvedData.set.examLabel}
          testLabel={resolvedData.label}
          content={typedContent}
          answers={answers}
          submitted={submitted}
          isCorrect={isCorrect}
          noParserRules={content?.noParserRules}
          getCorrectAnswerText={
            correctAnswers ? (q) => correctAnswers[q] : undefined
          }
          partTitle={partTitle}
          questionsLabel={questionsLabel}
        />
      </div>
    </>);
}
