/**
 * Client-side conversion of one uploaded file (PDF or Word .docx) to HTML for the work KB.
 * - .docx → `/api/kb/convert-docx` (mammoth, no AI).
 * - PDF   → per page: text layer via pdf.js → `/api/kb/convert` (AI restores headings/lists/tables).
 *           Pages without a text layer (scanned) fall back to a rendered page image.
 * pdf.js worker: `public/pdf.worker.min.mjs`.
 */
import { authFetch } from "@/lib/auth-context";

export type KbFileKind = "pdf" | "docx";

export type KbConvertProgress = { done: number; total: number };

export type KbConvertResult = {
  html: string;
  pages: number;
  failedPages: number;
  truncatedPages: number;
  imagesDropped?: boolean;
};

export const KB_ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Below this many characters a PDF page is treated as scanned (no usable text layer). */
const MIN_TEXT_CHARS = 20;
const MAX_SIDE = 2000;
/** Pages sent to the AI at the same time (each takes a few seconds). */
const PDF_PARALLEL_PAGES = 3;

let workerSrcSet = false;

export function kbFileKind(file: File): KbFileKind | null {
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") return "pdf";
  if (/\.docx$/i.test(file.name)) return "docx";
  return null;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const j = (await res.json()) as { error?: string };
    return j.error || fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function convertDocx(file: File): Promise<KbConvertResult> {
  const form = new FormData();
  form.append("file", file, file.name);
  const res = await authFetch("/api/kb/convert-docx", { method: "POST", body: form });
  if (!res.ok) throw new Error(await readError(res, "Không đọc được file Word."));
  const j = (await res.json()) as { html: string; imagesDropped?: boolean };
  return { html: j.html, pages: 1, failedPages: 0, truncatedPages: 0, imagesDropped: j.imagesDropped };
}

async function convertPdfPage(body: { text?: string; image?: string }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await authFetch("/api/kb/convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return (await res.json()) as { html: string; truncated?: boolean };
    if (res.status === 401 || res.status === 403) {
      throw new Error(await readError(res, "Không có quyền dùng AI."));
    }
  }
  return null;
}

async function convertPdf(
  file: File,
  onProgress: (p: KbConvertProgress) => void,
  isCancelled: () => boolean,
): Promise<KbConvertResult> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
  if (!workerSrcSet) {
    GlobalWorkerOptions.workerSrc = `${window.location.origin}/pdf.worker.min.mjs`;
    workerSrcSet = true;
  }
  const pdf = await getDocument({ data: await file.arrayBuffer() }).promise;
  const total = pdf.numPages;
  const parts: string[] = new Array(total).fill("");
  let failedPages = 0;
  let truncatedPages = 0;
  let done = 0;
  let next = 1;
  let failed = false;

  /** Read one page locally (text layer, or a rendered image for scanned pages). */
  const readPage = async (p: number): Promise<{ text?: string; image?: string }> => {
    const page = await pdf.getPage(p);
    try {
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items as Array<{ str?: string; hasEOL?: boolean }>) {
        if (typeof item.str === "string") text += item.str;
        if (item.hasEOL) text += "\n";
      }
      text = text.trim();
      if (text.replace(/\s/g, "").length >= MIN_TEXT_CHARS) return { text };
      // Scanned page: render to JPEG and let the model read it.
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(base.width, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas không khả dụng");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      return { image: canvas.toDataURL("image/jpeg", 0.85) };
    } finally {
      page.cleanup();
    }
  };

  // Pages are independent: convert a few at a time, keep the original order in `parts`.
  const worker = async () => {
    for (;;) {
      if (isCancelled()) throw new Error("Đã dừng.");
      if (failed) return;
      const p = next++;
      if (p > total) return;
      const out = await convertPdfPage(await readPage(p));
      if (!out) {
        failedPages++;
        parts[p - 1] =
          `<p><strong>[Lỗi: không xử lý được trang ${p} của ${escapeHtml(file.name)}, cần nhập tay]</strong></p>`;
      } else {
        if (out.truncated) truncatedPages++;
        parts[p - 1] = out.html.trim();
      }
      done++;
      onProgress({ done, total });
    }
  };
  try {
    onProgress({ done: 0, total });
    // If one worker throws (no AI access, cancelled), stop the others from starting new pages.
    await Promise.all(
      Array.from({ length: Math.min(PDF_PARALLEL_PAGES, total) }, () =>
        worker().catch((e) => {
          failed = true;
          throw e;
        }),
      ),
    );
  } finally {
    await pdf.destroy();
  }
  return { html: parts.filter(Boolean).join("\n"), pages: total, failedPages, truncatedPages };

}

export async function kbConvertFile(
  file: File,
  onProgress: (p: KbConvertProgress) => void,
  isCancelled: () => boolean,
): Promise<KbConvertResult> {
  const kind = kbFileKind(file);
  if (kind === "docx") {
    onProgress({ done: 0, total: 1 });
    const r = await convertDocx(file);
    onProgress({ done: 1, total: 1 });
    return r;
  }
  if (kind === "pdf") return convertPdf(file, onProgress, isCancelled);
  throw new Error("Chỉ nhận file PDF hoặc Word (.docx).");
}
