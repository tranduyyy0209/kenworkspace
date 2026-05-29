import { sanitizeDomForPdfExport } from "@/lib/sanitize-pdf-dom";

export type ExportDomToPdfOptions = {
  root: HTMLElement;
  fileNameBase: string;
  extraStyles?: string;
  layoutMinWidthPx?: number;
  layoutMaxWidthPx?: number;
  /** DOM nodes captured one-by-one and stacked on PDF pages (no tall-image slicing). */
  segmentElements?: HTMLElement[];
  preferredScale?: number;
  skipInlineComputedStyles?: boolean;
  /** Gap between stacked segments (mm). */
  segmentGapMm?: number;
};

const DEFAULT_MIN_WIDTH = 720;
const DEFAULT_MAX_WIDTH = 2000;
const MAX_CANVAS_EDGE_PX = 16384;
const SEGMENT_GAP_MM = 2.5;
/** Extra px so descenders / bottom padding are not clipped by html-to-image. */
const CAPTURE_HEIGHT_BUFFER_PX = 24;
/** Keep flow content away from the physical page edge (mm). */
const PAGE_BOTTOM_SAFE_MM = 2;

export function safePdfFileBase(name: string): string {
  const t = name
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return t.slice(0, 88) || "document";
}

function prepareElementForCapture(root: HTMLElement, view: Window = window) {
  root.style.setProperty("visibility", "visible", "important");
  root.style.setProperty("opacity", "1", "important");
  root.querySelectorAll<HTMLElement>("*").forEach((el) => {
    const cs = view.getComputedStyle(el);
    if (cs.visibility === "hidden") {
      el.style.setProperty("visibility", "visible", "important");
    }
    if (parseFloat(cs.opacity) === 0) {
      el.style.setProperty("opacity", "1", "important");
    }
  });
}

function syncFormValues(from: HTMLElement, to: HTMLElement) {
  const fromFields = from.querySelectorAll("input, textarea, select");
  const toFields = to.querySelectorAll("input, textarea, select");
  fromFields.forEach((orig, i) => {
    const el = toFields[i];
    if (!el) return;
    if (orig instanceof HTMLInputElement && el instanceof HTMLInputElement) {
      el.value = orig.value;
      if (orig.type === "checkbox" || orig.type === "radio") {
        el.checked = orig.checked;
      }
    } else if (
      orig instanceof HTMLTextAreaElement &&
      el instanceof HTMLTextAreaElement
    ) {
      el.value = orig.value;
    } else if (
      orig instanceof HTMLSelectElement &&
      el instanceof HTMLSelectElement
    ) {
      el.value = orig.value;
      el.selectedIndex = orig.selectedIndex;
    }
  });
}

function cloneWithFormValues(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  syncFormValues(source, clone);
  return clone;
}

function pickPixelRatio(
  width: number,
  height: number,
  preferred: number,
): number {
  const candidates = [preferred, 1.25, 1, 0.75, 0.5];
  for (const s of candidates) {
    if (width * s <= MAX_CANVAS_EDGE_PX && height * s <= MAX_CANVAS_EDGE_PX) {
      return s;
    }
  }
  return Math.min(0.5, MAX_CANVAS_EDGE_PX / Math.max(width, height, 1));
}

type PdfLayout = {
  margin: number;
  usableW: number;
  usableH: number;
};

type FlowState = {
  y: number;
  pageOpen: boolean;
};

function ensureFlowSpace(
  pdf: import("jspdf").jsPDF,
  layout: PdfLayout,
  state: FlowState,
  neededMm: number,
) {
  const bottom = layout.margin + layout.usableH - PAGE_BOTTOM_SAFE_MM;
  if (!state.pageOpen) {
    state.pageOpen = true;
    state.y = layout.margin;
    return;
  }
  if (state.y + neededMm <= bottom) return;
  pdf.addPage();
  state.y = layout.margin;
}

/** Max bottom edge of root + descendants (more reliable than scrollHeight alone). */
function measureCaptureHeight(root: HTMLElement): number {
  const rootRect = root.getBoundingClientRect();
  let maxBottom = rootRect.bottom;
  root.querySelectorAll("*").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    const r = node.getBoundingClientRect();
    if (r.height > 0) maxBottom = Math.max(maxBottom, r.bottom);
  });
  const fromRect = Math.ceil(maxBottom - rootRect.top);
  const fromScroll = Math.ceil(Math.max(root.scrollHeight, root.offsetHeight, 1));
  return Math.max(fromRect, fromScroll) + CAPTURE_HEIGHT_BUFFER_PX;
}

