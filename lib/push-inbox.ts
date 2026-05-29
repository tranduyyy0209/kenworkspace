export type PushInboxItem = {
  id: string;
  title: string;
  body: string;
  url: string;
  at: number;
  read: boolean;
};

const STORAGE_KEY = "ken-push-inbox-v1";
const MAX_ITEMS = 40;

export function loadPushInbox(): PushInboxItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PushInboxItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePushInbox(items: PushInboxItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    /* quota */
  }
}

export function addPushInboxItem(
  input: Omit<PushInboxItem, "id" | "read"> & { id?: string; read?: boolean },
): PushInboxItem[] {
  const item: PushInboxItem = {
    id: input.id ?? `inbox-${input.at}-${Math.random().toString(36).slice(2, 8)}`,
    title: input.title,
    body: input.body,
    url: input.url,
    at: input.at,
    read: input.read ?? false,
  };
  const next = [item, ...loadPushInbox().filter((x) => x.id !== item.id)].slice(
    0,
    MAX_ITEMS,
  );
  savePushInbox(next);
  return next;
}

export function markPushInboxRead(id: string): PushInboxItem[] {
  const next = loadPushInbox().map((x) =>
    x.id === id ? { ...x, read: true } : x,
  );
  savePushInbox(next);
  return next;
}

export function markAllPushInboxRead(): PushInboxItem[] {
  const next = loadPushInbox().map((x) => ({ ...x, read: true }));
  savePushInbox(next);
  return next;
}

export function unreadPushInboxCount(items: PushInboxItem[]): number {
  return items.filter((x) => !x.read).length;
}
