import "server-only";

const running = new Map<string, Promise<unknown>>();

/** The same paid work asked for again while it runs (two tabs, a second click): one run, one result. */
export function shareInFlight<T>(key: string, work: () => Promise<T>): Promise<T> {
  const current = running.get(key);
  if (current) return current as Promise<T>;
  const p = work().finally(() => running.delete(key));
  running.set(key, p);
  return p;
}
