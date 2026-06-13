"use client";

import type { CSSProperties, ReactNode, RefObject } from "react";
import { IeltsExamColResizer } from "@/components/ielts/IeltsExamColResizer";

function ExamScrollPane({
  scrollRef,
  className = "",
  children,
}: {
  scrollRef?: RefObject<HTMLDivElement | null>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="ielts-exam-split-scroll-host">
      <div ref={scrollRef} className={`ielts-exam-split-scroll ${className}`}>
        {children}
      </div>
    </div>
  );
}

export const IELTS_EXAM_SPLIT_DEFAULT_PCT = 52;
export const IELTS_EXAM_SPLIT_MIN_PCT = 24;
export const IELTS_EXAM_SPLIT_MAX_PCT = 76;

export const IELTS_EXAM_TRANSCRIPT_SPLIT_DEFAULT_PCT = 48;
export const IELTS_EXAM_TRANSCRIPT_SPLIT_MIN_PCT = 20;
export const IELTS_EXAM_TRANSCRIPT_SPLIT_MAX_PCT = 75;

export type IeltsExamSplitLayoutProps = {
  contentRef?: RefObject<HTMLDivElement | null>;
  splitRef?: RefObject<HTMLDivElement | null>;
  /** md+ left column width (e.g. `52%`). Sets `--ielts-split-left-w`. */
  leftWidthPct: number;
  resizerAriaLabel?: string;
  onResizerDragStart?: () => void;
  leftHeader?: ReactNode;
  leftScroll?: ReactNode;
  leftScrollRef?: RefObject<HTMLDivElement | null>;
  rightScroll: ReactNode;
  rightScrollRef?: RefObject<HTMLDivElement | null>;
  /** When set, only the questions column is shown (listening during test). */
  singleColumn?: boolean;
  leftPaneClassName?: string;
  rightPaneClassName?: string;
  leftScrollClassName?: string;
  rightScrollClassName?: string;
};

/**
 * Shared split viewport for IELTS Reading (passage | questions) and Listening review
 * (transcript | questions). Each column scrolls independently inside a fixed exam frame.
 */
export function IeltsExamSplitLayout({
  contentRef,
  splitRef,
  leftWidthPct,
  resizerAriaLabel,
  onResizerDragStart,
  leftHeader,
  leftScroll,
  leftScrollRef,
  rightScroll,
  rightScrollRef,
  singleColumn = false,
  leftPaneClassName = "",
  rightPaneClassName = "",
  leftScrollClassName = "px-4 py-3",
  rightScrollClassName = "px-3 py-3 pb-4",
}: IeltsExamSplitLayoutProps) {
  const splitStyle = {
    ["--ielts-split-left-w" as string]: `${leftWidthPct}%`,
  } as CSSProperties;

  if (singleColumn) {
    return (
      <div ref={contentRef} className="ielts-exam-split-pane min-h-0 flex-1">
        <div className="ielts-exam-split-row ielts-exam-split-row--single h-full min-h-0 flex-1">
          <div
            className={`ielts-exam-split-pane min-h-0 min-w-0 flex-1 ${rightPaneClassName}`}
          >
            <ExamScrollPane
              scrollRef={rightScrollRef}
              className={rightScrollClassName}
            >
              {rightScroll}
            </ExamScrollPane>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={contentRef} className="ielts-exam-split-pane min-h-0 flex-1">
      <div
        ref={splitRef}
        className="ielts-exam-split-row h-full min-h-0 flex-1"
        style={splitStyle}
      >
        <div
          className={`ielts-exam-split-pane ielts-exam-split-pane-left min-h-0 border-b border-zinc-200 md:border-b-0 md:border-r dark:border-zinc-700 ${leftPaneClassName}`}
        >
          {leftHeader}
          <ExamScrollPane
            scrollRef={leftScrollRef}
            className={leftScrollClassName}
          >
            {leftScroll}
          </ExamScrollPane>
        </div>
        {onResizerDragStart && resizerAriaLabel ? (
          <IeltsExamColResizer
            className="hidden md:flex"
            ariaLabel={resizerAriaLabel}
            onDragStart={onResizerDragStart}
          />
        ) : null}
        <div
          className={`ielts-exam-split-pane ielts-exam-split-pane-right min-h-0 min-w-0 ${rightPaneClassName}`}
        >
          <ExamScrollPane
            scrollRef={rightScrollRef}
            className={rightScrollClassName}
          >
            {rightScroll}
          </ExamScrollPane>
        </div>
      </div>
    </div>
  );
}
