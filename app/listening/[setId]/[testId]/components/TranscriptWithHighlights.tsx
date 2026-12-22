"use client";
import { useI18n } from "@/components/i18n-provider";
import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { Highlight } from "./HighlightContext";
import type {
  ListeningTranscriptAnswerTiming,
  ListeningTranscriptParagraphTiming,
} from "@/lib/listening-transcript-timeline-types";
import {
  findActiveAnswerQNumsAtTime,
  findParagraphIndexAtTime,
} from "@/lib/listening-transcript-align";
import { applyTranscriptChatLayout } from "@/lib/listening-transcript-chat-layout";
const USER_HIGHLIGHT_CLASS = "user-highlight-mark";
const TRANSCRIPT_SENTENCE_WRONG = "transcript-sentence-wrong";
function findMarkForExplanationBadge(badge: HTMLElement): HTMLElement | null {
  const parent = badge.parentElement;
  if (
    parent?.tagName === "MARK" &&
    (parent.classList.contains("explanation-highlight") ||
      parent.classList.contains("transcript-answer-wrong"))
  ) {
    return parent as HTMLElement;
  }

  let el: Element | null = badge.previousElementSibling;
  while (el && el.classList.contains(USER_HIGHLIGHT_CLASS)) {
    el = el.previousElementSibling;
  }

  if (
    el instanceof HTMLElement &&
    el.tagName === "MARK" &&
    (el.classList.contains("explanation-highlight") ||
      el.classList.contains("transcript-answer-wrong"))
  ) {
    return el;
  }

  return null;
}
function applyAnswerFeedbackToTranscript(
  container: HTMLElement,
  isCorrect: (qNum: number) => boolean | null,
  getBadgeLabel?: (qNum: number) => string,
  getBadgeCorrect?: (qNum: number) => boolean | null,
): void {
  container.querySelectorAll(`p.${TRANSCRIPT_SENTENCE_WRONG}`).forEach((p) => {
    p.classList.remove(TRANSCRIPT_SENTENCE_WRONG);
  });
  const badges = [
    ...container.querySelectorAll<HTMLElement>(
      "[id^='ielts-listening-explanation-number-']",
    ),
  ];
  type Row = {
    badge: HTMLElement;
    mark: HTMLElement | null;
    correct: boolean | null;
  };
  const rows: Row[] = [];
  badges.forEach((badge) => {
    const id = badge.getAttribute("id") ?? "";
    const match = id.match(/ielts-listening-explanation-number-(\d+)-/);
    if (!match) return;
    const qNum = parseInt(match[1], 10);
    const label = getBadgeLabel ? getBadgeLabel(qNum) : String(qNum);
    const correct = getBadgeCorrect ? getBadgeCorrect(qNum) : isCorrect(qNum);
    badge.textContent = label;
    rows.push({ badge, mark: findMarkForExplanationBadge(badge), correct });
  });
  rows.forEach(({ badge, correct }) => {
    badge.classList.remove(
      "transcript-badge-wrong",
      "transcript-badge-correct",
    );
    if (correct === true) badge.classList.add("transcript-badge-correct");
    else if (correct === false) badge.classList.add("transcript-badge-wrong");
  });
  const byMark = new Map<HTMLElement, Row[]>();
  rows.forEach((row) => {
    if (!row.mark) return;
    const list = byMark.get(row.mark) ?? [];
    list.push(row);
    byMark.set(row.mark, list);
  });
  byMark.forEach((group, mark) => {
    mark.classList.remove("transcript-answer-wrong", "explanation-highlight");
    const anyFalse = group.some((r) => r.correct === false);
    if (anyFalse) mark.classList.add("transcript-answer-wrong");
    else mark.classList.add("explanation-highlight");
  });
}
function applyAnswerPlaybackHighlight(
  container: HTMLElement,
  playbackTimeSec: number | undefined,
  answerTimeline: ListeningTranscriptAnswerTiming[],
): void {
  container
    .querySelectorAll<HTMLElement>(
      ".transcript-chat-line, .transcript-monologue-p, p[data-paragraph-index]",
    )
    .forEach((p) => p.classList.remove("transcript-answer-sentence-active"));
  container
    .querySelectorAll<HTMLElement>(
      "mark.explanation-highlight, mark.transcript-answer-wrong",
    )
    .forEach((mark) => mark.classList.remove("transcript-answer-active"));

  if (
    !answerTimeline.length ||
    playbackTimeSec == null ||
    !Number.isFinite(playbackTimeSec)
  ) {
    return;
  }

  const activeQNums = new Set(
    findActiveAnswerQNumsAtTime(answerTimeline, playbackTimeSec, 0.15),
  );
  if (!activeQNums.size) return;

  for (const qNum of activeQNums) {
    const badge = container.querySelector<HTMLElement>(
      `[id^="ielts-listening-explanation-number-${qNum}-"]`,
    );
    const mark = badge ? findMarkForExplanationBadge(badge) : null;
    const sentenceEl =
      mark?.closest("[data-paragraph-index]") ??
      badge?.closest("[data-paragraph-index]");
    sentenceEl?.classList.add("transcript-answer-sentence-active");
  }
}

