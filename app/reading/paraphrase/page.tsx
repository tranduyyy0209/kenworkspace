"use client";

import { useEffect, useRef, useState } from "react";
import {
  Trash2, ArrowLeft, ExternalLink, BookOpen, Plus, X,
  ChevronDown, ChevronLeft, ChevronRight, FileText, Layers,
} from "lucide-react";
import Link from "next/link";

// ── Types ──────────────────────────────────────────────────────────────────

type ParaEntry  = { id: string; phrase1: string; phrase2: string; note: string };
type NoteEntry  = { id: string; questionNumber?: number; text: string };

type StoredGroup<E> = { setId: string; testId: string; part: number; entries: E[] };
type ParaGroup  = StoredGroup<ParaEntry>;
type NoteGroup  = StoredGroup<NoteEntry>;

type EditField  = "phrase1" | "phrase2" | "note" | "text";
type EditState  = { entryId: string; field: EditField; value: string } | null;

type View = "para" | "notes";

// ── Storage keys ───────────────────────────────────────────────────────────

const PARA_PREFIX  = "reading-para-notes-v1:";
const NOTE_PREFIX  = "reading-test-notes-v1:";
const PAGE_SIZE    = 6;

// ── Storage helpers ────────────────────────────────────────────────────────

function loadGroups<E>(prefix: string): StoredGroup<E>[] {
  const groups: StoredGroup<E>[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const rest  = key.slice(prefix.length);
      const parts = rest.split(":");
      if (parts.length !== 3) continue;
      const [setId, testId, partStr] = parts;
      const part = parseInt(partStr, 10);
      const raw  = localStorage.getItem(key);
      if (!raw) continue;
      const entries = JSON.parse(raw) as E[];
      if (Array.isArray(entries) && entries.length > 0)
        groups.push({ setId, testId, part, entries });
    }
  } catch {}
  return groups.sort((a, b) =>
    `${a.setId}${a.testId}${a.part}`.localeCompare(`${b.setId}${b.testId}${b.part}`),
  );
}

function deleteItem(prefix: string, setId: string, testId: string, part: number, id: string) {
  const key = `${prefix}${setId}:${testId}:${part}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const entries = (JSON.parse(raw) as { id: string }[]).filter((e) => e.id !== id);
    if (entries.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(entries));
  } catch {}
}

function updateItem<E extends { id: string }>(
  prefix: string, setId: string, testId: string, part: number,
  id: string, patch: Partial<E>,
) {
  const key = `${prefix}${setId}:${testId}:${part}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const entries = (JSON.parse(raw) as E[]).map((e) => e.id === id ? { ...e, ...patch } : e);
    localStorage.setItem(key, JSON.stringify(entries));
  } catch {}
}

function addItem<E>(prefix: string, setId: string, testId: string, part: number, entry: E) {
  const key = `${prefix}${setId}:${testId}:${part}`;
  try {
    const raw = localStorage.getItem(key);
    const entries: E[] = raw ? (JSON.parse(raw) as E[]) : [];
    entries.push(entry);
    localStorage.setItem(key, JSON.stringify(entries));
  } catch {}
}

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// ── Labels ─────────────────────────────────────────────────────────────────

function testLabel(setId: string, testId: string) {
  const set  = setId.replace("cambridge-", "C").replace(/-/g, " ");
  const test = testId.replace("test-", "T");
  return `${set} ${test}`.toUpperCase();
}

function groupKey(g: { setId: string; testId: string; part: number }) {
  return `${g.setId}:${g.testId}:${g.part}`;
}

// ── Add-modal state ────────────────────────────────────────────────────────

type AddModal = {
  open: boolean;
  view: View;
  groupKey: string;
  newSetId: string;
  newTestId: string;
  newPart: string;
  // para
  phrase1: string;
  phrase2: string;
  paraNote: string;
  // note
  questionNumber: string;
  noteText: string;
};

const emptyModal = (v: View = "para"): AddModal => ({
  open: false, view: v,
  groupKey: "",
  newSetId: "cambridge-10", newTestId: "test-1", newPart: "1",
  phrase1: "", phrase2: "", paraNote: "",
  questionNumber: "", noteText: "",
});

// ── Shared sub-components ──────────────────────────────────────────────────

