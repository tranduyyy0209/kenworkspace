const inFlight = new Map<string, Promise<Response>>();

function requestKey(input: RequestInfo | URL, init?: RequestInit): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? "GET").toUpperCase();
  return `${method} ${url}`;
}

/** Collapse duplicate in-flight GET requests (e.g. React Strict Mode double mount). */
export async function dedupeClientFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET") {
    return fetch(input, init);
  }

  const key = requestKey(input, init);
  const existing = inFlight.get(key);
  if (existing) {
    const res = await existing;
    return res.clone();
  }

  const promise = fetch(input, init);
  inFlight.set(key, promise);
  promise.finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });

  const res = await promise;
  return res.clone();
}

export function bustDedupeClientFetch(urlPrefix: string): void {
  for (const key of inFlight.keys()) {
    if (key.includes(urlPrefix)) inFlight.delete(key);
  }
}