function applyTranscriptLayout(container: HTMLElement, part: number): void {
  applyTranscriptChatLayout(container, part);
}

function applyPlaybackHighlight(
  container: HTMLElement,
  scrollEl: HTMLElement | null,
  playbackTimeSec: number | undefined,
  paragraphTimeline: ListeningTranscriptParagraphTiming[],
  prevTimeSec?: number,
): void {
  if (!paragraphTimeline.length) return;
  if (playbackTimeSec == null || !Number.isFinite(playbackTimeSec)) {
    container.querySelectorAll("[data-paragraph-index]").forEach((node) => {
      node.classList.remove("transcript-paragraph-active");
    });
    return;
  }
  const activeIdx = findParagraphIndexAtTime(
    paragraphTimeline,
    playbackTimeSec,
  );
  container.querySelectorAll("[data-paragraph-index]").forEach((node) => {
    const idx = Number(node.getAttribute("data-paragraph-index"));
    node.classList.toggle(
      "transcript-paragraph-active",
      activeIdx >= 0 && idx === activeIdx,
    );
  });
  if (activeIdx >= 0 && scrollEl) {
    const active = container.querySelector<HTMLElement>(
      `[data-paragraph-index="${activeIdx}"]`,
    );
    if (active) {
      const cRect = scrollEl.getBoundingClientRect();
      const aRect = active.getBoundingClientRect();
      const outOfView =
        aRect.top < cRect.top + 48 || aRect.bottom > cRect.bottom - 48;
      const jumped =
        prevTimeSec != null &&
        Number.isFinite(prevTimeSec) &&
        Math.abs(playbackTimeSec - prevTimeSec) > 1.5;
      if (outOfView || jumped) {
        active.scrollIntoView({
          behavior: jumped ? "auto" : "smooth",
          block: "center",
        });
      }
    }
  }
}

function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    refs.forEach((ref) => {
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as React.MutableRefObject<T | null>).current = node;
    });
  };
}
function createRangeForOffset(
  container: HTMLElement,
  start: number,
  end: number,
): Range | null {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let current = 0;
  let startNode: Node | null = null;
  let startOffset = 0;
  let endNode: Node | null = null;
  let endOffset = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const len = (node.textContent ?? "").length;
    if (startNode == null && current <= start && start < current + len) {
      startNode = node;
      startOffset = start - current;
    }
    if (endNode == null && current < end && end <= current + len) {
      endNode = node;
      endOffset = end - current;
    }
    current += len;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}
/** Giữ nguyên &lt;mark class="explanation-highlight"&gt; từ transcript (Engnovate) — không strip để luôn hiện highlight câu hỏi. */
function stripExplanationHighlight(html: string): string {
  return html;
}

