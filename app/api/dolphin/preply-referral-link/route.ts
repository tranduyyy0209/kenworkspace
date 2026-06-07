import { NextResponse } from "next/server";
import { z } from "zod";
import { chromium } from "playwright-core";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { getAuthUser } from "@/lib/get-auth-user";
import { normalizePreplyReferralLink } from "@/lib/dolphin/parsers";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const maxDuration = 120;
export const runtime = "nodejs";

const REFERRAL_URL = "https://preply.com/en/referral?source=w1";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  knownWsEndpoint: z.string().min(1).optional(),
  profileAlreadyOpen: z.boolean().optional().default(false),
});

type OkResponse = { ok: true; profileId: string; wsEndpoint: string; referralLink: string };
type ErrResponse = { ok: false; profileId: string; reason: string };

function looksLikePreplyLoginUrl(url: string): boolean {
  return /preply\.com/i.test(url) && /\/(login|auth)\b/i.test(url);
}

/** Extract a Preply referral link (pref= URL) from anywhere on the page. */
async function extractPreplyReferralLink(
  page: import("playwright-core").Page,
): Promise<string | null> {
  const fromDom = await page.evaluate(() => {
    const candidates: string[] = [];
    const push = (raw: string | null | undefined) => {
      const v = (raw ?? "").trim();
      if (v) candidates.push(v);
    };

    push(document.querySelector<HTMLInputElement>('input#link[type="text"]')?.value);
    for (const el of document.querySelectorAll("input, textarea")) {
      push((el as HTMLInputElement).value);
      push(el.getAttribute("placeholder"));
      push(el.getAttribute("data-value"));
    }
    for (const el of document.querySelectorAll("a[href]")) {
      push((el as HTMLAnchorElement).href);
    }
    for (const el of document.querySelectorAll("[data-href], [data-url], [data-link]")) {
      push(el.getAttribute("data-href"));
      push(el.getAttribute("data-url"));
      push(el.getAttribute("data-link"));
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const txt = node.textContent ?? "";
      if (txt.includes("pref=") && txt.includes("preply.com")) {
        candidates.push(txt);
      }
    }
    for (const el of document.querySelectorAll("*")) {
      const txt = (el as HTMLElement).innerText ?? "";
      if (txt.length > 0 && txt.length < 400 && txt.includes("pref=")) {
        candidates.push(txt);
      }
    }

    return candidates;
  });

  for (const raw of fromDom) {
    const normalized = normalizePreplyReferralLink(raw);
    if (normalized) return normalized;
    const m = raw.match(
      /https?:\/\/(?:www\.)?preply\.com[^\s"'<>\])}]+/gi,
    );
    if (m) {
      for (const hit of m) {
        const link = normalizePreplyReferralLink(hit);
        if (link) return link;
      }
    }
  }

  const html = await page.content().catch(() => "");
  const htmlHits = html.match(
    /https?:\\\/\\\/(?:www\\.)?preply\.com[^"'\\]+pref=[^"'\\]+/gi,
  );
  if (htmlHits) {
    for (const hit of htmlHits) {
      const decoded = hit.replace(/\\\//g, "/");
      const link = normalizePreplyReferralLink(decoded);
      if (link) return link;
    }
  }
  const plainHits = html.match(
    /https?:\/\/(?:www\.)?preply\.com[^"'<>\\]+pref=[^"'<>\\]+/gi,
  );
  if (plainHits) {
    for (const hit of plainHits) {
      const link = normalizePreplyReferralLink(hit);
      if (link) return link;
    }
  }

  return null;
}

async function tryReadReferralFromClipboard(
  page: import("playwright-core").Page,
): Promise<string | null> {
  try {
    const text = await page.evaluate(async () => {
      return await navigator.clipboard.readText();
    });
    return normalizePreplyReferralLink(text);
  } catch {
    return null;
  }
}

async function tryDirectCopyOnReferralPage(
  page: import("playwright-core").Page,
): Promise<void> {
  const copyTargets = [
    page.getByRole("button", { name: /copy\s*(referral\s*)?(link|url)?/i }).first(),
    page.getByRole("button", { name: /^copy$/i }).first(),
    page.locator('button[title="Copy"], button[aria-label*="Copy"]').first(),
    page.locator('[data-qa*="copy"], [data-testid*="copy"]').first(),
  ];
  for (const loc of copyTargets) {
    if (!(await loc.isVisible({ timeout: 1_500 }).catch(() => false))) continue;
    await loc.scrollIntoViewIfNeeded({ timeout: 4_000 }).catch(() => {});
    await loc.click({ timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(450);
    return;
  }
}

async function tryClickCopyLinkButton(
  page: import("playwright-core").Page,
): Promise<void> {
  const linkInput = page.locator("input#link").first();
  if (await linkInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
    // Click inside modal first to avoid backdrop-close misclicks.
    await linkInput.click({ timeout: 6_000 }).catch(() => {});
    await page.waitForTimeout(120);
    // Try keyboard navigation to the Copy control (more robust than coordinates).
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab").catch(() => {});
      const activeTitle = await page
        .evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute?.("title") ?? "")
        .catch(() => "");
      if (String(activeTitle).toLowerCase() === "copy") {
        await page.keyboard.press("Enter").catch(() => {});
        await page.waitForTimeout(250);
        return;
      }
    }
  }

  // Fallback: click the icon copy button (FieldButton title="Copy") inside the invite modal.
  const copyIcon = page.locator('button[title="Copy"]').first();
  if (await copyIcon.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await copyIcon.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
    // Trial click to diagnose interceptions (logs to server console).
    await copyIcon.click({ timeout: 8_000, trial: true }).catch((e) => {
      console.warn("[referral-link] copyIcon trial click failed:", e instanceof Error ? e.message : e);
    });
    await copyIcon.click({ timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(350);
    return;
  }

  // Last fallback: explicit "Copy link" button.
  const copyBtn = page.getByRole("button", { name: /^copy link$/i }).first();
  if (await copyBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await copyBtn.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {});
    await copyBtn.click({ timeout: 8_000, trial: true }).catch((e) => {
      console.warn("[referral-link] copy link trial click failed:", e instanceof Error ? e.message : e);
    });
    await copyBtn.click({ timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(350);
  }
}

async function dismissCookieBanner(page: import("playwright-core").Page): Promise<void> {
  await Promise.race([
    page
      .getByRole("button", {
        name: /accept all|allow all|accept cookies|i agree|agree/i,
      })
      .first()
      .click({ timeout: 2_000 })
      .catch(() => {}),
    page.waitForTimeout(1_200),
  ]).catch(() => {});
}

async function openInviteFriendsModal(
  page: import("playwright-core").Page,
): Promise<boolean> {
  // Old flow: click "Earn $50 credit" to open invite modal.
  const earnBtn = page.getByRole("button", { name: /earn\s*\$?50\s*credit/i }).first();
  if (await earnBtn.isVisible({ timeout: 2_500 }).catch(() => false)) {
    await earnBtn.scrollIntoViewIfNeeded({ timeout: 6_000 }).catch(() => {});
    await earnBtn.click({ timeout: 10_000 }).catch(() => {});
    // Modal signal: referral input appears.
    const inputReady = await page
      .locator('input[value*="pref="]')
      .first()
      .isVisible({ timeout: 5_000 })
      .catch(() => false);
    if (inputReady) return true;
    // Or the copy button appears.
    const modalReady = await page
      .locator('button[title="Copy"], button:has-text("Copy link")')
      .first()
      .isVisible({ timeout: 4_000 })
      .catch(() => false);
    if (modalReady) return true;
  }

  // Prefer role-based selector (more stable than hashed classes).
  const btn = page
    .getByRole("button", { name: /invite your friends|mời bạn bè/i })
    .first();

  const stable = async (loc: import("playwright-core").Locator): Promise<boolean> => {
    const a = await loc.boundingBox().catch(() => null);
    if (!a) return false;
    await page.waitForTimeout(200);
    const b = await loc.boundingBox().catch(() => null);
    if (!b) return false;
    const dx = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const ds = Math.abs(a.width - b.width) + Math.abs(a.height - b.height);
    return dx + ds < 0.5;
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    await dismissCookieBanner(page);
    const visible = await btn.isVisible({ timeout: 2_500 }).catch(() => false);
    if (visible) {
      await btn.scrollIntoViewIfNeeded({ timeout: 6_000 }).catch(() => {});
      if (!(await stable(btn))) {
        await page.waitForTimeout(350);
      }
      await btn.click({ timeout: 10_000 }).catch(() => {});
    } else {
      // Fallback to legacy selectors if role match fails.
      const legacy = page
        .locator(
          'button:has-text("Invite your friends"), button:has-text("Mời bạn bè")',
        )
        .first();
      if (await legacy.isVisible({ timeout: 2_500 }).catch(() => false)) {
        await legacy.scrollIntoViewIfNeeded({ timeout: 6_000 }).catch(() => {});
        if (!(await stable(legacy))) {
          await page.waitForTimeout(350);
        }
        await legacy.click({ timeout: 10_000 }).catch(() => {});
      }
    }

    // Modal signal: copy icon or copy button appears.
    const modalReady = await page
      .locator('button[title="Copy"], button:has-text("Copy link")')
      .first()
      .isVisible({ timeout: 4_000 })
      .catch(() => false);
    if (modalReady) return true;
    // Alternate modal signal: referral input appears (no need to click Copy at all).
    const inputReady = await page
      .locator('input[value*="pref="]')
      .first()
      .isVisible({ timeout: 2_500 })
      .catch(() => false);
    if (inputReady) return true;
    await page.waitForTimeout(600);
  }

  return false;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user || !userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json({ ok: false, reason: "Forbidden" }, { status: 403 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch (e) {
    return NextResponse.json(
      { ok: false, reason: e instanceof Error ? e.message : "Invalid body" },
      { status: 400 },
    );
  }

  const { profileId, knownWsEndpoint, profileAlreadyOpen } = body;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);

    const { wsEndpoint } = await attachDolphinBrowserProfile(profileId, {
      knownWsEndpoint,
      profileAlreadyOpen,
    });

    const browser = await chromium.connectOverCDP(wsEndpoint);
    let referralLink = "";
    let lastUrl = "";

    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());

      let page =
        context.pages().find((p) => !p.isClosed() && /preply\.com/i.test(p.url())) ??
        context.pages().find((p) => !p.isClosed());
      if (!page) page = await context.newPage();
      page.setDefaultTimeout(30_000);

      await page.goto(REFERRAL_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      // Give dynamic content a moment to render
      await page.waitForTimeout(2_200);

      const landedUrl = page.url();
      lastUrl = landedUrl;
      if (looksLikePreplyLoginUrl(landedUrl)) {
        return NextResponse.json(
          {
            ok: false,
            profileId,
            reason:
              "Farm profile chưa login Preply. Mở profile Dolphin, login Preply một lần, rồi bấm Get link lại.",
          } satisfies ErrResponse,
          { status: 409 },
        );
      }

      await dismissCookieBanner(page);

      // Check if link is already visible without clicking (returning user)
      referralLink = (await extractPreplyReferralLink(page)) ?? "";

      if (!referralLink) {
        await tryDirectCopyOnReferralPage(page);
        referralLink =
          (await extractPreplyReferralLink(page)) ??
          (await tryReadReferralFromClipboard(page)) ??
          "";
      }

      if (!referralLink) {
        const opened = await openInviteFriendsModal(page);
        if (opened) {
          // Wait for referral input to appear (old/new UI variants).
          await page
            .locator('input[value*="pref="], input#link[type="text"]')
            .first()
            .waitFor({ state: "visible", timeout: 10_000 })
            .catch(() => {});
          // Prefer reading the referral link directly from the modal input (fastest, avoids click issues).
          referralLink = (await extractPreplyReferralLink(page)) ?? "";

          // Fallback: try clicking Copy controls if the link isn't visible yet.
          if (!referralLink) {
            for (let attempt = 0; attempt < 2; attempt++) {
              await tryClickCopyLinkButton(page);
              referralLink =
                (await extractPreplyReferralLink(page)) ??
                (await tryReadReferralFromClipboard(page)) ??
                "";
              if (referralLink) break;
              await page.waitForTimeout(650);
            }
          }

          // Poll for the link to appear (any DOM element — input, anchor, text)
          try {
            await page.waitForFunction(
              () => {
                const re = /pref=[^\s"'<>]+/i;
                for (const el of document.querySelectorAll("input, textarea")) {
                  const v = (el as HTMLInputElement).value ?? "";
                  if (v.includes("preply.com") && re.test(v)) return true;
                }
                for (const el of document.querySelectorAll("a[href]")) {
                  const h = (el as HTMLAnchorElement).href;
                  if (h.includes("preply.com") && re.test(h)) return true;
                }
                const html = document.documentElement.innerHTML;
                return /https?:\\\/\\\/(?:www\\.)?preply\.com[^"'\\]+pref=/i.test(html)
                  || /https?:\/\/(?:www\.)?preply\.com[^"'<>]+pref=/i.test(html);
              },
              { timeout: 25_000, polling: 400 },
            );
          } catch {
            // Timeout — still try to extract whatever is on the page
          }

          referralLink =
            (await extractPreplyReferralLink(page)) ??
            (await tryReadReferralFromClipboard(page)) ??
            "";
        }
      }
    } finally {
      // connectOverCDP: do NOT call browser.close() — terminates the Dolphin browser.
    }

    if (!referralLink) {
      const onReferralPage = /\/referral\b/i.test(lastUrl);
      return NextResponse.json(
        {
          ok: false,
          profileId,
          reason: onReferralPage
            ? "Vào được trang referral nhưng không thấy link pref=. Trong profile Farm: login Preply → mở Invite friends / Copy link thủ công một lần → bấm Get link lại (hoặc dán link vào ô ref)."
            : `Could not extract referral link from the page. Current URL: ${lastUrl || REFERRAL_URL}`,
        } satisfies ErrResponse,
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      referralLink,
    } satisfies OkResponse);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        profileId,
        reason: e instanceof Error ? e.message : "Unknown error",
      } satisfies ErrResponse,
      { status: 500 },
    );
  }
}
