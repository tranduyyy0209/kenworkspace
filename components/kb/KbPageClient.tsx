"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  FilePenLine,
  FilePlus2,
  FileText,
  GripVertical,
  Loader2,
  MessageSquareQuote,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { RichTextEditor } from "@/components/RichTextEditor";
import { authFetch } from "@/lib/auth-context";
import type { KbAskSource, KbDocument, KbDocumentSummary } from "@/lib/kb-documents";
import { KbAskPanel, type KbChatMessage } from "@/components/kb/KbAskPanel";
import { KbCallScriptPanel } from "@/components/kb/KbCallScriptPanel";
import { KB_ACCEPT, kbConvertFile, kbFileKind, type KbConvertProgress } from "@/lib/kb-file-convert";

function formatDate(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const j = (await res.json()) as { error?: string };
    return j.error || fallback;
  } catch {
    return fallback;
  }
}

function toSummary(d: KbDocument): KbDocumentSummary {
  const { html: _html, ...summary } = d;
  void _html;
  return summary;
}

const BTN =
  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIMARY = `${BTN} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`;
const BTN_GHOST = `${BTN} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const BTN_DANGER = `${BTN} border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40`;
const INPUT =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-500";
const ICON_BTN =
  "rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-zinc-700 dark:hover:text-zinc-200";

type UploadTarget = { mode: "create" } | { mode: "replace"; doc: KbDocument };
type SavedDoc = KbDocument & { indexWarning?: string | null };

const HIGHLIGHT_NAME = "kb-source";
/** Passage cited by the AI answer. Here and not in globals.css: Turbopack cannot read ::highlight(). */
const HIGHLIGHT_CSS = `::highlight(${HIGHLIGHT_NAME}){background-color:rgb(253 224 71/.7);color:inherit}.dark ::highlight(${HIGHLIGHT_NAME}){background-color:rgb(161 98 7/.7)}`;
/** `source_note` of documents written by hand in the app (vs converted from a file). */
const KB_MANUAL_NOTE = "Soạn tay";
const CHAT_STORAGE_KEY = "kb-ask-chat-v1";

function loadSavedChat(): KbChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as KbChatMessage[]) : [];
    return Array.isArray(list) ? list.filter((m) => !(m.role === "assistant" && m.streaming)) : [];
  } catch {
    return [];
  }
}

/** Find `needle` (whitespace-insensitive) in the container's text and return a DOM Range for it. */
function findTextRange(root: HTMLElement, needle: string): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number }[] = [];
  let full = "";
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push({ node: n as Text, start: full.length });
    full += (n as Text).data;
  }
  // Collapse whitespace in both, keeping a map back to original offsets.
  const map: number[] = [];
  let norm = "";
  let prevSpace = false;
  for (let i = 0; i < full.length; i++) {
    const ch = full[i];
    const space = /\s/.test(ch);
    if (space && prevSpace) continue;
    map.push(i);
    norm += space ? " " : ch.toLowerCase();
    prevSpace = space;
  }
  const target = needle.replace(/\s+/g, " ").trim().toLowerCase();
  if (!target) return null;
  const at = norm.indexOf(target);
  if (at < 0) return null;
  const startAbs = map[at];
  const endAbs = map[at + target.length - 1] + 1;
  const locate = (abs: number) => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].start <= abs) return { node: nodes[i].node, offset: Math.min(abs - nodes[i].start, nodes[i].node.data.length) };
    }
    return null;
  };
  const a = locate(startAbs);
  const b = locate(endAbs);
  if (!a || !b) return null;
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  return range;
}

/** Candidate snippets from a source chunk, longest first (table rows / list markers don't exist verbatim in the DOM). */
function snippetCandidates(content: string): string[] {
  const lines = content
    .split("\n")
    .map((l) => l.replace(/^\s*-\s+/, "").trim())
    .filter((l) => l.length >= 8);
  const out: string[] = [];
  for (const l of lines.slice(0, 3)) {
    const cell = l.split(" | ")[0];
    out.push(l.slice(0, 200), cell.slice(0, 120), cell.slice(0, 40));
  }
  return out.filter(Boolean);
}

export function KbPageClient() {
  const [docs, setDocs] = useState<KbDocumentSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [doc, setDoc] = useState<KbDocument | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadTarget, setUploadTarget] = useState<UploadTarget | null>(null);

  // AI Q&A
  const [chat, setChat] = useState<KbChatMessage[]>(loadSavedChat);
  const [askOpenMobile, setAskOpenMobile] = useState(false);
  const [highlight, setHighlight] = useState<{ docId: string; content: string } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  /** Loaded documents by id, so reopening a doc / cited source is instant. */
  const docCache = useRef(new Map<string, KbDocument>());
  const docInflight = useRef(new Map<string, Promise<KbDocument | string>>());
  /** Returns the document, or an error message. Dedupes concurrent requests (prefetch + click). */
  const fetchDoc = useCallback((id: string): Promise<KbDocument | string> => {
    const cached = docCache.current.get(id);
    if (cached) return Promise.resolve(cached);
    const pending = docInflight.current.get(id);
    if (pending) return pending;
    const p = (async () => {
      try {
        const res = await authFetch(`/api/kb/${id}`);
        if (!res.ok) return await readError(res, "Không tải được tài liệu.");
        const d = (await res.json()) as KbDocument;
        docCache.current.set(d.id, d);
        return d;
      } catch {
        return "Mất kết nối, thử lại.";
      } finally {
        docInflight.current.delete(id);
      }
    })();
    docInflight.current.set(id, p);
    return p;
  }, []);

  // Drag-to-reorder
  const [dragId, setDragId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Document list can be collapsed to a thin rail so the middle column gets the space (remembered).
  const [listCollapsed, setListCollapsed] = useState(() => {
    try {
      return localStorage.getItem("kb-list-collapsed") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("kb-list-collapsed", listCollapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [listCollapsed]);

  // Call script panel (toggle with K). While it is open it is the first (left) column and the
  // document list shrinks to the rail on the right, unless reopened for this session of the script.
  const [scriptOpen, setScriptOpen] = useState(false);
  const [listDuringScript, setListDuringScript] = useState(false);
  useEffect(() => {
    if (!scriptOpen) setListDuringScript(false);
  }, [scriptOpen]);
  const listHidden = scriptOpen ? !listDuringScript : listCollapsed;
  const setListHidden = (hide: boolean) => (scriptOpen ? setListDuringScript(!hide) : setListCollapsed(hide));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "k" && e.key !== "K") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      setScriptOpen((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // New hand-written document (one policy per document)
  const [composing, setComposing] = useState(false);
  const [composeTitle, setComposeTitle] = useState("");
  const [composeDate, setComposeDate] = useState("");
  const [composeHtml, setComposeHtml] = useState("");
  const [composeSaving, setComposeSaving] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);

  // Edit mode
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [draftHtml, setDraftHtml] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadList = useCallback(async () => {
    setListError(null);
    const res = await authFetch("/api/kb");
    if (!res.ok) {
      setListError(await readError(res, "Không tải được danh sách."));
      setDocs([]);
      return;
    }
    setDocs((await res.json()) as KbDocumentSummary[]);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setDocError(null);
    if (!selectedId) {
      setDoc(null);
      return;
    }
    if (doc?.id === selectedId) return;
    const cached = docCache.current.get(selectedId);
    if (cached) {
      setDoc(cached);
      setDocLoading(false);
      return;
    }
    let cancelled = false;
    setDocLoading(true);
    void (async () => {
      const out = await fetchDoc(selectedId);
      if (cancelled) return;
      if (typeof out === "string") {
        setDocError(out);
        setDoc(null);
      } else {
        setDoc(out);
      }
      setDocLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only refetch when the selection changes
  }, [selectedId]);

  // Keep the cache in sync with edits / uploads.
  useEffect(() => {
    if (doc) docCache.current.set(doc.id, doc);
  }, [doc]);

  // Keep the conversation across reloads (finished messages only).
  useEffect(() => {
    if (chat.some((m) => m.role === "assistant" && m.streaming)) return;
    try {
      if (chat.length) localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chat.slice(-40)));
      else localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      /* storage full / disabled */
    }
  }, [chat]);

  // Prefetch documents cited in the latest answer so clicking a source opens instantly.
  useEffect(() => {
    const last = chat[chat.length - 1];
    if (!last || last.role !== "assistant") return;
    const ids = new Set(last.sources.filter((x) => x.cited).map((x) => x.docId));
    for (const id of ids) void fetchDoc(id);
  }, [chat, fetchDoc]);

  // Scroll to + highlight the cited passage once the document is rendered.
  useEffect(() => {
    if (!highlight || !doc || doc.id !== highlight.docId || editing) return;
    const timer = window.setTimeout(() => {
      const root = contentRef.current;
      if (!root) return;
      let range: Range | null = null;
      for (const c of snippetCandidates(highlight.content)) {
        range = findTextRange(root, c);
        if (range) break;
      }
      if (!range) return;
      const highlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
      const HighlightCtor = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
      if (highlights && HighlightCtor) {
        highlights.set(HIGHLIGHT_NAME, new HighlightCtor(range));
      }
      const el = range.startContainer.parentElement;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlight, doc, editing]);

  useEffect(() => {
    if (highlight) return;
    (CSS as unknown as { highlights?: Map<string, unknown> }).highlights?.delete(HIGHLIGHT_NAME);
  }, [highlight]);

  const openSource = (s: KbAskSource) => {
    setComposing(false);
    setHighlight({ docId: s.docId, content: s.content });
    setSelectedId(s.docId);
  };

  const startCompose = () => {
    setComposeTitle("");
    setComposeDate("");
    setComposeHtml("");
    setComposeError(null);
    setHighlight(null);
    setSelectedId(null);
    setAskOpenMobile(false);
    setComposing(true);
  };

  const saveCompose = async () => {
    const title = composeTitle.trim();
    const text = composeHtml.replace(/<[^>]+>/g, "").trim();
    if (!title || !text) {
      setComposeError(!title ? "Nhập tên tài liệu." : "Nội dung đang trống.");
      return;
    }
    setComposeSaving(true);
    setComposeError(null);
    try {
      const res = await authFetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, html: composeHtml, policyDate: composeDate || null, sourceNote: KB_MANUAL_NOTE }),
      });
      if (!res.ok) {
        setComposeError(await readError(res, "Không lưu được tài liệu."));
        return;
      }
      const { indexWarning, ...d } = (await res.json()) as SavedDoc;
      upsertSummary(d);
      setDoc(d);
      setSelectedId(d.id);
      setComposing(false);
      setNotice(indexWarning || "Đã lưu. AI có thể tra tài liệu này ngay.");
    } catch {
      setComposeError("Mất kết nối, thử lại.");
    } finally {
      setComposeSaving(false);
    }
  };

  const backToAsk = () => {
    setSelectedId(null);
    setHighlight(null);
    setAskOpenMobile(true);
  };

  const searching = query.trim().length > 0;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!docs) return [];
    if (!q) return docs;
    return docs.filter((d) => d.title.toLowerCase().includes(q));
  }, [docs, query]);

  /** Update in place (keeps manual position); append if new. */
  const upsertSummary = (d: KbDocument) => {
    const s = toSummary(d);
    setDocs((prev) => {
      const list = prev ?? [];
      return list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s];
    });
  };

  const persistOrder = async (next: KbDocumentSummary[], prev: KbDocumentSummary[]) => {
    setOrderError(null);
    const res = await authFetch("/api/kb/order", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: next.map((d) => d.id) }),
    });
    if (!res.ok) {
      setOrderError(await readError(res, "Không lưu được thứ tự."));
      setDocs(prev);
    }
  };

  const moveDoc = (id: string, toIndex: number) => {
    if (!docs) return;
    const from = docs.findIndex((d) => d.id === id);
    if (from < 0 || toIndex < 0 || toIndex >= docs.length || from === toIndex) return;
    const next = [...docs];
    const [item] = next.splice(from, 1);
    next.splice(toIndex, 0, item);
    const prev = docs;
    setDocs(next);
    void persistOrder(next, prev);
  };

  /** ⭐ toggle: the AI reads starred documents first. Optimistic, rolled back on error. */
  const toggleStar = async (d: KbDocumentSummary) => {
    const on = !d.isPriority;
    const apply = (v: boolean) => {
      setDocs((prev) => (prev ?? []).map((x) => (x.id === d.id ? { ...x, isPriority: v } : x)));
      setDoc((cur) => (cur && cur.id === d.id ? { ...cur, isPriority: v } : cur));
    };
    apply(on);
    setOrderError(null);
    const res = await authFetch(`/api/kb/${d.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPriority: on }),
    });
    if (!res.ok) {
      apply(!on);
      setOrderError(await readError(res, "Không lưu được dấu ⭐."));
    }
  };

  const startEdit = () => {
    if (!doc) return;
    setDraftTitle(doc.title);
    setDraftDate(doc.policyDate ?? "");
    setDraftHtml(doc.html);
    setEditing(true);
    setNotice(null);
  };

  const saveEdit = async () => {
    if (!doc || !draftTitle.trim()) return;
    setSaving(true);
    const res = await authFetch(`/api/kb/${doc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: draftTitle.trim(),
        policyDate: draftDate || null,
        html: draftHtml,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setDocError(await readError(res, "Không lưu được."));
      return;
    }
    const { indexWarning, ...updated } = (await res.json()) as SavedDoc;
    setDoc(updated);
    upsertSummary(updated);
    setEditing(false);
    setNotice(indexWarning || "Đã lưu thay đổi.");
  };

  const deleteDoc = async () => {
    if (!doc) return;
    setSaving(true);
    const res = await authFetch(`/api/kb/${doc.id}`, { method: "DELETE" });
    setSaving(false);
    if (!res.ok) {
      setDocError(await readError(res, "Không xoá được."));
      return;
    }
    docCache.current.delete(doc.id);
    setDocs((prev) => (prev ?? []).filter((x) => x.id !== doc.id));
    setSelectedId(null);
    setDoc(null);
    setConfirmDelete(false);
  };

  const onUploaded = (saved: SavedDoc, warnings: string[], usedAi: boolean) => {
    const { indexWarning, ...d } = saved;
    if (indexWarning) warnings.push(indexWarning);
    setHighlight(null);
    upsertSummary(d);
    setDoc(d);
    setSelectedId(d.id);
    setUploadTarget(null);
    const base = usedAi
      ? "Đã chuyển xong. Bố cục do AI dựng lại từ PDF: hãy đối chiếu bản gốc, nhất là số liệu, phí, hạn mức."
      : "Đã chuyển xong.";
    setNotice(`${base}${warnings.length ? ` Lưu ý: ${warnings.join(", ")}.` : ""}`);
  };

  const showDetailOnMobile = selectedId !== null || askOpenMobile || composing;

  return (
    <div
      className={`mx-auto flex w-full flex-1 gap-0 md:gap-6 md:px-6 md:py-6 ${scriptOpen ? "max-w-[100rem]" : "max-w-7xl"}`}
    >
      <style>{HIGHLIGHT_CSS}</style>
      {/* Sidebar list */}
      <aside
        className={`${showDetailOnMobile ? "hidden" : "flex"} ${listHidden ? "md:hidden" : "md:flex"} ${scriptOpen ? "lg:order-2" : ""} w-full flex-col gap-3 p-4 md:w-80 md:shrink-0 md:p-0`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              aria-label="Thu gọn danh sách"
              title="Thu gọn danh sách"
              className="hidden rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 md:inline-flex dark:hover:bg-zinc-800"
              onClick={() => setListHidden(true)}
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden />
            </button>
            <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Tài liệu nghiệp vụ</h1>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button type="button" className={BTN_GHOST} onClick={startCompose} title="Tự soạn 1 policy / thông tin bổ sung">
              <FilePenLine className="h-4 w-4" aria-hidden />
              Soạn tay
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => setUploadTarget({ mode: "create" })}>
              <FilePlus2 className="h-4 w-4" aria-hidden />
              Tải lên
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setComposing(false);
            setSelectedId(null);
            setHighlight(null);
            setAskOpenMobile(true);
          }}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
            selectedId === null && !composing
              ? "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-100"
              : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <Sparkles className="h-4 w-4 text-sky-600" aria-hidden />
          Hỏi tài liệu (AI)
        </button>
        <button
          type="button"
          onClick={() => setScriptOpen((v) => !v)}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
            scriptOpen
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
              : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <MessageSquareQuote className="h-4 w-4 text-emerald-600" aria-hidden />
          Kịch bản cuộc gọi
          <kbd className="ml-auto rounded border border-zinc-200 px-1.5 text-[10px] font-medium text-zinc-400 dark:border-zinc-700">K</kbd>
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input
            className={`${INPUT} pl-9`}
            placeholder="Lọc theo tên tài liệu…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {listError ? <p className="text-sm text-red-600 dark:text-red-400">{listError}</p> : null}
        {orderError ? <p className="text-sm text-red-600 dark:text-red-400">{orderError}</p> : null}
        {docs === null ? (
          <div className="flex justify-center py-8 text-zinc-400">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {docs.length === 0 ? "Chưa có tài liệu. Bấm “Tải lên” để thêm file PDF hoặc Word." : "Không có tài liệu khớp."}
          </p>
        ) : (
          <>
            {!searching && docs.length > 1 ? (
              <p className="text-xs text-zinc-400">Kéo ⋮⋮ hoặc bấm ▲▼ để sắp xếp.</p>
            ) : null}
            <ul className="flex flex-col gap-1">
              {filtered.map((d) => {
                const index = docs.findIndex((x) => x.id === d.id);
                return (
                  <li
                    key={d.id}
                    draggable={!searching}
                    onDragStart={(e) => {
                      setDragId(d.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (!dragId || dragId === d.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragId) moveDoc(dragId, index);
                      setDragId(null);
                    }}
                    onDragEnd={() => setDragId(null)}
                    className={`group flex items-center rounded-lg transition ${
                      d.id === selectedId ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                    } ${dragId === d.id ? "opacity-40" : ""}`}
                  >
                    {!searching ? (
                      <GripVertical
                        className="ml-1 h-4 w-4 shrink-0 cursor-grab text-zinc-300 active:cursor-grabbing dark:text-zinc-600"
                        aria-hidden
                      />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setComposing(false);
                        setHighlight(null);
                        setSelectedId(d.id);
                      }}
                      className="flex min-w-0 flex-1 items-start gap-2 px-2 py-2 text-left"
                    >
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{d.title}</span>
                        <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          Policy: {formatDate(d.policyDate)}
                          {d.sourceNote === KB_MANUAL_NOTE ? (
                            <span className="rounded bg-emerald-50 px-1.5 py-px text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                              Soạn tay
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleStar(d)}
                      aria-pressed={d.isPriority}
                      aria-label={d.isPriority ? `Bỏ ưu tiên “${d.title}”` : `Đánh dấu ưu tiên “${d.title}”`}
                      title={d.isPriority ? "Ưu tiên khi hỏi AI — bấm để bỏ" : "Đánh dấu ưu tiên khi hỏi AI"}
                      className={`shrink-0 rounded p-1 transition ${
                        d.isPriority
                          ? "text-amber-500 hover:text-amber-600"
                          : "text-zinc-300 opacity-0 hover:text-amber-500 focus-visible:opacity-100 group-hover:opacity-100 dark:text-zinc-600"
                      }`}
                    >
                      <Star className="h-4 w-4" fill={d.isPriority ? "currentColor" : "none"} aria-hidden />
                    </button>
                    {!searching ? (
                      <span className="mr-1 flex flex-col">
                        <button
                          type="button"
                          className={ICON_BTN}
                          aria-label={`Đưa “${d.title}” lên`}
                          disabled={index === 0}
                          onClick={() => moveDoc(d.id, index - 1)}
                        >
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={ICON_BTN}
                          aria-label={`Đưa “${d.title}” xuống`}
                          disabled={index === docs.length - 1}
                          onClick={() => moveDoc(d.id, index + 1)}
                        >
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </aside>

      {/* Collapsed list: thin rail with the main actions */}
      {listHidden ? (
        <nav
          className={`hidden shrink-0 flex-col items-center gap-1.5 self-start md:sticky md:top-4 md:flex ${scriptOpen ? "lg:order-last" : ""}`}
          aria-label="Tài liệu"
        >
          {[
            { label: "Mở danh sách tài liệu", icon: PanelLeftOpen, onClick: () => setListHidden(false), active: false },
            {
              label: "Hỏi tài liệu (AI)",
              icon: Sparkles,
              onClick: () => {
                setComposing(false);
                setSelectedId(null);
                setHighlight(null);
              },
              active: selectedId === null && !composing,
            },
            {
              label: "Kịch bản cuộc gọi",
              hint: "K",
              icon: MessageSquareQuote,
              onClick: () => setScriptOpen((v) => !v),
              active: scriptOpen,
            },
            { label: "Soạn tay", icon: FilePenLine, onClick: startCompose, active: composing },
            { label: "Tải lên PDF / Word", icon: FilePlus2, onClick: () => setUploadTarget({ mode: "create" }), active: false },
          ].map(({ label, hint, icon: Icon, onClick, active }: { label: string; hint?: string; icon: typeof Sparkles; onClick: () => void; active: boolean }) => (
            <div key={label} className="group relative">
              <button
                type="button"
                aria-label={label}
                onClick={onClick}
                className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                  active
                    ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-200"
                    : "border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
              </button>
              {/* Instant tooltip (native title is slow and tiny). */}
              <span
                role="tooltip"
                className={`pointer-events-none absolute top-1/2 z-50 flex ${scriptOpen ? "right-full mr-2" : "left-full ml-2"} -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100 dark:bg-zinc-100 dark:text-zinc-900`}
              >
                {label}
                {hint ? (
                  <kbd className="rounded border border-white/30 px-1 text-[10px] dark:border-zinc-900/30">{hint}</kbd>
                ) : null}
              </span>
            </div>
          ))}
        </nav>
      ) : null}

      {/* Detail */}
      <section
        className={`${showDetailOnMobile ? "flex" : "hidden md:flex"} ${scriptOpen ? "lg:order-3" : ""} min-w-0 flex-1 flex-col gap-4 p-4 md:p-0`}
      >
        {composing ? (
          <>
            <button
              type="button"
              className="inline-flex items-center gap-1 self-start text-sm text-zinc-500 md:hidden"
              onClick={() => setComposing(false)}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Danh sách
            </button>
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">Soạn tài liệu mới</h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Mỗi tài liệu nên là 1 policy / 1 nhóm thông tin bổ sung. Dán từ Google Docs hoặc trang web vẫn giữ tiêu đề,
                gạch đầu dòng, bảng. Đặt tiêu đề rõ cho từng mục để AI tra đúng hơn.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex-1 text-xs font-medium text-zinc-500">
                Tên tài liệu
                <input
                  className={`${INPUT} mt-1`}
                  value={composeTitle}
                  placeholder="VD: Policy phí rút tiền mặt thẻ tín dụng 12/2026"
                  autoFocus
                  onChange={(e) => setComposeTitle(e.target.value)}
                />
              </label>
              <label className="text-xs font-medium text-zinc-500">
                Ngày policy
                <input
                  type="date"
                  className={`${INPUT} mt-1`}
                  value={composeDate}
                  onChange={(e) => setComposeDate(e.target.value)}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={BTN_PRIMARY}
                disabled={composeSaving || !composeTitle.trim()}
                onClick={() => void saveCompose()}
              >
                {composeSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                Lưu
              </button>
              <button type="button" className={BTN_GHOST} disabled={composeSaving} onClick={() => setComposing(false)}>
                Huỷ
              </button>
            </div>
            {composeError ? <p className="text-sm text-red-600 dark:text-red-400">{composeError}</p> : null}
            <div className="kb-doc-content rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <RichTextEditor
                value={composeHtml}
                onChange={setComposeHtml}
                placeholder="Gõ hoặc dán nội dung policy…"
                minHeightClassName="min-h-[40vh]"
              />
            </div>
          </>
        ) : !selectedId ? (
          <>
            <button
              type="button"
              className="inline-flex items-center gap-1 self-start text-sm text-zinc-500 md:hidden"
              onClick={() => setAskOpenMobile(false)}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Danh sách
            </button>
            <KbAskPanel messages={chat} setMessages={setChat} onOpenSource={openSource} />
          </>
        ) : docLoading ? (
          <div className="flex flex-1 items-center justify-center text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin" aria-hidden />
          </div>
        ) : !doc ? (
          <p className="text-sm text-red-600 dark:text-red-400">{docError ?? "Không tìm thấy tài liệu."}</p>
        ) : (
          <>
            <button
              type="button"
              className="inline-flex items-center gap-1 self-start text-sm text-zinc-500 md:hidden"
              onClick={() => {
                setSelectedId(null);
                setHighlight(null);
                setAskOpenMobile(false);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Danh sách
            </button>
            {highlight?.docId === doc.id && chat.length ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 self-start text-sm font-medium text-sky-700 hover:underline dark:text-sky-300"
                onClick={backToAsk}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden /> Quay lại cuộc hỏi
              </button>
            ) : null}

            {editing ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="flex-1 text-xs font-medium text-zinc-500">
                  Tên tài liệu
                  <input className={`${INPUT} mt-1`} value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
                </label>
                <label className="text-xs font-medium text-zinc-500">
                  Ngày policy
                  <input
                    type="date"
                    className={`${INPUT} mt-1`}
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                  />
                </label>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">{doc.title}</h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Ngày policy: <span className="font-medium text-zinc-700 dark:text-zinc-200">{formatDate(doc.policyDate)}</span>
                  {" · "}Sửa lần cuối: {formatDateTime(doc.updatedAt)}
                  {doc.sourceNote ? ` · Nguồn: ${doc.sourceNote}` : ""}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {editing ? (
                <>
                  <button type="button" className={BTN_PRIMARY} disabled={saving || !draftTitle.trim()} onClick={() => void saveEdit()}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                    Lưu
                  </button>
                  <button type="button" className={BTN_GHOST} disabled={saving} onClick={() => setEditing(false)}>
                    Huỷ
                  </button>
                </>
              ) : confirmDelete ? (
                <>
                  <span className="self-center text-sm text-red-700 dark:text-red-300">Xoá vĩnh viễn tài liệu này?</span>
                  <button type="button" className={BTN_DANGER} disabled={saving} onClick={() => void deleteDoc()}>
                    Xoá
                  </button>
                  <button type="button" className={BTN_GHOST} onClick={() => setConfirmDelete(false)}>
                    Không
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={BTN_GHOST} onClick={startEdit}>
                    <Pencil className="h-4 w-4" aria-hidden /> Sửa
                  </button>
                  <button type="button" className={BTN_GHOST} onClick={() => setUploadTarget({ mode: "replace", doc })}>
                    <RefreshCw className="h-4 w-4" aria-hidden /> Thay bản mới
                  </button>
                  <button type="button" className={BTN_DANGER} onClick={() => setConfirmDelete(true)}>
                    <Trash2 className="h-4 w-4" aria-hidden /> Xoá
                  </button>
                </>
              )}
            </div>

            {notice ? (
              <div className="flex items-start justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <span>{notice}</span>
                <button type="button" aria-label="Đóng" onClick={() => setNotice(null)}>
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : null}
            {docError ? <p className="text-sm text-red-600 dark:text-red-400">{docError}</p> : null}

            <div
              ref={contentRef}
              className="kb-doc-content rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <RichTextEditor
                key={`${doc.id}-${editing ? "edit" : "view"}-${doc.updatedAt}`}
                value={editing ? draftHtml : doc.html}
                onChange={setDraftHtml}
                readOnly={!editing}
                placeholder="Nội dung tài liệu…"
                minHeightClassName="min-h-[40vh]"
              />
            </div>
          </>
        )}
      </section>

      {scriptOpen ? <KbCallScriptPanel onClose={() => setScriptOpen(false)} className="lg:order-1" /> : null}

      {uploadTarget ? (
        <KbUploadModal target={uploadTarget} onClose={() => setUploadTarget(null)} onDone={onUploaded} />
      ) : null}
    </div>
  );
}

function KbUploadModal({
  target,
  onClose,
  onDone,
}: {
  target: UploadTarget;
  onClose: () => void;
  onDone: (doc: SavedDoc, warnings: string[], usedAi: boolean) => void;
}) {
  const replacing = target.mode === "replace";
  const [title, setTitle] = useState(replacing ? target.doc.title : "");
  // Replacing keeps the current policy date unless the user picks a new one.
  const [policyDate, setPolicyDate] = useState(replacing ? (target.doc.policyDate ?? "") : "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<KbConvertProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!kbFileKind(f)) {
      setError("Chỉ nhận file PDF hoặc Word (.docx).");
      return;
    }
    setError(null);
    setFile(f);
    if (!replacing && !title.trim()) setTitle(f.name.replace(/\.[^.]+$/, ""));
  };

  const run = async () => {
    if (!file || !title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const out = await kbConvertFile(file, setProgress, () => cancelledRef.current);
      if (cancelledRef.current) return;
      if (!out.html.trim()) throw new Error("Không lấy được nội dung nào từ file.");

      const kind = kbFileKind(file);
      const sourceNote = (kind === "pdf" ? `${file.name} (${out.pages} trang)` : file.name).slice(0, 300);
      const payload = JSON.stringify({ title: title.trim(), html: out.html, policyDate: policyDate || null, sourceNote });
      const res = replacing
        ? await authFetch(`/api/kb/${target.doc.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: payload,
          })
        : await authFetch("/api/kb", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload });
      if (!res.ok) throw new Error(await readError(res, "Không lưu được tài liệu."));

      const warnings: string[] = [];
      if (out.failedPages) warnings.push(`${out.failedPages} trang lỗi (đã đánh dấu trong bài)`);
      if (out.truncatedPages) warnings.push(`${out.truncatedPages} trang có thể bị thiếu đoạn cuối`);
      if (out.imagesDropped) warnings.push("đã bỏ hình ảnh trong file Word vì quá nặng");
      onDone((await res.json()) as SavedDoc, warnings, kind === "pdf");
    } catch (e) {
      if (!cancelledRef.current) setError(e instanceof Error ? e.message : "Có lỗi khi xử lý file.");
    } finally {
      if (!cancelledRef.current) setBusy(false);
    }
  };

  const isPdf = file ? kbFileKind(file) === "pdf" : false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {replacing ? "Thay bằng bản policy mới" : "Tải tài liệu lên"}
          </h3>
          <button type="button" aria-label="Đóng" onClick={onClose} className="text-zinc-400 hover:text-zinc-700">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {replacing ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Nội dung hiện tại sẽ bị thay bằng nội dung của file mới.
          </p>
        ) : null}

        <label className="text-xs font-medium text-zinc-500">
          Tên tài liệu
          <input className={`${INPUT} mt-1`} value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Ngày policy / ngày cập nhật (không bắt buộc)
          <input
            type="date"
            className={`${INPUT} mt-1`}
            value={policyDate}
            disabled={busy}
            onChange={(e) => setPolicyDate(e.target.value)}
          />
        </label>

        <label
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-zinc-200 px-4 py-6 text-center text-sm text-zinc-500 hover:border-zinc-300 dark:border-zinc-700 ${busy ? "pointer-events-none opacity-50" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) pickFile(e.dataTransfer.files?.[0]);
          }}
        >
          <Upload className="h-6 w-6" aria-hidden />
          {file ? (
            <span className="font-medium text-zinc-800 dark:text-zinc-200">{file.name}</span>
          ) : (
            <span>Chọn hoặc kéo thả 1 file PDF / Word (.docx)</span>
          )}
          <span className="text-xs text-zinc-400">Word (.docx) chuyển chính xác và nhanh nhất</span>
          <input
            type="file"
            accept={KB_ACCEPT}
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>

        {progress && busy ? (
          <div className="flex flex-col gap-1">
            <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className="h-full bg-zinc-900 transition-all dark:bg-zinc-100"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
            <p className="text-xs text-zinc-500">
              {isPdf
                ? `Đã xử lý ${progress.done}/${progress.total} trang…`
                : "Đang chuyển file Word…"}
            </p>
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}

        <div className="flex justify-end gap-2">
          <button type="button" className={BTN_GHOST} onClick={onClose}>
            {busy ? "Dừng" : "Huỷ"}
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            disabled={busy || !file || !title.trim()}
            onClick={() => void run()}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {replacing ? "Chuyển & thay thế" : "Chuyển & lưu"}
          </button>
        </div>
      </div>
    </div>
  );
}