/** Badge ra sau mark; gộp hậu tố (th, ing…) để không bị "30 [9] th". */
function normalizeTranscriptAnswerMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll(
    "mark.explanation-highlight, mark.transcript-answer-wrong",
  );
  marks.forEach((mark) => {
    if (!(mark instanceof HTMLElement)) return;
    const badge = mark.querySelector(".ielts-listening-explanation-number");
    if (!badge) return;
    badge.remove();

    const next = mark.nextSibling;
    if (next?.nodeType === Node.TEXT_NODE) {
      const rest = next.textContent ?? "";
      const suffix = rest.match(/^([a-z]{1,3})(?=[,\s.;!?]|$)/i);
      if (suffix?.[1]) {
        mark.appendChild(document.createTextNode(suffix[1]));
        next.textContent = rest.slice(suffix[1].length);
      }
    }

    mark.after(badge);
  });
}
function applyHighlightsToTranscript(
  container: HTMLElement,
  originalHtml: string,
  segmentHighlights: Highlight[],
  onRemoveHighlight: (id: string) => void,
  getClickToRemoveText: () => string,
  onClickRef: {
    current: ((e: MouseEvent) => void) | null;
  },
): void {
  container.innerHTML = stripExplanationHighlight(originalHtml);
  const sorted = [...segmentHighlights].sort((a, b) => b.start - a.start);
  for (const h of sorted) {
    const range = createRangeForOffset(container, h.start, h.end);
    if (!range) continue;
    try {
      const contents = range.extractContents();
      const mark = document.createElement("mark");
      mark.className = `cursor-pointer rounded bg-amber-200/90 px-0.5 text-inherit transition hover:bg-amber-300/90 dark:bg-amber-500/30 dark:hover:bg-amber-500/40 ${USER_HIGHLIGHT_CLASS}`;
      mark.dataset.highlightId = h.id;
      mark.title = getClickToRemoveText();
      mark.appendChild(contents);
      range.insertNode(mark);
    } catch {}
  }
  const handler = (e: MouseEvent) => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) return;
    const target = (e.target as HTMLElement).closest(
      `.${USER_HIGHLIGHT_CLASS}`,
    );
    if (target instanceof HTMLElement && target.dataset.highlightId) {
      onRemoveHighlight(target.dataset.highlightId);
    }
  };
  if (onClickRef.current) {
    container.removeEventListener("click", onClickRef.current);
  }
  onClickRef.current = handler;
  container.addEventListener("click", handler);
}
export const TranscriptWithHighlights = forwardRef<
  HTMLDivElement | null,
  {
    transcriptHtml: string;
    segmentId: string;
    highlights: Highlight[];
    removeHighlight: (id: string) => void;
    answers?: Record<number, string>;
    correctAnswers?: Record<number, string | string[]>;
    isCorrect?: (qNum: number) => boolean | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    getBadgeLabel?: (qNum: number) => string;
    getBadgeCorrect?: (qNum: number) => boolean | null;
    /** Audio playback position — highlights matching transcript paragraph. */
    playbackTimeSec?: number;
    paragraphTimeline?: ListeningTranscriptParagraphTiming[];
    /** Word-level answer marks synced to audio. */
    answerTimeline?: ListeningTranscriptAnswerTiming[];
    /** IELTS part — 1/3 dialogue, 2/4 monologue transcript layout. */
    part?: 1 | 2 | 3 | 4;
  }
