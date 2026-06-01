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

/** Extract a Preply referral link (pref= URL) from anywhere on the page. */
async function extractPreplyReferralLink(
  page: import("playwright-core").Page,
): Promise<string | null> {
  return page.evaluate(() => {
    const RE = /https:\/\/preply\.com[^\s"'<>]*pref=[^\s"'<>]*/;
    // 1. Input values
    for (const el of document.querySelectorAll("input")) {
      const v = el.value.trim();
      if (RE.test(v)) return v;
    }
    // 2. Anchor hrefs
    for (const el of document.querySelectorAll("a[href]")) {
      const h = (el as HTMLAnchorElement).href;
      if (RE.test(h)) return h;
    }
    // 3. Text nodes / spans (link shown as text)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const m = (node.textContent ?? "").match(RE);
      if (m) return m[0];
    }
    // 4. Any element's textContent that looks like a URL
    for (const el of document.querySelectorAll("*")) {
      const txt = (el as HTMLElement).innerText ?? "";
      if (txt.length < 300) {
        const m = txt.match(RE);
        if (m) return m[0];
      }
    }
    return null;
  });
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

    try {
      const context = browser.contexts()[0] ?? (await browser.newContext());

      let page =
        context.pages().find((p) => !p.isClosed() && /preply\.com/i.test(p.url())) ??
        context.pages().find((p) => !p.isClosed());
      if (!page) page = await context.newPage();
      page.setDefaultTimeout(30_000);

      await page.goto(REFERRAL_URL, { waitUntil: "domcontentloaded", timeout: 30_000 });
      // Give dynamic content a moment to render
      await page.waitForTimeout(1_500);

      // Check if link is already visible without clicking (returning user)
      referralLink = (await extractPreplyReferralLink(page)) ?? "";

      if (!referralLink) {
        // Try all known CTA labels to open the referral modal
        const ctaSelectors = [
          'button:has-text("Earn $50 credit")',
          'a:has-text("Earn $50 credit")',
          'button:has-text("Get $50 credit")',
          'a:has-text("Get $50 credit")',
          'button:has-text("Invite your friends")',
          'a:has-text("Invite your friends")',
          'button:has-text("Mời bạn bè")',
          '[data-qa-id*="referral"]',
          '[data-qa-id*="invite"]',
        ];

        let clicked = false;
        for (const sel of ctaSelectors) {
          const el = page.locator(sel).first();
          if (await el.isVisible({ timeout: 2_000 }).catch(() => false)) {
            await el.click({ force: true, timeout: 10_000 });
            clicked = true;
            break;
          }
        }

        if (clicked) {
          await page.waitForTimeout(800);

          // Secondary "Invite your friends" button in the modal
          const inviteBtn = page.locator(
            'button:has-text("Invite your friends"), button:has-text("Mời bạn bè")',
          ).first();
          if (await inviteBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
            await inviteBtn.click({ force: true }).catch(() => {});
            await page.waitForTimeout(600);
          }

          // Poll for the link to appear (any DOM element — input, anchor, text)
          try {
            await page.waitForFunction(
              () => {
                const re = /https:\/\/preply\.com[^\s"'<>]*pref=[^\s"'<>]*/;
                for (const el of document.querySelectorAll("input")) {
                  if (re.test(el.value)) return true;
                }
                for (const el of document.querySelectorAll("a[href]")) {
                  if (re.test((el as HTMLAnchorElement).href)) return true;
                }
                // Text scan (capped at 500 chars per node)
                const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let node: Node | null;
                while ((node = walker.nextNode())) {
                  if (re.test(node.textContent ?? "")) return true;
                }
                return false;
              },
              { timeout: 25_000, polling: 400 },
            );
          } catch {
            // Timeout — still try to extract whatever is on the page
          }

          referralLink = (await extractPreplyReferralLink(page)) ?? "";
        }
      }
    } finally {
      // connectOverCDP: do NOT call browser.close() — terminates the Dolphin browser.
    }

    if (!referralLink) {
      return NextResponse.json(
        { ok: false, profileId, reason: "Could not extract referral link from the page." } satisfies ErrResponse,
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
