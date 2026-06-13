import {
  exportDomToPdf,
  safePdfFileBase,
  type ExportDomToPdfOptions,
} from "@/lib/export-dom-to-pdf";
import { IELTS_READING_PDF_CSS, scopeReadingPdfCss } from "@/lib/ielts-reading-pdf-styles";

/**
 * Fine segments: cover → part header → passage → questions block per part.
 * Avoids one tall screenshot (empty bands when slicing).
 */
export function collectIeltsReadingPdfSegments(root: HTMLElement): HTMLElement[] {
  const sheet =
    root.querySelector(".ielts-reading-print-sheet") ?? root;
  const segments: HTMLElement[] = [];

  sheet.querySelectorAll(".ielts-reading-print-part").forEach((part) => {
    if (!(part instanceof HTMLElement)) return;

    const cover = part.querySelector(".ielts-reading-print-cover");
    if (cover instanceof HTMLElement) segments.push(cover);

    const head = part.querySelector(".ielts-reading-print-part-head");
    if (head instanceof HTMLElement) segments.push(head);

    const passage = part.querySelector(".ielts-reading-print-passage");
    if (passage instanceof HTMLElement) segments.push(passage);

    part
      .querySelectorAll(".ielts-reading-print-questions-segment")
      .forEach((seg) => {
        if (seg instanceof HTMLElement) segments.push(seg);
      });
  });

  if (segments.length > 0) return segments;

  return [sheet instanceof HTMLElement ? sheet : root];
}

/** @deprecated Use collectIeltsReadingPdfSegments */
export function collectIeltsReadingPdfChunks(root: HTMLElement): HTMLElement[] {
  return collectIeltsReadingPdfSegments(root);
}

export function collectIeltsListeningPdfSegments(root: HTMLElement): HTMLElement[] {
  const sheet = root.querySelector(".ielts-exam-print-sheet");
  const segments: HTMLElement[] = [];

  sheet?.querySelectorAll(".ielts-exam-print-part").forEach((part) => {
    if (!(part instanceof HTMLElement)) return;
    const head = part.querySelector(".ielts-exam-print-part-head");
    if (head instanceof HTMLElement) segments.push(head);
    const body = part.querySelector(".ielts-listening-print-body");
    if (body instanceof HTMLElement) segments.push(body);
    else segments.push(part);
  });

  if (segments.length > 0) return segments;
  return [root];
}

export async function exportIeltsReadingToPdf(
  sourceElement: HTMLElement,
  fileNameBase: string,
): Promise<void> {
  const exportOpts: ExportDomToPdfOptions = {
    root: sourceElement,
    fileNameBase: safePdfFileBase(fileNameBase),
    extraStyles: IELTS_READING_PDF_CSS,
    layoutMinWidthPx: 720,
    layoutMaxWidthPx: 720,
    segmentElements: collectIeltsReadingPdfSegments(sourceElement),
    preferredScale: 1.5,
    skipInlineComputedStyles: true,
    segmentGapMm: 2,
  };
  await exportDomToPdf(exportOpts);
}

export async function exportIeltsExamToPdf(
  sourceElement: HTMLElement,
  fileNameBase: string,
  options?: { layoutMinWidthPx?: number; listening?: boolean },
): Promise<void> {
  const listening = options?.listening ?? false;
  const layoutMinWidthPx = options?.layoutMinWidthPx ?? 720;
  const exportOpts: ExportDomToPdfOptions = {
    root: sourceElement,
    fileNameBase: safePdfFileBase(fileNameBase),
    extraStyles: listening ? IELTS_LISTENING_PDF_CSS : IELTS_READING_PDF_CSS,
    layoutMinWidthPx,
    layoutMaxWidthPx: layoutMinWidthPx,
    segmentElements: listening
      ? collectIeltsListeningPdfSegments(sourceElement)
      : collectIeltsReadingPdfSegments(sourceElement),
    preferredScale: 1.5,
    skipInlineComputedStyles: true,
    segmentGapMm: 2,
  };
  await exportDomToPdf(exportOpts);
}

const IELTS_LISTENING_PDF_CSS =
  IELTS_READING_PDF_CSS +
  scopeReadingPdfCss(`
  .ielts-listening-print-body {
    font-size: 11.5pt;
    line-height: 1.45;
  }

  .ielts-listening-print-body .space-y-1 > * + * {
    margin-top: 0.18rem;
  }

  .ielts-listening-print-body .mt-4 {
    margin-top: 0.75rem;
  }

  .ielts-listening-print-body .flex.items-baseline {
    display: flex;
    align-items: baseline;
    gap: 0.3rem;
    margin: 0.12rem 0;
    line-height: 1.45;
  }

  .ielts-listening-print-body .pl-3 {
    padding-left: 0.85rem;
  }

  .ielts-listening-print-body .sm\\:pl-5 {
    padding-left: 1.1rem;
  }

  .ielts-listening-print-body strong {
    font-weight: 600;
  }

  .ielts-listening-print-body .ielts-pdf-fill-blank {
    min-width: 4.5rem;
  }
`);
