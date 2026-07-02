"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { notFound, useParams, useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  LayoutGrid,
  Link2,
  X,
  Maximize2,
  Minimize2,
  Download,
  Loader2,
} from "lucide-react";
import { IeltsListeningPrintSheet } from "@/components/listening/IeltsListeningPrintSheet";
import "@/components/ielts/ielts-exam-pdf.css";
import { exportIeltsExamToPdf } from "@/lib/export-ielts-exam-pdf";
import type { ListeningTest, ListeningSet } from "@/lib/listening-data";
import type { PartContentMap } from "@/lib/listening-part-content";
import { getListeningAudioUrlsFromMeta } from "@/lib/listening-audio-urls";
import {
  getChooseTwoBlocksForPart,
  hasListeningPartContent,
} from "@/lib/listening-part-content-utils";
import { markListeningPartDailyTaskIfComplete } from "@/lib/daily-task-ielts-mark";
import {
  computeListeningBandFromAnswers,
  getPublicListening,
  parseStoredAnswers,
} from "@/lib/listening-progress";
import {
  collectChooseTwoPairsFromPartContent,
  computeListeningCorrectCount,
  formatListeningResultCorrectAnswer,
  isListeningQuestionCorrect,
} from "@/lib/listening-choose-two-score";
import {
  bundledListeningDetailedExplanationsAsync,
  bundledListeningExplanationsAsync,
  hasBundledListeningEvidence,
} from "@/lib/listening-bundled-evidence";
import type { EngnovateListeningEvidenceRow } from "@/lib/engnovate-listening-generated/evidence";
import { getDolAnswerSeekTimes } from "@/lib/dol-listening-review";
import { scrollPassageToEvidenceQuote } from "@/lib/ielts-explanation/scroll-to-evidence";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import {
  clearIeltsExamLocalDraft,
  pickBestInProgressDraft,
  readIeltsExamLocalDraft,
  writeIeltsExamLocalDraft,
} from "@/lib/ielts-exam-local-draft";
import { markLocalPracticeSectionComplete } from "@/lib/ielts-practice-section-progress";
import { saveListeningExamProgress } from "@/lib/ielts-exam-save";
import { listeningPracticeSectionKey } from "@/lib/listening-practice-catalog";
import { useIeltsExamAuthor } from "@/lib/use-ielts-exam-author";
import { useIeltsSharedReviewSync } from "@/lib/use-ielts-shared-review-sync";
import { authFetch } from "@/lib/auth-context";
import { TOTAL_PARTS } from "./constants";
import {
  getSelectionHighlightInfo,
  IeltsExamLookupStack,
  useFullscreen,
} from "@/components/ielts";
import {
  IELTS_EXAM_TRANSCRIPT_SPLIT_DEFAULT_PCT,
  IELTS_EXAM_TRANSCRIPT_SPLIT_MAX_PCT,
  IELTS_EXAM_TRANSCRIPT_SPLIT_MIN_PCT,
  IeltsExamSplitLayout,
} from "@/components/ielts/IeltsExamSplitLayout";
import { useIeltsExamSplitResize, beginIeltsExamSplitDrag } from "@/components/ielts/useIeltsExamSplitResize";
import { IeltsExamPageShell } from "@/components/ielts/IeltsExamPageShell";
import { IeltsExamSectionFrame } from "@/components/ielts/IeltsExamSectionFrame";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { useIeltsExamSelection } from "@/hooks/use-ielts-exam-selection";
import {
  AudioPlayer,
  HighlightsContext,
  Part1Content,
  TranscriptWithHighlights,
  type AudioPlayerHandle,
} from "./components";
import { CommentEditPopover } from "@/components/ielts/CommentEditPopover";
import { InlineReviewPopup } from "@/components/ielts/InlineReviewPopup";
const Part2Content = dynamic(
  () =>
    import("./components/Part2Content").then((m) => ({
      default: m.Part2Content,
    })),
  { ssr: false },
);
const Part3Content = dynamic(
  () =>
    import("./components/Part3Content").then((m) => ({
      default: m.Part3Content,
    })),
  { ssr: false },
);
const Part4Content = dynamic(
  () =>
    import("./components/Part4Content").then((m) => ({
      default: m.Part4Content,
    })),
  { ssr: false },
);
import { ScrollToAnswerContext } from "./components/ScrollToAnswerContext";
import { getListeningTranscriptHtmlAsync } from "@/lib/listening-transcripts";
import {
  buildListeningPlaybackTimelines,
  getListeningAudioDurationSec,
} from "@/lib/listening-playback-sync";
import { injectListeningEvidenceMarks } from "@/lib/listening-transcript-evidence-inject";
import { getAnswerSeekSec } from "@/lib/listening-transcript-align";
import { IeltsQuestionTutorProvider } from "@/components/ielts/IeltsQuestionTutorProvider";
import { buildListeningQuestionTutorContext } from "@/lib/ielts-question-tutor-build";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import { ExamTimer } from "@/components/exam-countdown";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  getThanhLoanListeningPartHtml,
  hasThanhLoanListeningContent,
} from "@/lib/thanh-loan-listening-content";
import { ThanhLoanListeningSolutionPanel } from "@/components/listening/ThanhLoanListeningSolutionPanel";
import {
  questionBoardUnansweredClass,
  questionNavAnsweredClass,
  questionNavWrongClass,
  questionNavUnansweredClass,
} from "@/components/ielts/shared/questionStyles";
const PART_LABEL_KEYS: Record<number, TranslationKey> = {
  1: "part1Label",
  2: "part2Label",
  3: "part3Label",
  4: "part4Label",
};
const AddFlashcardModal = dynamic(
  () => import("./components").then((m) => m.AddFlashcardModal),
  { ssr: false },
);
const ResultModal = dynamic(
  () => import("./components").then((m) => m.ResultModal),
  { ssr: false },
);
export default function ListeningTestPage() {
  const { t } = useI18n();
  const { user, ownUsername, authorUsername, isViewingOther } =
    useIeltsExamAuthor();
  const canEditAnswers = !isViewingOther;
  const params = useParams<{
    setId: string;
    testId: string;
  }>();
  const setId = params.setId ?? "";
  const testId = params.testId ?? "";
  const searchParams = useSearchParams();
  const focusPart = Number(searchParams.get("part"));
  const focusFrom = Number(searchParams.get("from"));
  const focusTo = Number(searchParams.get("to"));
  const focusBlockKey = searchParams.get("block")?.trim() || "practice";
  const autoRetake = searchParams.get("retake") === "1";
  const focusRange = useMemo(
    () =>
      focusPart >= 1 &&
      focusPart <= 4 &&
      focusFrom >= 1 &&
      focusTo >= focusFrom &&
      focusTo <= 40
        ? {
            part: focusPart as 1 | 2 | 3 | 4,
            from: focusFrom,
            to: focusTo,
          }
        : null,
    [focusPart, focusFrom, focusTo],
  );
  type TestPayload = {
    testData: ListeningTest & { set: ListeningSet };
    partContent: PartContentMap;
    evidenceRows: Record<number, EngnovateListeningEvidenceRow> | null;
  };
  const [testPayload, setTestPayload] = useState<TestPayload | null>(null);
  const [testLoading, setTestLoading] = useState(true);
  useEffect(() => {
    if (!setId || !testId) return;
    setTestLoading(true);
    fetch(`/api/listening/test?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json();
        setTestPayload(json as TestPayload);
      })
      .catch(() => {})
      .finally(() => setTestLoading(false));
  }, [setId, testId]);
  const data = testPayload?.testData ?? null;
  const set: ListeningSet | undefined = data?.set;
  const correctAnswers = data?.correctAnswers;
  const resolvedPartContent: PartContentMap | null = testPayload?.partContent ?? null;
  const chooseTwoPairs = useMemo(
    () => collectChooseTwoPairsFromPartContent(resolvedPartContent),
    [resolvedPartContent],
  );
  const [bundledExplanations, setBundledExplanations] = useState<Record<number, ParsedExplanation>>({});
  const [bundledDetailedExplanations, setBundledDetailedExplanations] = useState<
    Record<number, ParsedExplanation>
  >({});

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void Promise.all([
        bundledListeningExplanationsAsync(setId, testId),
        bundledListeningDetailedExplanationsAsync(setId, testId),
      ]).then(([basic, detailed]) => {
        if (!cancelled) {
          setBundledExplanations(basic);
          setBundledDetailedExplanations(detailed);
        }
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
  const hasReviewEvidence = hasBundledListeningEvidence(setId, testId);
  const getPreloadedExplanation = useCallback(
    (qNum: number): ParsedExplanation | null => bundledExplanations[qNum] ?? null,
    [bundledExplanations],
  );
  const getDetailedExplanation = useCallback(
    (qNum: number): ParsedExplanation | null =>
      bundledDetailedExplanations[qNum] ?? null,
    [bundledDetailedExplanations],
  );
  const [currentPart, setCurrentPart] = useState(() => {
    if (focusRange) return focusRange.part;
    const draft = readIeltsExamLocalDraft("listening", setId, testId);
    const part = draft?.currentPart ?? 1;
    return part >= 1 && part <= 4 ? part : 1;
  });
  const [answers, setAnswers] = useState<Record<number, string>>(() => {
    const draft = readIeltsExamLocalDraft("listening", setId, testId);
    return draft && !draft.submittedAt ? draft.answers : {};
  });
  const [submitted, setSubmitted] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const { highlights, setHighlights } = useIeltsSharedReviewSync(
    "listening",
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
  const previousAnswersRef = useRef<Record<number, string>>({});
  const progressReadyRef = useRef(false);
  const skipAutosaveRef = useRef(true);
  const AUTOSAVE_MS = 1400;
  const [pendingScrollToQuestion, setPendingScrollToQuestion] = useState<
    number | null
  >(null);
  const contentRef = useRef<HTMLDivElement>(null);
  /** Index into getListeningAudioUrls (R2 first, then Engnovate fallbacks). */
  const [audioTryIndex, setAudioTryIndex] = useState(0);
  const [audioPlaybackTime, setAudioPlaybackTime] = useState(0);
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [transcriptPct, setTranscriptPct] = useState(
    IELTS_EXAM_TRANSCRIPT_SPLIT_DEFAULT_PCT,
  );
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const pdfSourceRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const isDraggingRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const questionsPanelRef = useRef<HTMLDivElement | null>(null);
  const audioPlayerRef = useRef<AudioPlayerHandle>(null);
  const engnovateEvidenceRows: Record<number, EngnovateListeningEvidenceRow> | null = testPayload?.evidenceRows ?? null;
  const [rawTranscriptHtml, setRawTranscriptHtml] = useState<string | undefined>(undefined);
  const [transcriptHtml, setTranscriptHtml] = useState<string | undefined>(
    undefined,
  );
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [thanhLoanAvailable, setThanhLoanAvailable] = useState(false);
  const [thanhLoanPart, setThanhLoanPart] = useState<{
    html: string;
    sourceUrl: string;
    title: string;
  } | null>(null);
  const [thanhLoanLoading, setThanhLoanLoading] = useState(false);
  const [leftPanel, setLeftPanel] = useState<"transcript" | "thanhloan">(
    "transcript",
  );

  useEffect(() => {
    if (!set || !data) {
      setRawTranscriptHtml(undefined);
      setTranscriptLoading(false);
      return;
    }
    let cancelled = false;
    setRawTranscriptHtml(undefined);
    setTranscriptLoading(true);
    void getListeningTranscriptHtmlAsync(set.id, data.id, currentPart)
      .then((raw) => {
        if (cancelled) return;
        setRawTranscriptHtml(raw ?? undefined);
      })
      .catch(() => {
        if (!cancelled) setRawTranscriptHtml(undefined);
      })
      .finally(() => {
        if (!cancelled) setTranscriptLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [set, data, currentPart]);

  useEffect(() => {
    if (!rawTranscriptHtml) {
      setTranscriptHtml(undefined);
      return;
    }
    setTranscriptHtml(
      injectListeningEvidenceMarks(rawTranscriptHtml, currentPart, (qNum) => {
        const eng = engnovateEvidenceRows?.[qNum]?.evidence?.trim();
        if (eng) return eng;
        const merged = bundledExplanations[qNum];
        return (
          merged?.evidenceText?.trim() || merged?.passageExplanation?.trim()
        );
      }),
    );
  }, [rawTranscriptHtml, currentPart, bundledExplanations, engnovateEvidenceRows]);

  useEffect(() => {
    let cancelled = false;
    if (!submitted) {
      setThanhLoanPart(null);
      setThanhLoanAvailable(false);
      setThanhLoanLoading(false);
      setLeftPanel("transcript");
      return;
    }
    void hasThanhLoanListeningContent(setId, testId).then((ok) => {
      if (!cancelled) setThanhLoanAvailable(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [submitted, setId, testId]);

  useEffect(() => {
    let cancelled = false;
    if (!submitted || !thanhLoanAvailable) {
      setThanhLoanPart(null);
      setThanhLoanLoading(false);
      if (!submitted) setLeftPanel("transcript");
      return;
    }
    setThanhLoanLoading(true);
    void getThanhLoanListeningPartHtml(setId, testId, currentPart as 1 | 2 | 3 | 4)
      .then((row) => {
        if (cancelled) return;
        setThanhLoanPart(row);
        setThanhLoanLoading(false);
      })
      .catch(() => {
        if (!cancelled) setThanhLoanPart(null);
      })
      .finally(() => {
        if (!cancelled) setThanhLoanLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [submitted, thanhLoanAvailable, setId, testId, currentPart]);
  const [audioDurationHint, setAudioDurationHint] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!set || !data) { setAudioDurationHint(undefined); return; }
    void getListeningAudioDurationSec(set.id, data.id, currentPart).then(setAudioDurationHint);
  }, [set, data, currentPart]);
  const [playbackTimelines, setPlaybackTimelines] = useState<{
    paragraphTimeline: import("@/lib/listening-transcript-timeline-types").ListeningTranscriptParagraphTiming[];
    answerTimeline: import("@/lib/listening-transcript-timeline-types").ListeningTranscriptAnswerTiming[];
  }>({ paragraphTimeline: [], answerTimeline: [] });
  useEffect(() => {
    if (!set || !data || !transcriptHtml || !audioDurationHint) {
      setPlaybackTimelines({ paragraphTimeline: [], answerTimeline: [] });
      return;
    }
    void buildListeningPlaybackTimelines(
      transcriptHtml,
      audioDurationHint,
      set.id,
      data.id,
      currentPart,
    ).then(setPlaybackTimelines);
  }, [set, data, transcriptHtml, audioDurationHint, currentPart]);
  const { paragraphTimeline, answerTimeline } = playbackTimelines;
  const dolAnswerSeekByQ = useMemo(
    () => getDolAnswerSeekTimes(setId, testId),
    [setId, testId],
  );
  const answerTimeByQ = useMemo(() => {
    const map: Record<number, number> = {};
    for (const row of answerTimeline) {
      map[row.qNum] = getAnswerSeekSec(row);
    }
    for (const [qNum, startSec] of Object.entries(dolAnswerSeekByQ)) {
      map[Number(qNum)] = startSec;
    }
    return map;
  }, [answerTimeline, dolAnswerSeekByQ]);
  const addHighlight = useCallback(
    (segmentId: string, start: number, end: number, type?: 'comment', comment?: string): string | null => {
      if (start >= end) return null;
      const id = crypto.randomUUID();
      setHighlights((prev) => [
        ...prev,
        { id, segmentId, start, end, ...(type ? { type } : {}), ...(comment !== undefined ? { comment } : {}) },
      ]);
      return id;
    },
    [setHighlights],
  );
  const removeHighlight = useCallback((id: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, [setHighlights]);
  const updateHighlightComment = useCallback((id: string, comment: string) => {
    setHighlights((prev) => prev.map((h) => h.id === id ? { ...h, comment } : h));
  }, [setHighlights]);
  const getSelectionSegmentInfo = useCallback(() => {
    return getSelectionHighlightInfo(window.getSelection(), highlights, {
      transcriptRoot: transcriptRef.current ?? undefined,
    });
  }, [highlights]);

  const {
    toolbar,
    clearToolbar,
    pendingAction,
    consumePendingAction,
    preserveSelection,
  } = useIeltsExamSelection({
    scopeRefs: [contentRef, transcriptRef],
    getSegmentInfo: getSelectionSegmentInfo,
    isDraggingRef,
    enrichToolbar: (base, range) => {
      const inTranscript =
        transcriptRef.current?.contains(range.startContainer) ||
        transcriptRef.current?.contains(range.endContainer);
      const segmentEl =
        contentRef.current?.querySelector<HTMLElement>(
          `[data-segment-id="${base.segmentId}"]`,
        ) ??
        transcriptRef.current?.querySelector<HTMLElement>(
          `[data-segment-id="${base.segmentId}"]`,
        );
      const selectedTextWords = segmentEl
        ? (segmentEl.textContent ?? "").slice(base.start, base.end).trim()
        : base.selectedText;
      return {
        ...base,
        selectedTextWords: selectedTextWords || base.selectedText,
        inTranscript: !!inTranscript,
      };
    },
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

  useIeltsExamSplitResize(
    splitContainerRef,
    isDraggingRef,
    setTranscriptPct,
    IELTS_EXAM_TRANSCRIPT_SPLIT_MIN_PCT,
    IELTS_EXAM_TRANSCRIPT_SPLIT_MAX_PCT,
  );
  const handleHighlightClick = useCallback(() => {
    if (!toolbar) return;
    addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
    window.getSelection()?.removeAllRanges();
    clearToolbar();
  }, [toolbar, addHighlight, clearToolbar]);
  const handleUnhighlightClick = useCallback(() => {
    if (!toolbar?.highlightId) return;
    removeHighlight(toolbar.highlightId);
    window.getSelection()?.removeAllRanges();
    clearToolbar();
  }, [toolbar, removeHighlight, clearToolbar]);
  const handleFlashcardClick = useCallback((word: string) => {
    setFlashcardInitialWord(word);
    setFlashcardInitialExample(toolbar?.sentenceContext?.trim() ?? "");
    setShowFlashcardModal(true);
    window.getSelection()?.removeAllRanges();
    clearToolbar();
  }, [toolbar?.sentenceContext, clearToolbar]);
  const handleAiReview = useCallback((text: string) => {
    if (!toolbar) return;
    setAiReview({
      x: toolbar.anchor.x,
      y: toolbar.anchor.top,
      selectedText: text,
      context: toolbar.sentenceContext ?? undefined,
    });
    window.getSelection()?.removeAllRanges();
    clearToolbar();
  }, [toolbar, clearToolbar]);
  const closeResultModal = useCallback(() => {
    setShowResultModal(false);
  }, []);
  const highlightsValue = useMemo(
    () => ({
      highlights, addHighlight, removeHighlight, updateHighlightComment,
      onCommentClick: (id: string, comment: string, x: number, y: number) => setInlineReview({ id, comment, x, y })
    }),
    [highlights, addHighlight, removeHighlight, updateHighlightComment],
  );
  const audioUrls = useMemo(
    () => (data && set ? getListeningAudioUrlsFromMeta(set, data, currentPart) : []),
    [data, set, currentPart],
  );
  useEffect(() => {
    setAudioTryIndex(0);
  }, [audioUrls, currentPart]);
  const handleSubmit = useCallback(() => {
    clearToolbar();
    setSubmitted(true);
    setCurrentPart(focusRange?.part ?? 1);
    setShowResultModal(true);
    const previous = previousAnswersRef.current;
    void markListeningPartDailyTaskIfComplete(previous, answers);
    previousAnswersRef.current = answers;
    if (!setId || !testId || !canEditAnswers) return;
    clearIeltsExamLocalDraft("listening", setId, testId);
    const sectionKey = focusRange
      ? listeningPracticeSectionKey({
          setId,
          testId,
          part: focusRange.part,
          questionStart: focusRange.from,
          questionEnd: focusRange.to,
          blockKey: focusBlockKey,
        })
      : null;
    if (sectionKey) {
      markLocalPracticeSectionComplete("listening", sectionKey);
    }
    const submitPart = focusRange?.part ?? 1;
    if (correctAnswers) {
      const { correctCount, totalCount, band } = computeListeningBandFromAnswers(
        answers,
        correctAnswers,
      );
      void saveListeningExamProgress({
        user,
        username: ownUsername,
        setId,
        testId,
        answers,
        currentPart: submitPart,
        submitted: true,
        sectionKey,
        historyPart: focusRange ? focusRange.part : null,
        correctCount,
        totalCount,
        band,
      });
    } else {
      void saveListeningExamProgress({
        user,
        username: ownUsername,
        setId,
        testId,
        answers,
        currentPart: submitPart,
        submitted: true,
        sectionKey,
      });
    }
  }, [answers, correctAnswers, focusBlockKey, focusRange, setId, testId, user, ownUsername, canEditAnswers]);
  useEffect(() => {
    if (!setId || !testId) return;
    progressReadyRef.current = false;
    skipAutosaveRef.current = true;
    setSubmitted(false);
    const resolvePart = (part: number | undefined | null): 1 | 2 | 3 | 4 => {
      if (focusRange) return focusRange.part;
      const resolved = part ?? 1;
      return resolved >= 1 && resolved <= 4
        ? (resolved as 1 | 2 | 3 | 4)
        : 1;
    };
    const localDraft = readIeltsExamLocalDraft("listening", setId, testId);
    if (localDraft && !localDraft.submittedAt) {
      setAnswers(localDraft.answers);
      setCurrentPart(resolvePart(localDraft.currentPart));
    } else {
      setAnswers({});
      setCurrentPart(resolvePart(null));
    }
    let cancelled = false;
    void (async () => {
      try {
        const localDraft = readIeltsExamLocalDraft("listening", setId, testId);
        let remote:
          | {
              answers: Record<number, string>;
              currentPart: number;
              updatedAt?: string | null;
              submittedAt?: string | null;
            }
          | null = null;

        if (user && !isViewingOther) {
          const res = await authFetch(
            `/api/listening/progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
          );
          if (res.ok && !cancelled) {
            const row = await res.json();
            if (row) {
              const part = Number(row.currentPart);
              remote = {
                answers: parseStoredAnswers(row.answers),
                currentPart: part >= 1 && part <= 4 ? part : 1,
                updatedAt:
                  typeof row.updatedAt === "string" ? row.updatedAt : null,
                submittedAt:
                  typeof row.submittedAt === "string" ? row.submittedAt : null,
              };
            }
          }
        } else {
          const row = await getPublicListening(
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
            };
          }
        }

        if (cancelled) return;

        if (remote?.submittedAt && !autoRetake) {
          clearIeltsExamLocalDraft("listening", setId, testId);
          setAnswers(remote.answers);
          setCurrentPart(resolvePart(remote.currentPart));
          setSubmitted(true);
          return;
        }
        if (remote?.submittedAt && autoRetake) {
          clearIeltsExamLocalDraft("listening", setId, testId);
          setAnswers({});
          setCurrentPart(resolvePart(null));
          return;
        }

        const best = pickBestInProgressDraft(localDraft, remote);
        if (best) {
          setAnswers(best.answers);
          setCurrentPart(resolvePart(best.currentPart));
          previousAnswersRef.current = best.answers;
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
  }, [setId, testId, user, authorUsername, ownUsername, isViewingOther, focusRange?.part]);
  useEffect(() => {
    if (!progressReadyRef.current || !setId || !testId || submitted || !canEditAnswers) {
      return;
    }
    writeIeltsExamLocalDraft("listening", setId, testId, {
      answers,
      currentPart,
      submittedAt: null,
    });
  }, [answers, currentPart, submitted, setId, testId, canEditAnswers]);
  useEffect(() => {
    if (!progressReadyRef.current || skipAutosaveRef.current) return;
    if (!setId || !testId || submitted || !canEditAnswers) return;
    const timer = window.setTimeout(() => {
      const previous = previousAnswersRef.current;
      void markListeningPartDailyTaskIfComplete(previous, answers);
      previousAnswersRef.current = answers;
      void saveListeningExamProgress({
        user,
        username: ownUsername,
        setId,
        testId,
        answers,
        currentPart: currentPart as 1 | 2 | 3 | 4,
        submitted: false,
      });
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [answers, currentPart, submitted, setId, testId, user, ownUsername, canEditAnswers]);
  const isCorrect = useCallback(
    (qNum: number): boolean | null => {
      if (!submitted || !correctAnswers || correctAnswers[qNum] === undefined)
        return null;
      return isListeningQuestionCorrect(
        qNum,
        answers,
        correctAnswers,
        chooseTwoPairs,
      );
    },
    [submitted, correctAnswers, answers, chooseTwoPairs],
  );
  const updateAnswer = useCallback((qNum: number, value: string) => {
    if (!canEditAnswers) return;
    setAnswers((prev) => ({ ...prev, [qNum]: value }));
  }, [canEditAnswers]);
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
    [getChooseTwoSelection],
  );
  const correctCount = correctAnswers
    ? Object.keys(correctAnswers).filter((q) => isCorrect(Number(q)) === true)
        .length
    : 0;
  const resultText = correctAnswers
    ? t("resultCorrect")
        .replace("{count}", String(correctCount))
        .replace("{total}", String(Object.keys(correctAnswers).length))
    : t("submittedNoKey");
  const getCorrectAnswerText = useCallback(
    (qNum: number): string | null => {
      if (!correctAnswers) return null;
      const expected = correctAnswers[qNum];
      if (expected === undefined) return null;
      return formatListeningResultCorrectAnswer(
        qNum,
        expected,
        correctAnswers,
        chooseTwoPairs,
      );
    },
    [correctAnswers, chooseTwoPairs],
  );
  const buildTutorContext = useCallback(
    (qNum: number) => {
      if (!setId || !testId) return null;
      const exp = bundledExplanations[qNum];
      return buildListeningQuestionTutorContext({
        setId,
        testId,
        questionNumber: qNum,
        userAnswer:
          typeof answers[qNum] === "string"
            ? answers[qNum]
            : answers[qNum] != null
              ? String(answers[qNum])
              : undefined,
        correctAnswer: getCorrectAnswerText(qNum) ?? undefined,
        bundledEvidence:
          exp?.evidenceText?.trim() || exp?.passageExplanation?.trim(),
        partContent: resolvedPartContent,
        testLabel: data ? `${data.set.title} — ${data.label}` : undefined,
      });
    },
    [
      setId,
      testId,
      answers,
      bundledExplanations,
      getCorrectAnswerText,
      resolvedPartContent,
      data,
    ],
  );
  const scrollToAnswer = useCallback(
    (qNum: number) => {
      const startSec = answerTimeByQ[qNum];
      if (startSec != null && Number.isFinite(startSec)) {
        audioPlayerRef.current?.seekTo(Math.max(0, startSec - 0.3), { play: true });
      }
      if (!transcriptRef.current) return;
      const badge = transcriptRef.current.querySelector<HTMLElement>(
        `[id^="ielts-listening-explanation-number-${qNum}-"]`,
      );
      const sentenceEl =
        badge?.closest("[data-paragraph-index]") ?? badge ?? null;
      if (sentenceEl) {
        sentenceEl.scrollIntoView({ behavior: "smooth", block: "center" });
        if (sentenceEl.hasAttribute("data-paragraph-index")) {
          sentenceEl.classList.add("transcript-answer-sentence-active");
          window.setTimeout(() => {
            sentenceEl.classList.remove("transcript-answer-sentence-active");
          }, 2400);
        }
        return;
      }
      const exp = bundledExplanations[qNum];
      const quote =
        engnovateEvidenceRows?.[qNum]?.evidence?.trim() ||
        exp?.evidenceText?.trim() ||
        exp?.passageExplanation?.trim() ||
        "";
      if (quote) {
        scrollPassageToEvidenceQuote(transcriptRef.current, [quote], qNum);
      }
    },
    [answerTimeByQ, bundledExplanations, engnovateEvidenceRows],
  );
  const handleJumpToEvidence = useCallback(
    (quotes: string[], qNum?: number) => {
      if (qNum != null) scrollToAnswer(qNum);
      scrollPassageToEvidenceQuote(transcriptRef.current, quotes, qNum);
    },
    [scrollToAnswer],
  );
  useEffect(() => {
    setAudioPlaybackTime(0);
  }, [currentPart, audioTryIndex]);
  const scrollToQuestion = useCallback((qNum: number) => {
    const container = questionsPanelRef.current ?? contentRef.current;
    const el = container?.querySelector<HTMLElement>(
      `[data-question-number="${qNum}"]`,
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);
  useEffect(() => {
    if (pendingScrollToQuestion == null) return;
    const raf = requestAnimationFrame(() => {
      const container = questionsPanelRef.current ?? contentRef.current;
      const el = container?.querySelector<HTMLElement>(
        `[data-question-number="${pendingScrollToQuestion}"]`,
      );
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      setPendingScrollToQuestion(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingScrollToQuestion]);
  const handleDownloadPdf = useCallback(async () => {
    if (!pdfSourceRef.current || pdfExporting) return;
    setPdfExporting(true);
    try {
      await exportIeltsExamToPdf(
        pdfSourceRef.current,
        `IELTS-Listening-${setId}-${testId}`,
        { layoutMinWidthPx: 820 },
      );
    } catch (err) {
      console.error("[listening] PDF export failed", err);
      window.alert(t("pdfExportFailed"));
    } finally {
      setPdfExporting(false);
    }
  }, [pdfExporting, setId, testId, t]);
  const shareUrl =
    typeof window !== "undefined" && setId && testId
      ? `${window.location.origin}/listening/${setId}/${testId}?author=${encodeURIComponent(ownUsername)}`
      : "";
  const copyShareLink = useCallback(() => {
    if (!shareUrl) return;
    void navigator.clipboard.writeText(shareUrl).then(() => {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    });
  }, [shareUrl]);
  const partQuestionButtons = useMemo(() => {
    if (!resolvedPartContent) return [];
    const start =
      focusRange && focusRange.part === currentPart
        ? focusRange.from
        : (currentPart - 1) * 10 + 1;
    const end =
      focusRange && focusRange.part === currentPart
        ? focusRange.to
        : currentPart * 10;
    const chooseTwoBlocks = getChooseTwoBlocksForPart(
      resolvedPartContent,
      currentPart as 2 | 3,
    );
    const pairFirstSet = new Set(chooseTwoBlocks?.map((b) => b.qNums[0]) ?? []);
    const pairSecondSet = new Set(
      chooseTwoBlocks?.flatMap((b) =>
        b.qNums.length >= 2 ? [b.qNums[1]] : [],
      ) ?? [],
    );
    const items: Array<
      | {
          type: "single";
          qNum: number;
        }
      | {
          type: "pair";
          qNums: [number, number];
        }
    > = [];
    for (let qNum = start; qNum <= end; qNum++) {
      if (pairFirstSet.has(qNum)) {
        const block = chooseTwoBlocks?.find((b) => b.qNums[0] === qNum);
        if (block && block.qNums.length >= 2) {
          items.push({
            type: "pair",
            qNums: [block.qNums[0], block.qNums[1]] as [number, number],
          });
        } else {
          items.push({ type: "single", qNum });
        }
      } else if (!pairSecondSet.has(qNum)) {
        items.push({ type: "single", qNum });
      }
    }
    return items;
  }, [currentPart, resolvedPartContent, focusRange]);
  const transcriptBadgeHelpers = useMemo(() => {
    if (!resolvedPartContent) {
      return {
        getBadgeLabel: (qNum: number) => String(qNum),
        getBadgeCorrect: (_qNum: number): boolean | null => null,
      };
    }
    const chooseTwoBlocks = getChooseTwoBlocksForPart(
      resolvedPartContent,
      currentPart as 2 | 3,
    );
    const pairLabelByQNum: Record<number, string> = {};
    chooseTwoBlocks?.forEach((b) => {
      if (b.qNums.length >= 2) {
        const [a, b2] = b.qNums;
        const label = `${a}–${b2}`;
        pairLabelByQNum[a] = pairLabelByQNum[b2] = label;
      }
    });
    return {
      getBadgeLabel: (qNum: number) => pairLabelByQNum[qNum] ?? String(qNum),
      getBadgeCorrect: (qNum: number): boolean | null => isCorrect(qNum),
    };
  }, [currentPart, resolvedPartContent, isCorrect]);
  const currentPartJsx = useMemo(() => {
    if (!resolvedPartContent) return null;
    const segmentIdPrefix = `part-${currentPart}`;
    const partProps = {
      answers,
      updateAnswer,
      isCorrect,
      submitted,
      segmentIdPrefix,
      getCorrectAnswerText,
      showExplanation: submitted && hasReviewEvidence,
      getPreloadedExplanation,
      getDetailedExplanation,
      onJumpToEvidence: handleJumpToEvidence,
      reviewedStoragePrefix: `listening-explanation:${setId}:${testId}`,
      focusRange: focusRange
        ? { from: focusRange.from, to: focusRange.to }
        : null,
    };
    switch (currentPart) {
      case 1:
        return (
          <Part1Content {...partProps} setId={setId} content={resolvedPartContent.part1} />
        );
      case 2:
        return (
          <Part2Content
            {...partProps}
            setId={setId}
            getChooseTwoSelection={getChooseTwoSelection}
            toggleChooseTwo={toggleChooseTwo}
            content={resolvedPartContent.part2}
          />
        );
      case 3:
        return (
          <Part3Content
            {...partProps}
            setId={setId}
            getChooseTwoSelection={getChooseTwoSelection}
            toggleChooseTwo={toggleChooseTwo}
            content={resolvedPartContent.part3}
          />
        );
      case 4:
        return (
          <Part4Content
            {...partProps}
            setId={setId}
            content={resolvedPartContent.part4}
          />
        );
      default:
        return null;
    }
  }, [
    currentPart,
    resolvedPartContent,
    setId,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
    getChooseTwoSelection,
    toggleChooseTwo,
    hasReviewEvidence,
    getPreloadedExplanation,
    getDetailedExplanation,
    handleJumpToEvidence,
    focusRange,
  ]);
  if (testLoading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-400" /></div>;
  if (!data) return notFound();
  if (!hasListeningPartContent(resolvedPartContent)) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Could not load this listening test.
        </p>
        <Link
          href="/ielts/listening"
          className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200"
        >
          {t("backToTests")}
        </Link>
      </div>
    );
  }
  const questionsPanel = (
    <div className="space-y-5">{currentPartJsx}</div>
  );

  const showTranscriptSplit = Boolean(
    submitted &&
      ((leftPanel === "transcript" && (transcriptHtml || transcriptLoading)) ||
        (leftPanel === "thanhloan" && (thanhLoanPart || thanhLoanLoading))),
  );

  const transcriptLeftHeader = showTranscriptSplit ? (
    <>
      <div className="shrink-0 border-b border-zinc-200 bg-zinc-50/80 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-950/80">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {leftPanel === "thanhloan" ? "Thanh Loan" : "Transcript"}
          </div>
          {thanhLoanAvailable ? (
            <div className="flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-600 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setLeftPanel("transcript")}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  leftPanel === "transcript"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                }`}
              >
                Transcript
              </button>
              <button
                type="button"
                onClick={() => setLeftPanel("thanhloan")}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  leftPanel === "thanhloan"
                    ? "bg-sky-700 text-white dark:bg-sky-500"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
                }`}
              >
                TL
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <div className="shrink-0 flex flex-wrap gap-1.5 border-b border-zinc-200/80 px-3 py-2 dark:border-zinc-700/80">
        {partQuestionButtons.map((item) => {
          const qNum = item.type === "single" ? item.qNum : item.qNums[0];
          const correct =
            item.type === "single"
              ? isCorrect(item.qNum)
              : isCorrect(item.qNums[0]);
          const label =
            item.type === "single"
              ? String(item.qNum)
              : `${item.qNums[0]}–${item.qNums[1]}`;
          const base =
            "flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-1 text-xs font-semibold transition-colors hover:opacity-90";
          const color =
            correct === true
              ? questionNavAnsweredClass
              : correct === false
                ? questionNavWrongClass
                : questionNavUnansweredClass;
          return (
            <Tooltip
              key={label}
              content={t("scrollToQuestionInTranscriptTooltip").replace(
                "{n}",
                label,
              )}
            >
              <button
                type="button"
                onClick={() => scrollToAnswer(qNum)}
                className={`${base} ${color}`}
              >
                {label}
              </button>
            </Tooltip>
          );
        })}
      </div>
    </>
  ) : null;

  const partSubtitle = (part: 1 | 2 | 3 | 4) => t(PART_LABEL_KEYS[part]);

  return (
    <>
    <IeltsExamPageShell>
      <nav className="shrink-0 flex flex-col gap-2 rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-4 py-2 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
              <Headphones className="h-4 w-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
                {t("ieltsListeningTest")}
              </p>
              <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
                {data.set.examLabel} – {data.label}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ExamTimer totalMinutes={40} />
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
            <Tooltip content={t("listeningDownloadPdfHint")}>
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={pdfExporting}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-zinc-700 hover:bg-zinc-100 disabled:cursor-wait disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                aria-label={t("listeningDownloadPdf")}
              >
                {pdfExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span className="hidden text-sm font-medium sm:inline">
                  {pdfExporting ? t("pdfExporting") : t("listeningDownloadPdf")}
                </span>
              </button>
            </Tooltip>
            <Tooltip content={t("ariaToggleFullscreen")}>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                aria-label={t("ariaToggleFullscreen")}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </Tooltip>
            <Tooltip content={t("ariaBackToTestList")}>
              <Link
                href="/ielts/listening"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-zinc-200 px-2.5 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600"
                aria-label={t("ariaBackToTestList")}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{t("testList")}</span>
              </Link>
            </Tooltip>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            <Tooltip content={t("questionBoard")}>
              <button
                type="button"
                onClick={() => setShowQuestionBoard(true)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                aria-label={t("questionBoard")}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
            <Tooltip content={t("ariaPreviousPart")}>
              <button
                type="button"
                aria-label={t("ariaPreviousPart")}
                disabled={focusRange != null || currentPart === 1}
                onClick={() => setCurrentPart((p) => Math.max(1, p - 1))}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
            <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900">
              {t("partLabel").replace("{n}", String(currentPart))}
            </span>
            <Tooltip content={t("ariaNextPart")}>
              <button
                type="button"
                aria-label={t("ariaNextPart")}
                disabled={focusRange != null || currentPart === TOTAL_PARTS}
                onClick={() =>
                  setCurrentPart((p) => Math.min(TOTAL_PARTS, p + 1))
                }
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </Tooltip>
          </div>
          <div className="listening-nav-audio min-w-[10rem] flex-1 basis-[14rem]">
            {audioUrls.length > 0 ? (
              audioTryIndex < audioUrls.length ? (
                <AudioPlayer
                  ref={audioPlayerRef}
                  key={`${currentPart}-${audioTryIndex}-${audioUrls[audioTryIndex]}`}
                  src={audioUrls[audioTryIndex]}
                  onError={() => setAudioTryIndex((i) => i + 1)}
                  fallbackDurationSec={audioDurationHint}
                  onTimeUpdate={
                    showTranscriptSplit &&
                    (paragraphTimeline.length > 0 || answerTimeline.length > 0)
                      ? setAudioPlaybackTime
                      : undefined
                  }
                  compact
                />
              ) : (
                <p className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  {t("noAudio")}
                </p>
              )
            ) : (
              <p className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                {t("noAudio")}
              </p>
            )}
          </div>
          {!submitted ? (
            <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
              {[1, 2, 3, 4].map((section) => {
                const start = (section - 1) * 10 + 1;
                const done = Array.from(
                  { length: 10 },
                  (_, i) => start + i,
                ).filter((q) => (answers[q] ?? "").trim() !== "").length;
                const isCurrent = currentPart === section;
                return (
                  <Tooltip
                    key={section}
                    content={t("goToSectionTooltip").replace(
                      "{n}",
                      String(section),
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentPart(section)}
                      className={`flex min-w-[2.5rem] cursor-pointer flex-col items-center rounded-lg border px-1.5 py-0.5 transition-colors hover:opacity-90 ${
                        isCurrent
                          ? "border-zinc-800 bg-zinc-800 text-zinc-50 dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900"
                          : "border-zinc-200 bg-white text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                      }`}
                      aria-current={isCurrent ? "true" : undefined}
                    >
                      <span className="text-[11px] font-bold leading-none">
                        S{section}
                      </span>
                      <span className="mt-0.5 text-[9px] leading-none tabular-nums opacity-80">
                        {done}/10
                      </span>
                    </button>
                  </Tooltip>
                );
              })}
              <Tooltip content={t("submit")}>
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(true)}
                  className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-50 transition hover:bg-zinc-700 dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {t("submit")}
                </button>
              </Tooltip>
            </div>
          ) : null}
        </div>
        {!submitted ? (
          <div className="flex flex-wrap gap-1 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
            {partQuestionButtons.map((item) => {
              const qNum =
                item.type === "single" ? item.qNum : item.qNums[0];
              const answered =
                item.type === "single"
                  ? (answers[item.qNum] ?? "").trim() !== ""
                  : item.qNums.some(
                      (n) => (answers[n] ?? "").trim() !== "",
                    );
              const label =
                item.type === "single"
                  ? String(item.qNum)
                  : `${item.qNums[0]}–${item.qNums[1]}`;
              return (
                <Tooltip
                  key={label}
                  content={t("scrollToQuestionTooltip").replace(
                    "{n}",
                    label,
                  )}
                >
                  <button
                    type="button"
                    onClick={() => scrollToQuestion(qNum)}
                    className={`inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-1 text-xs font-medium transition-colors hover:opacity-90 ${
                      answered ? questionNavAnsweredClass : questionNavUnansweredClass
                    }`}
                    aria-label={`Question ${label}`}
                  >
                    {label}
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
        submitted ? (
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <p className="text-base text-zinc-600 dark:text-zinc-400">
                {resultText}
              </p>
              <div className="flex flex-wrap gap-2">
                <Tooltip content={t("retake")}>
                  <button
                    type="button"
                    onClick={() => {
                      setAnswers({});
                      setSubmitted(false);
                      setShowResultModal(false);
                      setCurrentPart(focusRange?.part ?? 1);
                      previousAnswersRef.current = {};
                      skipAutosaveRef.current = true;
                      clearIeltsExamLocalDraft("listening", setId, testId);
                      if (setId && testId) {
                        void saveListeningExamProgress({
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
                    }}
                    className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    ↺ {t("retake")}
                  </button>
                </Tooltip>
                <Tooltip content={t("resultDetails")}>
                  <button
                    type="button"
                    onClick={() => setShowResultModal(true)}
                    className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {t("resultDetails")}
                  </button>
                </Tooltip>
              </div>
            </div>
          ) : undefined
        }
      >
        <HighlightsContext.Provider value={highlightsValue}>
          <IeltsQuestionTutorProvider buildContext={buildTutorContext}>
          <ScrollToAnswerContext.Provider
            value={showTranscriptSplit ? scrollToAnswer : null}
          >
            <IeltsExamSplitLayout
              contentRef={contentRef}
              splitRef={splitContainerRef}
              singleColumn={!showTranscriptSplit}
              leftWidthPct={transcriptPct}
              resizerAriaLabel={t("readingExamSplitResize")}
              onResizerDragStart={() => {
                isDraggingRef.current = true;
                beginIeltsExamSplitDrag();
              }}
              leftHeader={transcriptLeftHeader}
              leftScroll={
                showTranscriptSplit && leftPanel === "transcript" && transcriptHtml ? (
                  <TranscriptWithHighlights
                    ref={transcriptRef}
                    transcriptHtml={transcriptHtml}
                    segmentId={`transcript-${currentPart}`}
                    highlights={highlights}
                    removeHighlight={removeHighlight}
                    answers={answers}
                    correctAnswers={correctAnswers}
                    isCorrect={isCorrect}
                    getCorrectAnswerText={getCorrectAnswerText}
                    getBadgeLabel={transcriptBadgeHelpers.getBadgeLabel}
                    getBadgeCorrect={transcriptBadgeHelpers.getBadgeCorrect}
                    playbackTimeSec={audioPlaybackTime}
                    paragraphTimeline={paragraphTimeline}
                    answerTimeline={answerTimeline}
                    part={currentPart as 1 | 2 | 3 | 4}
                  />
                ) : showTranscriptSplit &&
                  leftPanel === "thanhloan" &&
                  thanhLoanPart ? (
                  <ThanhLoanListeningSolutionPanel
                    html={thanhLoanPart.html}
                    sourceUrl={thanhLoanPart.sourceUrl}
                    title={thanhLoanPart.title}
                    part={currentPart as 1 | 2 | 3 | 4}
                  />
                ) : showTranscriptSplit &&
                  ((leftPanel === "transcript" && transcriptLoading) ||
                    (leftPanel === "thanhloan" && thanhLoanLoading)) ? (
                  <div className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t("loadingDots")}
                  </div>
                ) : null
              }
              rightScroll={questionsPanel}
              rightScrollRef={questionsPanelRef}
              rightScrollClassName="space-y-5 px-4 py-4 pb-5 text-base text-zinc-800 dark:text-zinc-100"
              leftPaneClassName={
                currentPart === 1 || currentPart === 3
                  ? "bg-white dark:bg-zinc-900"
                  : "bg-zinc-100/90 dark:bg-zinc-950/60"
              }
              leftScrollClassName="px-4 py-4 text-base text-zinc-800 dark:text-zinc-100"
            />
          </ScrollToAnswerContext.Provider>
          {toolbar ? (
            <IeltsExamLookupStack
              toolbar={toolbar}
              dismissRootRef={contentRef}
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
              contextType="listening"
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
          </IeltsQuestionTutorProvider>
        </HighlightsContext.Provider>

      </IeltsExamSectionFrame>

      {showQuestionBoard && (
        <div
          className="fixed inset-0 z-40 flex cursor-pointer items-end justify-center bg-black/30 sm:items-center"
          onClick={() => setShowQuestionBoard(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="question-board-title"
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-white shadow-xl dark:bg-zinc-900 sm:max-h-[85vh] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-5 w-5 text-zinc-500 dark:text-zinc-400" />
                <h2
                  id="question-board-title"
                  className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  {t("questionBoard")}
                </h2>
              </div>
              <Tooltip content={t("ariaClose")}>
                <button
                  type="button"
                  onClick={() => setShowQuestionBoard(false)}
                  className="cursor-pointer rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                  aria-label={t("ariaClose")}
                >
                  <X className="h-5 w-5" />
                </button>
              </Tooltip>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-4 sm:max-h-[calc(85vh-8rem)]">
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 40 }, (_, i) => {
                  const qNum = i + 1;
                  const answered = (answers[qNum] ?? "").trim() !== "";
                  const section = Math.ceil(qNum / 10);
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
                        onClick={() => {
                          setCurrentPart(section);
                          setShowQuestionBoard(false);
                          setPendingScrollToQuestion(qNum);
                        }}
                        className={`flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border text-sm font-medium transition ${
                          answered
                            ? questionNavAnsweredClass
                            : questionBoardUnansweredClass
                        }`}
                      >
                        {qNum}
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {showSubmitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2
              id="submit-confirm-title"
              className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {t("submitConfirmTitle")}
            </h2>
            <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-400">
              {t("submitConfirmBody")}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Tooltip content={t("cancel")}>
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(false)}
                  className="cursor-pointer rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {t("cancel")}
                </button>
              </Tooltip>
              <Tooltip content={t("submit")}>
                <button
                  type="button"
                  onClick={() => {
                    setShowSubmitConfirm(false);
                    handleSubmit();
                  }}
                  className="cursor-pointer rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {t("submit")}
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {showResultModal && (
        <ResultModal
          onClose={closeResultModal}
          correctAnswers={correctAnswers}
          answers={answers}
          isCorrect={isCorrect}
          formatCorrectAnswer={(qNum, ans) =>
            formatListeningResultCorrectAnswer(
              qNum,
              ans,
              correctAnswers!,
              chooseTwoPairs,
            )
          }
        />
      )}

      {showFlashcardModal && (
        <AddFlashcardModal
          initialWord={flashcardInitialWord}
          initialExample={flashcardInitialExample}
          onClose={() => {
            setShowFlashcardModal(false);
            setFlashcardInitialExample("");
          }}
        />
      )}
    </IeltsExamPageShell>

      <div
        ref={pdfSourceRef}
        className="ielts-exam-pdf-source ielts-exam-pdf-source--listening"
      >
        <IeltsListeningPrintSheet
          examLabel={data.set.examLabel}
          testLabel={data.label}
          setId={setId}
          partContent={resolvedPartContent!}
          answers={answers}
          submitted={submitted}
          isCorrect={isCorrect}
          getCorrectAnswerText={getCorrectAnswerText}
          getChooseTwoSelection={getChooseTwoSelection}
          partSubtitle={partSubtitle}
        />
      </div>
    </>
  );
}
