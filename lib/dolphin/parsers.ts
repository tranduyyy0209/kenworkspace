import {
  DOLPHIN_EXTRA_TAB_URLS_MAX,
  NAME_PREFIX_MAX_LEN,
  NAME_PREFIX_REGEX,
  PROXY_REGEX,
  TAG_MAX_LEN,
} from "@/lib/dolphin/constants";
import type {
  NameParseError,
  ParsedProxy,
  ProxyParseError,
  ProxyValidation,
  UrlParseError,
  Validation,
} from "@/lib/dolphin/types";

export function normalizeProxyLine(raw: string): string {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.indexOf("|");
  if (pipeIdx === -1) return trimmed;
  const after = trimmed.slice(pipeIdx + 1).trim();
  if (/^(?:https?:\/\/)?[0-9.]+:\d+:/.test(after)) {
    return after;
  }
  return trimmed;
}

export function parseProxyString(raw: string): ParsedProxy | null {
  const trimmed = normalizeProxyLine(raw);
  if (!trimmed) return null;
  const match = PROXY_REGEX.exec(trimmed);
  if (!match) return null;
  const [, host, portStr, user, pass] = match;
  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return null;
  if (!user || !pass) return null;
  return {
    raw: raw.trim(),
    type: "http",
    host,
    port,
    user,
    pass,
  };
}

export function validateProxyString(raw: string): ProxyValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "empty line" };
  const proxy = parseProxyString(trimmed);
  if (!proxy) {
    return {
      ok: false,
      reason:
        "Invalid format. Expected host:port:user:pass (optional label| prefix or http://)",
    };
  }
  return { ok: true, proxy };
}

export function parseProxyList(text: string): {
  parsed: ParsedProxy[];
  errors: ProxyParseError[];
} {
  const lines = text.split(/\r?\n/);
  const parsed: ParsedProxy[] = [];
  const errors: ProxyParseError[] = [];
  const seen = new Set<string>();

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const result = validateProxyString(trimmed);
    if (!result.ok) {
      errors.push({ line: i + 1, raw: trimmed, reason: result.reason });
      return;
    }
    const dedupKey = `${result.proxy.type}://${result.proxy.user}:${result.proxy.pass}@${result.proxy.host}:${result.proxy.port}`;
    if (seen.has(dedupKey)) {
      errors.push({
        line: i + 1,
        raw: trimmed,
        reason:
          "Duplicate of an earlier proxy (same type, credentials, host, port)",
      });
      return;
    }
    seen.add(dedupKey);
    parsed.push(result.proxy);
  });

  return { parsed, errors };
}

export function validateNamePrefix(prefix: string): Validation {
  if (prefix.length === 0) {
    return { ok: false, reason: "Name prefix cannot be empty" };
  }
  if (prefix.length > NAME_PREFIX_MAX_LEN) {
    return {
      ok: false,
      reason: `Name prefix must be ≤ ${NAME_PREFIX_MAX_LEN} characters`,
    };
  }
  if (!NAME_PREFIX_REGEX.test(prefix)) {
    return {
      ok: false,
      reason: "Only letters, digits, underscore (_) and hyphen (-) are allowed",
    };
  }
  return { ok: true };
}

export function validateStartIndex(value: number): Validation {
  if (!Number.isInteger(value)) {
    return { ok: false, reason: "Start index must be an integer" };
  }
  if (value < 0) {
    return { ok: false, reason: "Start index must be ≥ 0" };
  }
  return { ok: true };
}

export function validateTag(tag: string): Validation {
  const trimmed = tag.trim();
  if (trimmed.length === 0) return { ok: true };
  if (trimmed.length > TAG_MAX_LEN) {
    return {
      ok: false,
      reason: `Tag must be ≤ ${TAG_MAX_LEN} characters`,
    };
  }
  return { ok: true };
}

export function buildProfileName(prefix: string, index: number): string {
  return `${prefix}${index}`;
}

export function parseNotesList(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const parsed: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    parsed.push(trimmed);
  }
  return parsed;
}