/** Stack images top-to-bottom; only slice when a single segment exceeds one page (no overlap). */
function appendCanvasWithFlow(
  pdf: import("jspdf").jsPDF,
  canvas: HTMLCanvasElement,
  layout: PdfLayout,
  state: FlowState,
  segmentGapMm: number,
) {
  const { margin, usableW, usableH } = layout;
  const imgW = canvas.width;
  const imgH = canvas.height;
  if (imgW < 1 || imgH < 1) return;

  const pdfImgW = usableW;
  const pdfImgH = (imgH * pdfImgW) / imgW;
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);

  const effectiveUsableH = usableH - PAGE_BOTTOM_SAFE_MM;

  if (pdfImgH <= effectiveUsableH) {
    ensureFlowSpace(pdf, layout, state, pdfImgH);
    pdf.addImage(dataUrl, "JPEG", margin, state.y, pdfImgW, pdfImgH);
    state.y += pdfImgH + segmentGapMm;
    return;
  }

  const stepPx = Math.max(1, Math.floor((effectiveUsableH / pdfImgH) * imgH));
  let ySrc = 0;

  while (ySrc < imgH) {
    const slicePx = Math.min(stepPx, imgH - ySrc);
    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = imgW;
    sliceCanvas.height = slicePx;
    const sctx = sliceCanvas.getContext("2d");
    if (!sctx) throw new Error("Canvas unsupported");

    sctx.fillStyle = "#ffffff";
    sctx.fillRect(0, 0, imgW, slicePx);
    sctx.drawImage(canvas, 0, ySrc, imgW, slicePx, 0, 0, imgW, slicePx);

    const slicePdfH = (slicePx * pdfImgW) / imgW;
    ensureFlowSpace(pdf, layout, state, slicePdfH);
    pdf.addImage(
      sliceCanvas.toDataURL("image/jpeg", 0.92),
      "JPEG",
      margin,
      state.y,
      pdfImgW,
      slicePdfH,
    );
    state.y += slicePdfH;
    ySrc += slicePx;
  }

  state.y += segmentGapMm;
}

function createMeasureHost(
  layoutMinWidthPx: number,
  layoutMaxWidthPx: number,
): HTMLDivElement {
  const host = document.createElement("div");
  host.setAttribute("data-ken-pdf-export", "true");
  host.style.cssText = [
    "position:fixed",
    "left:-12000px",
    "top:0",
    `width:${layoutMinWidthPx}px`,
    `max-width:${layoutMaxWidthPx}px`,
    "visibility:visible",
    "opacity:1",
    "pointer-events:none",
    "overflow:visible",
    "background:#fff",
  ].join(";");
  return host;
}

function mountInCaptureFrame(
  clone: HTMLElement,
  extraStyles: string,
  layoutMinWidthPx: number,
): { iframe: HTMLIFrameElement; captureRoot: HTMLElement } {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("data-ken-pdf-export", "true");
  iframe.style.cssText = [
    "position:fixed",
    "left:-12000px",
    "top:0",
    `width:${layoutMinWidthPx}px`,
    "border:0",
    "visibility:visible",
    "opacity:1",
    "pointer-events:none",
  ].join(";");

  document.body.appendChild(iframe);

  const idoc = iframe.contentDocument;
  if (!idoc) {
    iframe.remove();
    throw new Error("PDF capture frame unavailable");
  }

  idoc.open();
  idoc.write(
    '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#fff"></body></html>',
  );
  idoc.close();

  if (extraStyles) {
    const style = idoc.createElement("style");
    style.setAttribute("data-ken-pdf-export-style", "true");
    style.textContent = extraStyles;
    idoc.head.appendChild(style);
  }

  const captureRoot = idoc.createElement("div");
  captureRoot.style.width = `${layoutMinWidthPx}px`;
  captureRoot.style.background = "#ffffff";
  captureRoot.style.color = "#18181b";
  captureRoot.style.overflow = "visible";
  captureRoot.style.paddingBottom = "10px";
  captureRoot.appendChild(clone);
  idoc.body.appendChild(captureRoot);

  return { iframe, captureRoot };
}

async function waitForLayout() {
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
}

