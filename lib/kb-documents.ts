/** Shared types + helpers for the work knowledge base (`/kb`, `/api/kb`). */

export type KbDocumentSummary = {
  id: string;
  title: string;
  policyDate: string | null;
  sourceNote: string | null;
  sortOrder: number;
  /** ⭐ Starred: sent to the AI first and preferred when it covers the question. */
  isPriority: boolean;
  createdAt: string;
  updatedAt: string;
};

export type KbDocument = KbDocumentSummary & { html: string };

export type KbDocumentRow = {
  id: string;
  title: string;
  html?: string | null;
  policy_date: string | null;
  source_note: string | null;
  sort_order?: number | null;
  is_priority?: boolean | null;
  created_at: string;
  updated_at: string;
};

export const KB_SUMMARY_SELECT = "id, title, policy_date, source_note, sort_order, is_priority, created_at, updated_at";
export const KB_FULL_SELECT = `${KB_SUMMARY_SELECT}, html`;

export const KB_TITLE_MAX = 200;
export const KB_HTML_MAX = 2_000_000;

/** YYYY-MM-DD */
export const KB_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function mapKbSummary(r: KbDocumentRow): KbDocumentSummary {
  return {
    id: String(r.id),
    title: r.title ?? "",
    policyDate: r.policy_date ?? null,
    sourceNote: r.source_note ?? null,
    sortOrder: r.sort_order ?? 0,
    isPriority: Boolean(r.is_priority),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapKbDocument(r: KbDocumentRow): KbDocument {
  return { ...mapKbSummary(r), html: r.html ?? "" };
}

export function isMissingKbTableError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = err.message ?? "";
  return /kb_documents/i.test(msg) && /does not exist|schema cache/i.test(msg);
}

export const KB_MISSING_TABLE_MESSAGE =
  "Chưa có bảng kb_documents. Chạy scripts/sql/kb_documents.sql trên Supabase.";

/** Exact sentence the AI must use when the documents don't answer the question. */
export const KB_NOT_FOUND_ANSWER = "Không tìm thấy thông tin này trong tài liệu đã tải lên.";

export type KbAskSource = {
  n: number;
  docId: string;
  docTitle: string;
  policyDate: string | null;
  heading: string;
  content: string;
  /** Whether the answer cites [n]. */
  cited: boolean;
};

/** Verbatim "🔒" internal notes of a topic the answer cites (shown as-is under the answer). */
export type KbInternalNote = { docTitle: string; topic: string; lines: string[] };

export type KbAskResponse = {
  answer: string;
  sources: KbAskSource[];
  query: string;
  notFound?: boolean;
  /** Answer contained no valid citation — show a warning. */
  uncited?: boolean;
};
