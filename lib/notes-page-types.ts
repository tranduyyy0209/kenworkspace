import type { NoteFolderRow } from "@/lib/note-folder-tree";

export type NoteAccess = "owner" | "shared";

export type NoteLabel = { id: string; name: string };

export type NoteFolder = NoteFolderRow;

export type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  folderId: string | null;
  folderName: string | null;
  labels: NoteLabel[];
  access: NoteAccess;
  role?: "viewer" | "editor";
  ownerUsername?: string;
  noteType?: "note" | "diary" | "pdf";
};

export type ShareRow = {
  id: string;
  role: string;
  username: string;
  sharedWithUserId: string;
  createdAt: string;
};

export function isOwner(n: Note): boolean {
  return n.access === "owner";
}

export function canEdit(n: Note): boolean {
  return isOwner(n) || n.role === "editor";
}

export function isViewerOnly(n: Note): boolean {
  return n.access === "shared" && n.role === "viewer";
}

export function normalizeLabels(raw: unknown): NoteLabel[] {
  if (!Array.isArray(raw)) return [];
  const out: NoteLabel[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const id = String(o.id ?? "");
    if (!id) continue;
    out.push({ id, name: typeof o.name === "string" ? o.name : "" });
  }
  return out;
}

export function normalizeNote(raw: Record<string, unknown>): Note {
  const access = raw.access === "shared" ? "shared" : "owner";
  const roleRaw = raw.role;
  const role =
    roleRaw === "viewer" ? "viewer" : roleRaw === "editor" ? "editor" : undefined;
  const folderIdRaw = raw.folderId ?? raw.folder_id;
  return {
    id: String(raw.id),
    title: typeof raw.title === "string" ? raw.title : "",
    body: typeof raw.body === "string" ? raw.body : "",
    pinned: Boolean(raw.pinned),
    createdAt: String(raw.createdAt ?? raw.created_at ?? ""),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? ""),
    folderId:
      folderIdRaw != null && folderIdRaw !== "" ? String(folderIdRaw) : null,
    folderName:
      typeof raw.folderName === "string"
        ? raw.folderName
        : typeof raw.folder_name === "string"
          ? raw.folder_name
          : null,
    labels: normalizeLabels(raw.labels),
    access,
    ...(role ? { role } : {}),
    ...(typeof raw.ownerUsername === "string"
      ? { ownerUsername: raw.ownerUsername }
      : {}),
    ...(raw.noteType === "diary" || raw.noteType === "pdf"
      ? { noteType: raw.noteType as "diary" | "pdf" }
      : { noteType: "note" as const }),
  };
}

export function mergeNoteFromApiPatch(
  n: Note,
  updated: Record<string, unknown>,
): Note {
  return {
    ...n,
    title: typeof updated.title === "string" ? updated.title : n.title,
    body: typeof updated.body === "string" ? updated.body : n.body,
    pinned: typeof updated.pinned === "boolean" ? updated.pinned : n.pinned,
    createdAt:
      typeof updated.createdAt === "string" ? updated.createdAt : n.createdAt,
    updatedAt:
      typeof updated.updatedAt === "string" ? updated.updatedAt : n.updatedAt,
    folderId:
      updated.folderId !== undefined
        ? updated.folderId
          ? String(updated.folderId)
          : null
        : n.folderId,
    folderName:
      updated.folderName === null || typeof updated.folderName === "string"
        ? (updated.folderName as string | null)
        : n.folderName,
    labels: Array.isArray(updated.labels)
      ? normalizeLabels(updated.labels)
      : n.labels,
  };
}

export function parseIsoMs(iso: string): number {
  const n = Date.parse(iso);
  return Number.isFinite(n) ? n : 0;
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  const diff = (now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000);
  if (diff < 7) {
    return d.toLocaleDateString("en-US", { weekday: "short" });
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const NOTES_SIDEBAR_LS = "ken-notes-sidebar";
export const NOTES_FOLDER_EXPANDED_LS = "ken-notes-folder-expanded";