async function measureElement(
  host: HTMLDivElement,
  el: HTMLElement,
  layoutMinWidthPx: number,
  layoutMaxWidthPx: number,
) {
  await waitForLayout();

  let layoutW = Math.ceil(
    Math.max(layoutMinWidthPx, el.scrollWidth, el.offsetWidth, 1),
  );
  layoutW = Math.min(layoutW, layoutMaxWidthPx);
  host.style.width = `${layoutW}px`;
  host.style.maxWidth = `${layoutW}px`;

  await waitForLayout();

  return {
    width: layoutW,
    height: Math.ceil(Math.max(el.scrollHeight, el.offsetHeight, 1)),
  };
}

async function captureSegmentToCanvas(
  segmentSource: HTMLElement,
  options: {
    extraStyles: string;
    layoutMinWidthPx: number;
    layoutMaxWidthPx: number;
    preferredScale: number;
    skipInlineComputedStyles: boolean;
  },
): Promise<HTMLCanvasElement | null> {
  const host = createMeasureHost(
    options.layoutMinWidthPx,
    options.layoutMaxWidthPx,
  );
  const clone = cloneWithFormValues(segmentSource);
  prepareElementForCapture(clone);
  host.appendChild(clone);
  document.body.appendChild(host);

  let iframe: HTMLIFrameElement | null = null;

  try {
    const measured = await measureElement(
      host,
      clone,
      options.layoutMinWidthPx,
      options.layoutMaxWidthPx,
    );
    if (measured.height < 2) return null;

    sanitizeDomForPdfExport(clone);

    const frame = mountInCaptureFrame(
      clone,
      options.extraStyles,
      options.layoutMinWidthPx,
    );
    iframe = frame.iframe;
    const { captureRoot } = frame;
    const frameView = iframe.contentWindow;
    if (!frameView) return null;

    prepareElementForCapture(captureRoot, frameView);
    await waitForLayout();

    const width = measured.width;
    const contentEl = (captureRoot.firstElementChild ?? captureRoot) as HTMLElement;
    const height = measureCaptureHeight(contentEl) + 10;

    sanitizeDomForPdfExport(captureRoot);
    await waitForLayout();

    const heightAfterSanitize = measureCaptureHeight(contentEl) + 10;
    const finalHeight = Math.max(height, heightAfterSanitize);

    const { toCanvas } = await import("html-to-image");
    const pixelRatio = pickPixelRatio(width, finalHeight, options.preferredScale);

    return await toCanvas(captureRoot, {
      pixelRatio,
      backgroundColor: "#ffffff",
      width,
      height: finalHeight,
      cacheBust: true,
      skipAutoScale: true,
      skipFonts: true,
      includeQueryParams: false,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return !node.hasAttribute("data-ken-pdf-export");
      },
    });
  } finally {
    iframe?.remove();
    host.remove();
  }
}

/**
 * Renders DOM segments to A4 PDF via html-to-image + jsPDF flow layout.
 */
export async function exportDomToPdf({
  root,
  fileNameBase,
  extraStyles = "",
  layoutMinWidthPx = DEFAULT_MIN_WIDTH,
  layoutMaxWidthPx = DEFAULT_MAX_WIDTH,
  segmentElements,
  preferredScale = 1.25,
  skipInlineComputedStyles = false,
  segmentGapMm = SEGMENT_GAP_MM,
}: ExportDomToPdfOptions): Promise<void> {
  const [{ jsPDF }] = await Promise.all([import("jspdf")]);

  const segments =
    segmentElements && segmentElements.length > 0
      ? segmentElements
      : [
          (root.querySelector(
            ".ielts-reading-print-sheet, .ielts-exam-print-sheet",
          ) ?? root.firstElementChild ?? root) as HTMLElement,
        ];

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const pdfLayout: PdfLayout = {
    margin,
    usableW: pageWidth - margin * 2,
    usableH: pageHeight - margin * 2,
  };

  const flow: FlowState = { y: margin, pageOpen: false };
  let capturedAny = false;

  const captureOpts = {
    extraStyles,
    layoutMinWidthPx,
    layoutMaxWidthPx,
    preferredScale,
    skipInlineComputedStyles,
  };

  for (const segmentSource of segments) {
    const canvas = await captureSegmentToCanvas(segmentSource, captureOpts);
    if (!canvas || canvas.height < 1) continue;
    appendCanvasWithFlow(pdf, canvas, pdfLayout, flow, segmentGapMm);
    capturedAny = true;
  }

  if (!capturedAny) {
    throw new Error("PDF export produced no content");
  }

  pdf.save(`${safePdfFileBase(fileNameBase)}.pdf`);
}
