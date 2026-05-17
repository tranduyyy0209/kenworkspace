/** Hostname with TLD (bongdaso.com.vn, www.example.com, …). */
const HOSTNAME_RE =
  /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

function looksLikeHostname(input: string): boolean {
  const host = input.split(/[/?#]/)[0];
  if (!host || !host.includes(".") || host.includes(" ")) return false;
  return HOSTNAME_RE.test(host);
}

/** Normalize optional link: internal path (/flashcards) or external https URL. */
export function normalizeDailyTaskHref(raw: string | null | undefined): string {
  const s = (raw ?? "").trim();
  if (!s) return "/";

  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (!["http:", "https:"].includes(u.protocol)) return "/";
      return u.href.slice(0, 500);
    } catch {
      return "/";
    }
  }

  if (s.startsWith("//")) {
    return normalizeDailyTaskHref(`https:${s}`);
  }

  // Mis-stored as /domain.tld from older normalization.
  if (s.startsWith("/")) {
    const withoutSlash = s.slice(1);
    if (looksLikeHostname(withoutSlash)) {
      return `https://${withoutSlash}`.slice(0, 500);
    }
    if (s.includes(" ") || s.length > 200) return "/";
    return s;
  }

  if (looksLikeHostname(s)) {
    return `https://${s}`.slice(0, 500);
  }

  const path = `/${s}`;
  if (path.includes(" ") || path.length > 200) return "/";
  return path;
}

export function isExternalDailyTaskHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

export function taskHasNavLink(href: string): boolean {
  return Boolean(href && href !== "/");
}
