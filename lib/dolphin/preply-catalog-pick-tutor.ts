import type { Page } from "playwright-core";

export async function pickFirstTutorPublicUrlFromCatalog(
  page: Page,
  opts?: { excludeTutorIds?: string[]; maxScan?: number },
): Promise<string | null> {
  const exclude = new Set(
    (opts?.excludeTutorIds ?? []).map((s) => s.trim()).filter(Boolean),
  );
  const maxScan = Math.max(1, Math.min(80, opts?.maxScan ?? 24));

  page.setDefaultTimeout(45_000);
  await page.waitForLoadState("domcontentloaded").catch(() => {});

  // Preply cards render many anchors; filter down to tutor public profile links.
  const links = page.locator('a[href*="/tutor/"]');
  await links.first().waitFor({ state: "attached", timeout: 25_000 }).catch(() => {});

  const total = await links.count().catch(() => 0);
  const limit = Math.min(total, maxScan);

  for (let i = 0; i < limit; i++) {
    const href = (await links.nth(i).getAttribute("href").catch(() => null)) ?? "";
    if (!href) continue;
    const m = href.match(/\/tutor\/(\d{5,12})/i);
    if (!m?.[1]) continue;
    const tutorId = m[1];
    if (exclude.has(tutorId)) continue;

    try {
      const u = new URL(href, page.url());
      // Must be a Preply tutor profile.
      const host = u.hostname.replace(/^www\./i, "");
      if (!/(^|\.)preply\.com$/i.test(host)) continue;
      if (!/\/tutor\/\d+/i.test(u.pathname)) continue;
      u.hash = "";
      return u.toString();
    } catch {
      // ignore malformed href
    }
  }

  return null;
}

