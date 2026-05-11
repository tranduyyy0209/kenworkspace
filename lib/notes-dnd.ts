"use client";

import { useSyncExternalStore } from "react";

export type NotesDragPayload =
  | { kind: "note"; id: string }
  | { kind: "folder"; id: string };

export type NotesDropTarget =
  | { kind: "folder"; id: string }
  | { kind: "root" };

type Snapshot = {
  dragging: NotesDragPayload | null;
  hover: NotesDropTarget | null;
};

const EMPTY: Snapshot = { dragging: null, hover: null };

let snapshot: Snapshot = EMPTY;
let ghostEl: HTMLDivElement | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function setSnapshot(next: Snapshot) {
  const prev = snapshot;
  if (
    sameDragging(prev.dragging, next.dragging) &&
    sameHover(prev.hover, next.hover)
  ) {
    return;
  }
  snapshot = next;
  emit();
}

function sameDragging(
  a: NotesDragPayload | null,
  b: NotesDragPayload | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.kind === b.kind && a.id === b.id;
}

function sameHover(
  a: NotesDropTarget | null,
  b: NotesDropTarget | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === "folder" && b.kind === "folder") return a.id === b.id;
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Snapshot {
  return snapshot;
}

function getServerSnapshot(): Snapshot {
  return EMPTY;
}

export function useNotesDnd(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const DROP_ATTR = "data-notes-drop";
const DROP_KIND_ATTR = "data-notes-drop-kind";
const DROP_ID_ATTR = "data-notes-drop-id";

function findDropTargetAt(x: number, y: number): NotesDropTarget | null {
  if (typeof document === "undefined") return null;
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const target = (el as Element).closest(`[${DROP_ATTR}]`) as HTMLElement | null;
  if (!target) return null;
  const kind = target.getAttribute(DROP_KIND_ATTR);
  if (kind === "folder") {
    const id = target.getAttribute(DROP_ID_ATTR);
    if (!id) return null;
    return { kind: "folder", id };
  }
  if (kind === "root") {
    return { kind: "root" };
  }
  return null;
}

export const NOTES_DROP_ATTRS = {
  data: DROP_ATTR,
  kind: DROP_KIND_ATTR,
  id: DROP_ID_ATTR,
} as const;

/** Attach to drop target element: `{...notesDropAttrs("folder", id)}` */
export function notesDropAttrs(
  kind: "folder",
  id: string,
): Record<string, string>;
export function notesDropAttrs(kind: "root"): Record<string, string>;
export function notesDropAttrs(
  kind: "folder" | "root",
  id?: string,
): Record<string, string> {
  if (kind === "folder") {
    return {
      [DROP_ATTR]: "",
      [DROP_KIND_ATTR]: "folder",
      [DROP_ID_ATTR]: id ?? "",
    };
  }
  return {
    [DROP_ATTR]: "",
    [DROP_KIND_ATTR]: "root",
  };
}

const THRESHOLD_PX = 4;

export type BeginDragOptions = {
  payload: NotesDragPayload;
  ghostText: string;
  startX: number;
  startY: number;
  onDrop: (target: NotesDropTarget) => void;
  /** Predicate to filter invalid drop targets. */
  canDrop?: (target: NotesDropTarget) => boolean;
};

export function beginNotesDrag(opts: BeginDragOptions) {
  if (typeof document === "undefined") return;

  const { payload, ghostText, startX, startY, onDrop, canDrop } = opts;

  let armed = true;
  let started = false;
  let lastValidHover: NotesDropTarget | null = null;

  function positionGhost(x: number, y: number) {
    if (!ghostEl) return;
    ghostEl.style.left = `${x + 14}px`;
    ghostEl.style.top = `${y + 10}px`;
  }

  function createGhost() {
    const g = document.createElement("div");
    g.textContent = ghostText;
    g.setAttribute("aria-hidden", "true");
    g.style.cssText = [
      "position: fixed",
      "left: 0",
      "top: 0",
      "z-index: 2147483647",
      "pointer-events: none",
      "padding: 6px 10px",
      "border-radius: 8px",
      "background: rgba(24, 24, 27, 0.92)",
      "color: rgb(244, 244, 245)",
      "font-size: 12px",
      "font-weight: 600",
      "max-width: 240px",
      "white-space: nowrap",
      "overflow: hidden",
      "text-overflow: ellipsis",
      "box-shadow: 0 8px 20px rgba(0,0,0,0.25)",
      "transform: translate(0, 0)",
    ].join(";");
    document.body.appendChild(g);
    ghostEl = g;
  }

  function updateHover(x: number, y: number) {
    const target = findDropTargetAt(x, y);
    let nextHover: NotesDropTarget | null = null;
    if (target) {
      const ok = canDrop ? canDrop(target) : true;
      if (ok) {
        nextHover = target;
      }
    }
    lastValidHover = nextHover;
    setSnapshot({ dragging: payload, hover: nextHover });
  }

  function onPointerMove(e: PointerEvent) {
    if (!armed) return;
    if (!started) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.hypot(dx, dy) < THRESHOLD_PX) return;
      started = true;
      createGhost();
      setSnapshot({ dragging: payload, hover: null });
      try {
        document.body.style.cursor = "grabbing";
      } catch {
        /* ignore */
      }
    }
    positionGhost(e.clientX, e.clientY);
    updateHover(e.clientX, e.clientY);
  }

  function onPointerUp(e: PointerEvent) {
    if (!armed) return;
    armed = false;
    if (started) {
      updateHover(e.clientX, e.clientY);
      const target = lastValidHover;
      cleanup();
      if (target) {
        try {
          onDrop(target);
        } catch {
          /* surface upstream via toast already */
        }
      }
    } else {
      cleanup();
    }
  }

  function onCancel() {
    armed = false;
    cleanup();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      armed = false;
      cleanup();
    }
  }

  function cleanup() {
    if (ghostEl) {
      ghostEl.remove();
      ghostEl = null;
    }
    try {
      document.body.style.cursor = "";
    } catch {
      /* ignore */
    }
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointercancel", onCancel);
    document.removeEventListener("keydown", onKey);
    setSnapshot(EMPTY);
  }

  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onCancel);
  document.addEventListener("keydown", onKey);
}