/** Student referral invite (e.g. `?pref=…&id=…&ep=w1`), not `preply.com/en/` homepage. */
export function normalizePreplyReferralLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/pref=/i.test(trimmed)) return null;

  const full = trimmed.match(
    /https?:\/\/(?:www\.)?preply\.com[^\s"'<>\])}]+/i,
  )?.[0];
  if (full && /pref=/i.test(full)) return full;

  const partial = trimmed.match(/preply\.com\/[^\s"'<>\])}]+/i)?.[0];
  if (partial && /pref=/i.test(partial)) {
    return `https://${partial.replace(/^\/\//, "")}`;
  }
  return null;
}

/** Validate Preply referral URL shape (must include pref=). */
export function validatePreplyReferralLink(url: URL): string | null {
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  if (host !== "preply.com") {
    return "Preply ref link must be on preply.com";
  }
  if (!url.searchParams.has("pref")) {
    return "Use your referral URL with pref= in the query string (not the homepage).";
  }
  return null;
}

function preplyLocaleFromUrl(u: URL, fallback = "en"): string {
  const pathLo = u.pathname.match(/^\/([a-z]{2})(?:\/|$)/i)?.[1]?.toLowerCase();
  if (pathLo && pathLo.length === 2) return pathLo;
  return (fallback.trim().toLowerCase() || "en").slice(0, 2);
}

/** Locale segment from a Preply URL path (`/en/…` → `en`). */
export function preplyLocaleFromReferralLink(
  refUrl: string,
  fallback = "en",
): string {
  try {
    return preplyLocaleFromUrl(new URL(refUrl.trim()), fallback);
  } catch {
    return (fallback.trim().toLowerCase() || "en").slice(0, 2);
  }
}

/** Tutor slug from ref URL path or `id=` when it is digits only (not `1779155857.615038` referral token). */
export function preplyTutorIdFromRefLink(refLink: string): string | null {
  const trimmed = refLink.trim();
  if (!trimmed) return null;
  const pathMatch = trimmed.match(/\/tutor\/(\d{5,12})\b/i);
  if (pathMatch?.[1]) return pathMatch[1];
  try {
    const u = new URL(trimmed);
    const pathId = u.pathname.match(/\/tutor\/(\d{5,12})\b/i)?.[1];
    if (pathId) return pathId;
    const id = u.searchParams.get("id")?.trim();
    if (id && /^\d{5,12}$/.test(id)) return id;
  } catch {
    /* invalid URL */
  }
  return null;
}

/** `…?pref=…&id=7828966…` or `…/tutor/7828966` → public profile URL for tag lookup. */
export function preplyTutorPublicUrlFromReferralLink(
  refLink: string,
  locale = "en",
): string | null {
  const tutorId = preplyTutorIdFromRefLink(refLink);
  if (!tutorId) return null;
  try {
    const lo = preplyLocaleFromUrl(new URL(refLink.trim()), locale);
    return `https://preply.com/${lo}/tutor/${tutorId}`;
  } catch {
    return `https://preply.com/${(locale.trim().toLowerCase() || "en").slice(0, 2)}/tutor/${tutorId}`;
  }
}

/** First ref link in the list that yields a tutor public profile URL. */
export function preplyTutorPublicUrlFromRefLinks(
  refLinks: readonly (string | undefined)[],
  locale = "en",
): string | null {
  for (const ref of refLinks) {
    if (!ref?.trim()) continue;
    const url = preplyTutorPublicUrlFromReferralLink(ref, locale);
    if (url) return url;
  }
  return null;
}

export function parsePreplyRefLinkList(text: string): {
  parsed: (string | undefined)[];
  errors: UrlParseError[];
} {
  const lines = text.split(/\r?\n/);
  const parsed: (string | undefined)[] = [];
  const errors: UrlParseError[] = [];

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const url = new URL(trimmed);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        errors.push({
          line: i + 1,
          raw: trimmed,
          reason: "URL must start with http:// or https://",
        });
        return;
      }
      const preplyErr = validatePreplyReferralLink(url);
      if (preplyErr) {
        errors.push({ line: i + 1, raw: trimmed, reason: preplyErr });
        return;
      }
      parsed.push(url.toString());
    } catch {
      errors.push({ line: i + 1, raw: trimmed, reason: "Invalid URL" });
    }
  });

  return { parsed, errors };
}

export function parseUrlList(text: string): {
  parsed: (string | undefined)[];
  errors: UrlParseError[];
} {
  const lines = text.split(/\r?\n/);
  const parsed: (string | undefined)[] = [];
  const errors: UrlParseError[] = [];

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const url = new URL(trimmed);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        errors.push({
          line: i + 1,
          raw: trimmed,
          reason: "URL must start with http:// or https://",
        });
        return;
      }
      parsed.push(url.toString());
    } catch {
      errors.push({ line: i + 1, raw: trimmed, reason: "Invalid URL" });
    }
  });

  return { parsed, errors };
}

/** Up to `DOLPHIN_EXTRA_TAB_URLS_MAX` http(s) URLs, one per line (optional field). */
export function parseExtraTabUrlsList(text: string): {
  parsed: string[];
  errors: UrlParseError[];
} {
  const { parsed: lines, errors } = parseUrlList(text);
  const parsed = lines.filter(
    (u): u is string => typeof u === "string" && u.length > 0,
  );
  if (parsed.length > DOLPHIN_EXTRA_TAB_URLS_MAX) {
    return {
      parsed: [],
      errors: [
        {
          line: 0,
          raw: "",
          reason: `At most ${DOLPHIN_EXTRA_TAB_URLS_MAX} URLs (one per line).`,
        },
      ],
    };
  }
  return { parsed, errors };
}

export function parseProfileNamesList(text: string): {
  parsed: string[];
  errors: NameParseError[];
} {
  const lines = text.split(/\r?\n/);
  const parsed: string[] = [];
  const errors: NameParseError[] = [];
  const seen = new Set<string>();

  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (seen.has(trimmed)) {
      errors.push({
        line: i + 1,
        raw: trimmed,
        reason: "Duplicate name.",
      });
      return;
    }
    seen.add(trimmed);
    parsed.push(trimmed);
  });

  return { parsed, errors };
}