function GroupHeader<E>({
  group, isOpen, onToggle,
}: { group: StoredGroup<E>; isOpen: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2 px-4 py-3.5">
      <button
        type="button"
        onClick={onToggle}
        className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
        aria-label={isOpen ? "Collapse" : "Expand"}
      >
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>
      <Link
        href={`/reading/${group.setId}/${group.testId}?part=${group.part}`}
        className="group flex flex-1 items-center gap-2 text-base font-semibold text-zinc-800 transition hover:text-sky-600 dark:text-zinc-200 dark:hover:text-sky-400"
      >
        {testLabel(group.setId, group.testId)}
        <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">Part {group.part}</span>
        <ExternalLink className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
      </Link>
      <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
        {group.entries.length}
      </span>
    </div>
  );
}

function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="mt-6 flex items-center justify-between">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, page - 1))}
        disabled={page === 0}
        className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
      >
        <ChevronLeft className="h-4 w-4" /> Prev
      </button>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i} type="button" onClick={() => onChange(i)}
            className={`h-8 w-8 rounded-lg text-sm font-medium transition ${
              i === page
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
            }`}
          >{i + 1}</button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange(Math.min(total - 1, page + 1))}
        disabled={page >= total - 1}
        className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
      >
        Next <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function ParaphraseNotesPage() {
  const [view,       setView]       = useState<View>("para");
  const [paraGroups, setParaGroups] = useState<ParaGroup[]>([]);
  const [noteGroups, setNoteGroups] = useState<NoteGroup[]>([]);
  const [editing,    setEditing]    = useState<EditState>(null);
  const [modal,      setModal]      = useState<AddModal>(emptyModal());
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [paraPage,   setParaPage]   = useState(0);
  const [notePage,   setNotePage]   = useState(0);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  const reloadPara = () => {
    const g = loadGroups<ParaEntry>(PARA_PREFIX);
    setParaGroups(g);
    setOpenGroups((prev) => {
      const next = new Set(prev);
      g.forEach((x) => next.add(groupKey(x)));
      return next;
    });
  };
  const reloadNotes = () => {
    const g = loadGroups<NoteEntry>(NOTE_PREFIX);
    setNoteGroups(g);
    setOpenGroups((prev) => {
      const next = new Set(prev);
      g.forEach((x) => next.add(groupKey(x)));
      return next;
    });
  };

  useEffect(() => { reloadPara(); reloadNotes(); }, []);
  useEffect(() => { if (editing) editInputRef.current?.focus(); }, [editing]);
  useEffect(() => { setParaPage(0); }, [paraGroups.length]);
  useEffect(() => { setNotePage(0); }, [noteGroups.length]);

  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });

  // ── Para editing ──

  const commitParaEdit = (setId: string, testId: string, part: number) => {
    if (!editing) return;
    const patch: Partial<ParaEntry> = { [editing.field]: editing.value.trim() };
    updateItem<ParaEntry>(PARA_PREFIX, setId, testId, part, editing.entryId, patch);
    setEditing(null);
    reloadPara();
  };

  // ── Note editing ──

  const commitNoteEdit = (setId: string, testId: string, part: number) => {
    if (!editing) return;
    updateItem<NoteEntry>(NOTE_PREFIX, setId, testId, part, editing.entryId, { text: editing.value.trim() });
    setEditing(null);
    reloadNotes();
  };

  // ── Add modal submit ──

  const handleAddSubmit = () => {
    const isNew = modal.groupKey === "__new__";
    let setId: string, testId: string, part: number;
    if (isNew) {
      setId = modal.newSetId; testId = modal.newTestId;
      part  = parseInt(modal.newPart, 10) || 1;
    } else {
      const p = modal.groupKey.split(":");
      if (p.length !== 3) return;
      [setId, testId] = p; part = parseInt(p[2], 10);
    }

    if (modal.view === "para") {
      if (!modal.phrase1.trim() || !modal.phrase2.trim()) return;
      addItem<ParaEntry>(PARA_PREFIX, setId, testId, part, {
        id: newId(), phrase1: modal.phrase1.trim(),
        phrase2: modal.phrase2.trim(), note: modal.paraNote.trim(),
      });
      reloadPara();
    } else {
      if (!modal.noteText.trim()) return;
      const qn = parseInt(modal.questionNumber, 10);
      addItem<NoteEntry>(NOTE_PREFIX, setId, testId, part, {
        id: newId(),
        questionNumber: isNaN(qn) ? undefined : qn,
        text: modal.noteText.trim(),
      });
      reloadNotes();
    }
    setModal(emptyModal(modal.view));
  };

  // ── Derived ──

  const allGroups    = view === "para" ? paraGroups : noteGroups;
  const page         = view === "para" ? paraPage   : notePage;
  const setPage      = view === "para" ? setParaPage : setNotePage;
  const totalPages   = Math.ceil(allGroups.length / PAGE_SIZE);
  const totalEntries = allGroups.reduce((s, g) => s + g.entries.length, 0);
  const pagedPara    = view === "para"  ? paraGroups.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : [];
  const pagedNotes   = view === "notes" ? noteGroups.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : [];

  // Existing groups for the modal dropdown (depends on active view)
  const modalGroups = modal.view === "para" ? paraGroups : noteGroups;

  // ── Render ──

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 dark:bg-zinc-950">
      {/* Header */}
      <div className="border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Link
            href="/ielts/reading"
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" /> Reading
          </Link>
          <span className="text-zinc-300 dark:text-zinc-600">/</span>
          <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Paraphrase</span>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        {/* Title + Add button */}
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Reading Notes</h1>
            <p className="mt-1.5 text-base text-zinc-500 dark:text-zinc-400">
              {totalEntries === 0
                ? "Nothing here yet."
                : `${totalEntries} item${totalEntries !== 1 ? "s" : ""} across ${allGroups.length} passage${allGroups.length !== 1 ? "s" : ""}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setModal((_m) => ({
                ...emptyModal(view),
                open: true,
                view,
                groupKey: allGroups[0] ? groupKey(allGroups[0]) : "__new__",
              }))
            }
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>

        {/* Tabs */}
        <div className="mb-6 flex gap-1 rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-700 dark:bg-zinc-900">
          {([
            { id: "para",  label: "Paraphrase", icon: <Layers  className="h-3.5 w-3.5" />, count: paraGroups.reduce((s,g)=>s+g.entries.length,0) },
            { id: "notes", label: "Test notes",  icon: <FileText className="h-3.5 w-3.5" />, count: noteGroups.reduce((s,g)=>s+g.entries.length,0) },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition ${
                view === tab.id
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {tab.icon} {tab.label}
              {tab.count > 0 && (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  view === tab.id
                    ? "bg-white/20 text-white dark:bg-black/20 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                }`}>{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Content */}
        {allGroups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 py-20 text-center dark:border-zinc-700">
            <BookOpen className="mx-auto mb-3 h-10 w-10 text-zinc-300 dark:text-zinc-600" />
            <p className="text-base text-zinc-500 dark:text-zinc-400">
              {view === "para" ? "No paraphrase pairs yet." : "No test notes yet."}
            </p>
            <p className="mt-1 text-sm text-zinc-400 dark:text-zinc-500">
              {view === "para"
                ? "Open a Reading test → Para tab → add phrase pairs"
                : "Use the + button to note errors or observations in a test"}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {view === "para"
                ? pagedPara.map((group) => {
                    const key    = groupKey(group);
                    const isOpen = openGroups.has(key);
                    return (
                      <div key={key} className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
                        <GroupHeader group={group} isOpen={isOpen} onToggle={() => toggleGroup(key)} />
                        {isOpen && (
                          <div className="border-t border-zinc-100 px-4 pb-4 pt-3 dark:border-zinc-800">
                            <div className="space-y-3">
                              {group.entries.map((entry) => {
                                const isEd = (f: EditField) => editing?.entryId === entry.id && editing?.field === f;
                                return (
                                  <div key={entry.id} className="group/card relative rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 transition hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800/50 dark:hover:border-zinc-600">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                      {isEd("phrase1") ? (
                                        <input ref={editInputRef} value={editing!.value}
                                          onChange={(e) => setEditing((s) => s && { ...s, value: e.target.value })}
                                          onBlur={() => commitParaEdit(group.setId, group.testId, group.part)}
                                          onKeyDown={(e) => { if (e.key === "Enter") commitParaEdit(group.setId, group.testId, group.part); if (e.key === "Escape") setEditing(null); }}
                                          className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-800 outline-none focus:ring-2 focus:ring-amber-300 dark:border-amber-600 dark:bg-amber-900/30 dark:text-amber-300" />
                                      ) : (
                                        <button type="button" onClick={() => setEditing({ entryId: entry.id, field: "phrase1", value: entry.phrase1 })}
                                          className="cursor-text rounded-lg bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800 transition hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-300">
                                          {entry.phrase1 || <span className="italic opacity-50">phrase 1</span>}
                                        </button>
                                      )}
                                      <span className="text-sm font-medium text-zinc-400">=</span>
                                      {isEd("phrase2") ? (
                                        <input ref={editInputRef} value={editing!.value}
                                          onChange={(e) => setEditing((s) => s && { ...s, value: e.target.value })}
                                          onBlur={() => commitParaEdit(group.setId, group.testId, group.part)}
                                          onKeyDown={(e) => { if (e.key === "Enter") commitParaEdit(group.setId, group.testId, group.part); if (e.key === "Escape") setEditing(null); }}
                                          className="rounded-lg border border-sky-400 bg-sky-50 px-3 py-1 text-sm font-semibold text-sky-800 outline-none focus:ring-2 focus:ring-sky-300 dark:border-sky-600 dark:bg-sky-900/30 dark:text-sky-300" />
                                      ) : (
                                        <button type="button" onClick={() => setEditing({ entryId: entry.id, field: "phrase2", value: entry.phrase2 })}
                                          className="cursor-text rounded-lg bg-sky-100 px-3 py-1 text-sm font-semibold text-sky-800 transition hover:bg-sky-200 dark:bg-sky-900/40 dark:text-sky-300">
                                          {entry.phrase2 || <span className="italic opacity-50">phrase 2</span>}
                                        </button>
                                      )}
                                      <button type="button" onClick={() => { deleteItem(PARA_PREFIX, group.setId, group.testId, group.part, entry.id); reloadPara(); }}
                                        className="ml-auto rounded-lg p-1.5 text-zinc-300 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover/card:opacity-100 dark:text-zinc-600 dark:hover:bg-red-900/20 dark:hover:text-red-400">
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                    {isEd("note") ? (
                                      <input ref={editInputRef} value={editing!.value}
                                        onChange={(e) => setEditing((s) => s && { ...s, value: e.target.value })}
                                        onBlur={() => commitParaEdit(group.setId, group.testId, group.part)}
                                        onKeyDown={(e) => { if (e.key === "Enter") commitParaEdit(group.setId, group.testId, group.part); if (e.key === "Escape") setEditing(null); }}
                                        placeholder="Add note…"
                                        className="mt-2 w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" />
                                    ) : (
                                      <button type="button" onClick={() => setEditing({ entryId: entry.id, field: "note", value: entry.note })}
                                        className={`mt-2 block w-full cursor-text rounded-md px-2 py-1 text-left text-sm transition hover:bg-zinc-100 dark:hover:bg-zinc-700/60 ${entry.note ? "text-zinc-500 dark:text-zinc-400" : "italic text-zinc-300 dark:text-zinc-600"}`}>
                                        {entry.note || "Add note…"}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                : pagedNotes.map((group) => {
                    const key    = groupKey(group);
                    const isOpen = openGroups.has(key);
                    return (
                      <div key={key} className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
                        <GroupHeader group={group} isOpen={isOpen} onToggle={() => toggleGroup(key)} />
                        {isOpen && (
                          <div className="border-t border-zinc-100 px-4 pb-4 pt-3 dark:border-zinc-800">
                            <div className="space-y-3">
                              {group.entries.map((entry) => {
                                const isEd = editing?.entryId === entry.id && editing?.field === "text";
                                return (
                                  <div key={entry.id} className="group/card relative rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 transition hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800/50 dark:hover:border-zinc-600">
                                    <div className="flex items-start gap-3">
                                      {entry.questionNumber != null && (
                                        <span className="shrink-0 rounded-md bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700 dark:bg-violet-900/40 dark:text-violet-300">
                                          Q{entry.questionNumber}
                                        </span>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        {isEd ? (
                                          <input ref={editInputRef} value={editing!.value}
                                            onChange={(e) => setEditing((s) => s && { ...s, value: e.target.value })}
                                            onBlur={() => commitNoteEdit(group.setId, group.testId, group.part)}
                                            onKeyDown={(e) => { if (e.key === "Enter") commitNoteEdit(group.setId, group.testId, group.part); if (e.key === "Escape") setEditing(null); }}
                                            className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-700 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" />
                                        ) : (
                                          <button type="button" onClick={() => setEditing({ entryId: entry.id, field: "text", value: entry.text })}
                                            className="cursor-text rounded-md px-2 py-1 text-left text-sm text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-700/60">
                                            {entry.text}
                                          </button>
                                        )}
                                      </div>
                                      <button type="button" onClick={() => { deleteItem(NOTE_PREFIX, group.setId, group.testId, group.part, entry.id); reloadNotes(); }}
                                        className="shrink-0 rounded-lg p-1.5 text-zinc-300 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover/card:opacity-100 dark:text-zinc-600 dark:hover:bg-red-900/20 dark:hover:text-red-400">
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
            </div>
            <Pagination page={page} total={totalPages} onChange={setPage} />
          </>
        )}
      </div>

      {/* Add Modal */}
      {modal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(emptyModal(view)); }}
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
              <span className="text-base font-semibold text-zinc-800 dark:text-zinc-100">
                {modal.view === "para" ? "Add paraphrase pair" : "Add test note"}
              </span>
              <button type="button" onClick={() => setModal(emptyModal(view))}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-5">
              {/* Passage */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-500 dark:text-zinc-400">Passage</label>
                <select value={modal.groupKey} onChange={(e) => setModal((m) => ({ ...m, groupKey: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                  {modalGroups.map((g) => (
                    <option key={groupKey(g)} value={groupKey(g)}>{testLabel(g.setId, g.testId)} · Part {g.part}</option>
                  ))}
                  <option value="__new__">+ New passage…</option>
                </select>
              </div>

              {/* New passage pickers */}
              {modal.groupKey === "__new__" && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Cambridge</label>
                    <select value={modal.newSetId} onChange={(e) => setModal((m) => ({ ...m, newSetId: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                      {Array.from({ length: 12 }, (_, i) => i + 10).map((n) => (
                        <option key={n} value={`cambridge-${n}`}>C{n}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Test</label>
                    <select value={modal.newTestId} onChange={(e) => setModal((m) => ({ ...m, newTestId: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                      {[1,2,3,4].map((n) => <option key={n} value={`test-${n}`}>T{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Part</label>
                    <select value={modal.newPart} onChange={(e) => setModal((m) => ({ ...m, newPart: e.target.value }))}
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                      <option value="1">1</option><option value="2">2</option><option value="3">3</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Para fields */}
              {modal.view === "para" ? (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">Phrase from passage</label>
                    <input autoFocus placeholder="e.g. less challenging" value={modal.phrase1}
                      onChange={(e) => setModal((m) => ({ ...m, phrase1: e.target.value }))}
                      className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 outline-none placeholder:font-normal placeholder:text-amber-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-200 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">Phrase from question</label>
                    <input placeholder="e.g. one of the easiest" value={modal.phrase2}
                      onChange={(e) => setModal((m) => ({ ...m, phrase2: e.target.value }))}
                      className="w-full rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-800 outline-none placeholder:font-normal placeholder:text-sky-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-200 dark:border-sky-700 dark:bg-sky-900/20 dark:text-sky-300" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">Note (optional)</label>
                    <input placeholder="Context or sentence…" value={modal.paraNote}
                      onChange={(e) => setModal((m) => ({ ...m, paraNote: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") handleAddSubmit(); }}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200" />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">Question number (optional)</label>
                    <input autoFocus type="number" min={1} max={40} placeholder="e.g. 5" value={modal.questionNumber}
                      onChange={(e) => setModal((m) => ({ ...m, questionNumber: e.target.value }))}
                      className="w-24 rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-800 outline-none placeholder:font-normal placeholder:text-violet-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-200 dark:border-violet-700 dark:bg-violet-900/20 dark:text-violet-300" />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-500">Note</label>
                    <input placeholder="e.g. Answer key says B but should be C because…" value={modal.noteText}
                      onChange={(e) => setModal((m) => ({ ...m, noteText: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === "Enter") handleAddSubmit(); }}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200" />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setModal(emptyModal(view))}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
                  Cancel
                </button>
                <button type="button" onClick={handleAddSubmit}
                  disabled={modal.view === "para" ? (!modal.phrase1.trim() || !modal.phrase2.trim()) : !modal.noteText.trim()}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300">
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
