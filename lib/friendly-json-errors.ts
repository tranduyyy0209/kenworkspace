/**
 * When the server answers with an error page instead of JSON (a Netlify 502 /
 * 504 timeout, a crash page), `res.json()` throws a parse error whose text is
 * meaningless to a reader: iPhone Safari says "The string did not match the
 * expected pattern", Chrome "Unexpected token '<'". Many screens show that
 * message as is. Replace it, for every `res.json()` in the app, with one that
 * says what happened.
 */
function friendlyMessage(status: number): string {
  if (status === 502 || status === 504) return "The server took too long to answer. Please try again.";
  if (status === 401 || status === 403) return "Please sign in again, then retry.";
  if (status >= 500) return `Server error (HTTP ${status}). Please try again.`;
  if (status === 404) return "Not found (HTTP 404).";
  return `Unexpected reply from the server (HTTP ${status}). Please try again.`;
}

export function installFriendlyJsonErrors(): void {
  if (typeof window === "undefined" || typeof Response === "undefined") return;
  const w = window as Window & { __kenFriendlyJson?: boolean };
  if (w.__kenFriendlyJson) return;
  w.__kenFriendlyJson = true;
  const original = Response.prototype.json;
  Response.prototype.json = async function json(this: Response) {
    try {
      return await original.call(this);
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === "SyntaxError") {
        const e = new Error(friendlyMessage(this.status));
        (e as Error & { status?: number }).status = this.status;
        throw e;
      }
      throw err;
    }
  };
}
