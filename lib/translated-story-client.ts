/**
 * Browser cache for the "Vietnamese story in English" readers: the list and
 * translated stories show instantly on a revisit. Stories are fetched only
 * when opened (OpenAI translates each one, so nothing is fetched ahead).
 */
import { authFetch } from "@/lib/auth-context";

export interface CachedStory {
  url: string;
  title: string;
  titleVi: string;
  html: string;
  htmlVi: string;
  publishedAt?: string | null;
  translated?: boolean;
  engine?: "openai" | "google" | "none";
}

export interface StoryClient {
  readCachedList<T>(): T | null;
  writeCachedList(items: unknown): void;
  readCachedStory(url: string): CachedStory | null;
  loadStory(url: string): Promise<CachedStory | null>;
  readReadUrls(): Set<string>;
  markRead(url: string): void;
}

function get<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function set(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** `prefix`: storage namespace (e.g. "bongda"); `endpoint`: the read API. */
export function createStoryClient(prefix: string, endpoint: string, maxStories = 40): StoryClient {
  const LIST_KEY = `${prefix}_list_v1`;
  const STORY_PREFIX = `${prefix}_story_v2:`;
  const INDEX_KEY = `${prefix}_story_index_v2`;
  const READ_KEY = `${prefix}_read_urls_v1`;
  const inflight = new Map<string, Promise<CachedStory | null>>();

  const readCachedStory = (url: string) => get<CachedStory>(STORY_PREFIX + url);

  function writeCachedStory(story: CachedStory) {
    if (story.translated === false) return; // a Vietnamese fallback should be retried
    const index = (get<string[]>(INDEX_KEY) ?? []).filter((u) => u !== story.url);
    index.push(story.url);
    while (index.length > maxStories) localStorage.removeItem(STORY_PREFIX + index.shift()!);
    if (!set(STORY_PREFIX + story.url, story)) {
      for (const u of index.splice(0, 10)) localStorage.removeItem(STORY_PREFIX + u);
      set(STORY_PREFIX + story.url, story);
    }
    set(INDEX_KEY, index);
  }

  function readReadUrls(): Set<string> {
    if (typeof window === "undefined") return new Set();
    return new Set(get<string[]>(READ_KEY) ?? []);
  }

  return {
    readCachedList: <T,>() => get<T>(LIST_KEY),
    writeCachedList: (items) => void set(LIST_KEY, items),
    readCachedStory,
    loadStory(url) {
      const hit = readCachedStory(url);
      if (hit) return Promise.resolve(hit);
      const running = inflight.get(url);
      if (running) return running;
      const p = authFetch(`${endpoint}?url=${encodeURIComponent(url)}`)
        .then(async (r) => {
          const d = (await r.json()) as CachedStory & { error?: string };
          if (!r.ok || d.error) throw new Error(d.error ?? `HTTP ${r.status}`);
          writeCachedStory(d);
          return d;
        })
        .finally(() => inflight.delete(url));
      inflight.set(url, p);
      return p;
    },
    readReadUrls,
    markRead(url) {
      const read = readReadUrls();
      read.add(url);
      set(READ_KEY, [...read].slice(-500));
    },
  };
}