>(function TranscriptWithHighlights(
  {
    transcriptHtml,
    segmentId,
    highlights,
    removeHighlight,
    answers = {},
    correctAnswers,
    isCorrect = () => null,
    getCorrectAnswerText: _getCorrectAnswerText = () => null,
    getBadgeLabel,
    getBadgeCorrect,
    playbackTimeSec,
    paragraphTimeline = [],
    answerTimeline = [],
    part = 1,
  },
  ref,
) {
  const { t } = useI18n();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onClickRef = useRef<((e: MouseEvent) => void) | null>(null);
  const removeHighlightRef = useRef(removeHighlight);
  const isCorrectRef = useRef(isCorrect);
  const getBadgeLabelRef = useRef(getBadgeLabel);
  const getBadgeCorrectRef = useRef(getBadgeCorrect);
  const playbackTimeRef = useRef(playbackTimeSec);
  const paragraphTimelineRef = useRef(paragraphTimeline);
  const answerTimelineRef = useRef(answerTimeline);
  const prevPlaybackTimeRef = useRef<number | undefined>(playbackTimeSec);
  useEffect(() => {
    playbackTimeRef.current = playbackTimeSec;
  }, [playbackTimeSec]);
  useEffect(() => {
    paragraphTimelineRef.current = paragraphTimeline;
  }, [paragraphTimeline]);
  useEffect(() => {
    answerTimelineRef.current = answerTimeline;
  }, [answerTimeline]);
  useEffect(() => {
    removeHighlightRef.current = removeHighlight;
  }, [removeHighlight]);
  useEffect(() => {
    isCorrectRef.current = isCorrect;
  }, [isCorrect]);
  useEffect(() => {
    getBadgeLabelRef.current = getBadgeLabel;
  }, [getBadgeLabel]);
  useEffect(() => {
    getBadgeCorrectRef.current = getBadgeCorrect;
  }, [getBadgeCorrect]);
  const segmentHighlights = useMemo(
    () =>
      highlights
        .filter((h) => h.segmentId === segmentId)
        .sort((a, b) => a.start - b.start),
    [highlights, segmentId],
  );
  const stableRemoveHighlight = useCallback((id: string) => {
    removeHighlightRef.current(id);
  }, []);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !transcriptHtml) return;
    el.innerHTML = stripExplanationHighlight(transcriptHtml);
    normalizeTranscriptAnswerMarks(el);
    applyTranscriptLayout(el, part);
    applyPlaybackHighlight(
      el,
      scrollContainerRef.current,
      playbackTimeRef.current,
      paragraphTimelineRef.current,
    );
    applyAnswerPlaybackHighlight(
      el,
      playbackTimeRef.current,
      answerTimelineRef.current,
    );
  }, [transcriptHtml, part]);
  useLayoutEffect(() => {
    const el = containerRef.current;
    const scrollEl = scrollContainerRef.current;
    if (!el) return;
    const prev = prevPlaybackTimeRef.current;
    applyPlaybackHighlight(
      el,
      scrollEl,
      playbackTimeSec,
      paragraphTimeline,
      prev,
    );
    applyAnswerPlaybackHighlight(el, playbackTimeSec, answerTimeline);
    prevPlaybackTimeRef.current = playbackTimeSec;
  }, [playbackTimeSec, paragraphTimeline, answerTimeline]);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !transcriptHtml) return;
    applyHighlightsToTranscript(
      el,
      transcriptHtml,
      segmentHighlights,
      stableRemoveHighlight,
      () => t("clickToRemoveHighlight"),
      onClickRef,
    );
    applyTranscriptLayout(el, part);
    applyPlaybackHighlight(
      el,
      scrollContainerRef.current,
      playbackTimeRef.current,
      paragraphTimelineRef.current,
    );
    applyAnswerPlaybackHighlight(
      el,
      playbackTimeRef.current,
      answerTimelineRef.current,
    );
    return () => {
      if (onClickRef.current) {
        el.removeEventListener("click", onClickRef.current);
        onClickRef.current = null;
      }
    };
  }, [transcriptHtml, segmentId, segmentHighlights, stableRemoveHighlight, t, part]);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !transcriptHtml || !correctAnswers) return;
    applyAnswerFeedbackToTranscript(
      el,
      isCorrectRef.current,
      getBadgeLabelRef.current,
      getBadgeCorrectRef.current,
    );
    normalizeTranscriptAnswerMarks(el);
    applyPlaybackHighlight(
      el,
      scrollContainerRef.current,
      playbackTimeRef.current,
      paragraphTimelineRef.current,
    );
    applyAnswerPlaybackHighlight(
      el,
      playbackTimeRef.current,
      answerTimelineRef.current,
    );
  }, [answers, correctAnswers, transcriptHtml, part]);
  const isDialoguePart = part === 1 || part === 3;
  return (
    <div
      ref={mergeRefs<HTMLDivElement>(ref, scrollContainerRef)}
      className={`ielts-transcript ielts-transcript-chat flex-1 select-text cursor-text overflow-y-auto${
        isDialoguePart ? " ielts-transcript--dialogue" : " ielts-transcript--monologue"
      }${
        playbackTimeSec != null &&
        Number.isFinite(playbackTimeSec) &&
        paragraphTimeline.length > 0
          ? " is-playback-syncing"
          : ""
      }`}
    >
      <div
        ref={containerRef}
        data-segment-id={segmentId}
        spellCheck={false}
        className="highlight-segment transcript-content transcript-chat-root select-text cursor-text text-base text-zinc-800 dark:text-zinc-100"
        style={{
          WebkitUserSelect: "text",
          userSelect: "text",
          WebkitTouchCallout: "default",
        }}
      />
    </div>
  );
});
