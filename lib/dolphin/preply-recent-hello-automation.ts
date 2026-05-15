import { chromium, type Locator, type Page } from "playwright-core";
import {
  randFloat,
  randInt,
  randomChance,
  randomPauseMs,
} from "@/lib/dolphin/human-random";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";
import {
  approachClickLocator,
  dwellReadPage,
  hoverLocatorBrief,
} from "@/lib/dolphin/playwright-human-macro";

const DEFAULT_MESSAGES_URL = "https://preply.com/en/messages";

const OMNI_HUB = '[data-qa-id="omni-hub"]';
/** Rows in Preply omni-hub sidebar (default sort: recent first). */
const OMNI_THREAD_ROW = `${OMNI_HUB} li`;

const MAX_AUTOMATION_ATTEMPTS = 2;

/** Optional US-keyboard-ish mistype before immediate correction (low risk). */
const NEIGHBOR_QWERTY: Partial<Record<string, string>> = {
  a: "s",
  e: "r",
  h: "j",
  i: "o",
  n: "m",
  o: "i",
  r: "t",
  s: "a",
  t: "y",
  u: "y",
};

export type PreplyHelloTypingBehavior = {
  /** Type a wrong adjacent letter, backspace, then the intended key (very low rate). */
  simulateTypoCorrections?: boolean;
  /** Burst-type a mid-message chunk with a short delay, then occasional micro-fix. */
  simulatePasteLikeBurst?: boolean;
};

async function humanWait(msMin: number, msMax: number): Promise<void> {
  await new Promise((r) => setTimeout(r, randomPauseMs(msMin, msMax)));
}

/**
 * Same ritual as Launch Dolphin profile → Preply hello: pause, optional mouse
 * wiggle, focus composer, clear, slight hub scroll — then caller runs `typeLikeHuman`.
 */
async function warmPreplyComposerBeforeTyping(
  page: Page,
  composer: Locator,
): Promise<void> {
  await humanWait(900, 3_800);
  if (randomChance(0.35, 0.75)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await approachClickLocator(page, composer, { timeout: 14_000 });
  await humanWait(380, 2_100);
  await composer.fill("");
  await humanWait(280, 1_600);

  await page.locator(OMNI_HUB).evaluate((el) => {
    el.scrollBy(0, -Math.floor(12 + Math.random() * 88));
  });
  await humanWait(140, 920);
}

/** Per-character delay (ms) outside burst windows. */
function nextKeyDelayMs(prevCh: string, ch: string): number {
  const scale = randFloat(0.82, 1.22);
  let lo = Math.round(185 * scale);
  let hi = Math.round(900 * scale);
  if (ch === " ") {
    lo = Math.round(78 * scale);
    hi = Math.round(410 * scale);
  }
  if (/[.,;:!?]/.test(prevCh)) {
    lo += randInt(40, 120);
    hi += randInt(180, 620);
  }
  const u = Math.random();
  if (u < randFloat(0.07, 0.13)) return randInt(28, 190);
  if (u < randFloat(0.15, 0.22)) return randInt(620, 2_700);
  if (u < randFloat(0.22, 0.3)) return randInt(380, 2_050);
  return randInt(lo, hi);
}

/**
 * Variable typing: burst (3–8 fast keys) → pause, thinking pauses, rare
 * backspace-and-retype, optional typo-correct and paste-like bursts.
 */
async function typeLikeHuman(
  composer: Locator,
  text: string,
  behavior?: PreplyHelloTypingBehavior,
): Promise<void> {
  let prev = " ";
  let burstLeft = randInt(2, 10);
  let recent = "";
  const typoOn = Boolean(behavior?.simulateTypoCorrections);
  const pasteOn = Boolean(behavior?.simulatePasteLikeBurst);
  const pasteStart = randInt(12, 34);
  const pasteEndMargin = randInt(12, 32);
  const pasteProb = randFloat(0.018, 0.055);
  const typoProb = typoOn ? randFloat(0.0022, 0.0068) : 0;

  for (let i = 0; i < text.length; i++) {
    if (
      pasteOn &&
      i >= pasteStart &&
      i < text.length - pasteEndMargin &&
      Math.random() < pasteProb
    ) {
      const room = Math.min(96, text.length - i);
      const minChunk = randInt(22, 36);
      const chunkLen =
        room >= minChunk ? randInt(minChunk, Math.min(82, room)) : 0;
      if (chunkLen >= minChunk) {
        const chunk = text.slice(i, i + chunkLen);
        await composer.pressSequentially(chunk, {
          delay: randInt(7, 52),
        });
        await humanWait(110, 1_050);
        if (Math.random() < randFloat(0.32, 0.52) && chunkLen >= 3) {
          await composer.press("Backspace");
          await humanWait(48, 220);
          await composer.pressSequentially(text[i + chunkLen - 1]!, {
            delay: randInt(95, 540),
          });
        }
        i += chunkLen - 1;
        prev = text[i] ?? " ";
        recent = (recent + (text[i] ?? "")).slice(-32);
        continue;
      }
    }

    const ch = text[i]!;

    if (burstLeft <= 0) {
      await humanWait(randInt(620, 980), randInt(4_200, 6_800));
      burstLeft = randInt(2, 10);
    }

    if (i > 0 && Math.random() < randFloat(0.028, 0.055)) {
      await humanWait(380, 4_200);
    }
    if (i > 0 && /[.!?]/.test(prev) && Math.random() < randFloat(0.35, 0.52)) {
      await humanWait(260, 3_200);
    }
    if (
      i > 0 &&
      /[.!?]/.test(prev) &&
      ch === " " &&
      Math.random() < randFloat(0.52, 0.72)
    ) {
      await humanWait(420, 5_400);
    }

    if (
      typoOn &&
      /[a-z]/.test(ch) &&
      NEIGHBOR_QWERTY[ch] &&
      Math.random() < typoProb
    ) {
      const wrong = NEIGHBOR_QWERTY[ch]!;
      await composer.pressSequentially(wrong, { delay: randInt(22, 125) });
      await humanWait(55, 300);
      await composer.press("Backspace");
      await humanWait(35, 190);
    }

    let delay = nextKeyDelayMs(prev, ch);
    if (burstLeft > 0) {
      delay = Math.min(delay, randInt(32, 230));
    }
    await composer.pressSequentially(ch, { delay });
    burstLeft -= 1;
    prev = ch;
    recent = (recent + ch).slice(-32);

    if (
      i >= randInt(14, 24) &&
      recent.length >= 10 &&
      Math.random() < randFloat(0.012, 0.026) &&
      !/[ \n]/.test(ch)
    ) {
      const n = randInt(2, Math.min(6, recent.length - 2));
      const fix = recent.slice(-n);
      for (let k = 0; k < n; k++) {
        await composer.press("Backspace");
      }
      await humanWait(75, 520);
      for (const fc of fix) {
        await composer.pressSequentially(fc, {
          delay: randInt(95, 580),
        });
      }
      burstLeft = randInt(2, 9);
    }
  }
}

/** Prefer unread thread when visible; else light scroll + random among first N rows. */
async function openMessagesThreadSmart(page: Page): Promise<void> {
  if (randomChance(0.42, 0.88)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  const hub = page.locator(OMNI_HUB);
  await hub.waitFor({ state: "visible", timeout: 90_000 });
  await hub.evaluate((el) => {
    const dy = 18 + Math.floor(Math.random() * 160);
    el.scrollBy(0, dy);
  });
  await humanWait(260, 1_800);

  const rows = page.locator(OMNI_THREAD_ROW);
  await rows.first().waitFor({ state: "visible", timeout: 75_000 });
  const count = await rows.count();
  if (count < 1) {
    throw new Error("No threads found in omni-hub.");
  }

  const unreadRow = rows.filter({
    has: page.locator(
      '[class*="unread"],[class*="Unread"],[data-qa*="unread"],[aria-label*="Unread"]',
    ),
  });
  const unreadCount = await unreadRow.count().catch(() => 0);
  if (unreadCount > 0 && Math.random() < randFloat(0.58, 0.86)) {
    const pick = unreadRow.nth(randInt(0, Math.min(unreadCount, 3) - 1));
    await approachClickLocator(page, pick, {
      timeout: 14_000,
    }).catch(() => {});
    const composerProbe = page.getByPlaceholder(/your message/i);
    if (await composerProbe.isVisible().catch(() => false)) return;
  }

  const sweep = Math.min(randInt(4, 7), count);
  const idx = randInt(0, sweep - 1);

  if (count >= 3 && randomChance(0.14, 0.42)) {
    let skim = randInt(0, count - 1);
    if (skim === idx) skim = (skim + 1) % count;
    await hoverLocatorBrief(page, rows.nth(skim), {
      timeout: 10_000,
    }).catch(() => {});
    await humanWait(160, 1_100);
  }

  if (count >= 2 && Math.random() < randFloat(0.45, 0.72)) {
    let decoy = (idx + 1 + randInt(0, count - 2)) % count;
    if (decoy === idx) decoy = (idx + 1) % count;
    await rows
      .nth(decoy)
      .hover({ timeout: 12_000 })
      .catch(() => {});
    await humanWait(280, 2_000);
  }

  await approachClickLocator(page, rows.nth(idx), { timeout: 14_000 });
}

/** Full Messages → thread → composer → send (used by hello-only and lesson+chat flows). */
export async function runPreplyFlowOnce(
  page: Page,
  text: string,
  messagesUrl: string,
  typing?: PreplyHelloTypingBehavior,
): Promise<void> {
  await page.goto(messagesUrl, { waitUntil: "domcontentloaded" });
  await humanWait(randInt(1_200, 2_800), randInt(3_800, 7_200));
  if (Math.random() < 0.58) {
    await dwellReadPage(page).catch(() => {});
  }

  if (randomChance(0.38, 0.82)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await openMessagesThreadSmart(page);

  const composer = page.getByPlaceholder(/your message/i);
  await composer.waitFor({ state: "visible", timeout: 60_000 });
  if (Math.random() < 0.44) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }
  await warmPreplyComposerBeforeTyping(page, composer);

  await typeLikeHuman(composer, text, typing);
  await humanWait(1_100, 4_400);

  if (Math.random() < randFloat(0.028, 0.068)) {
    await composer.blur().catch(() => {});
    await humanWait(280, 1_800);
    await approachClickLocator(page, composer, { timeout: 12_000 }).catch(
      () => {},
    );
    await humanWait(180, 1_200);
  }

  await composer.press("Enter");
  await humanWait(1_200, 4_200);
}

/** Map lesson timeline → wall delay so the arc fits serverless (not literal 25–110 min). */
export const PREPLY_IN_LESSON_TIMELINE_TARGET_MS = 90_000;

export function compressedLessonTimelineMs(
  atSec: number,
  durationSec: number,
): number {
  const d = Math.max(60, durationSec);
  return Math.round((Math.max(0, atSec) / d) * PREPLY_IN_LESSON_TIMELINE_TARGET_MS);
}

async function sleepUntilEpochMs(targetMs: number): Promise<void> {
  while (Date.now() < targetMs) {
    const left = targetMs - Date.now();
    await new Promise<void>((r) =>
      setTimeout(r, Math.min(60_000, Math.max(1, left))),
    );
  }
}

/**
 * Messages → open thread once → each bubble after compressed `atSec` wait.
 * `anchorEpochMs` is shared across tutor/student so the second leg can catch up.
 */
export async function runPreplyInLessonBubbleSequence(
  page: Page,
  messagesUrl: string,
  anchorEpochMs: number,
  durationSec: number,
  bubbles: readonly { atSec: number; text: string }[],
  typing?: PreplyHelloTypingBehavior,
): Promise<void> {
  const sorted = [...bubbles].sort((a, b) => a.atSec - b.atSec);
  if (sorted.length === 0) return;

  await page.goto(messagesUrl, { waitUntil: "domcontentloaded", timeout: 88_000 });
  await humanWait(randInt(1_200, 2_800), randInt(3_800, 7_200));
  if (Math.random() < 0.58) {
    await dwellReadPage(page).catch(() => {});
  }
  if (randomChance(0.38, 0.82)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await openMessagesThreadSmart(page);

  const composer = page.getByPlaceholder(/your message/i);
  await composer.waitFor({ state: "visible", timeout: 60_000 });
  if (Math.random() < 0.44) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }

  for (const entry of sorted) {
    const raw = normalizeMessageForPreplyComposer(entry.text);
    if (raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
      throw new Error(
        `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
      );
    }
    const target =
      anchorEpochMs + compressedLessonTimelineMs(entry.atSec, durationSec);
    await sleepUntilEpochMs(target);

    await warmPreplyComposerBeforeTyping(page, composer);

    await typeLikeHuman(composer, raw, typing);
    await humanWait(1_100, 4_400);

    if (Math.random() < randFloat(0.028, 0.068)) {
      await composer.blur().catch(() => {});
      await humanWait(280, 1_800);
      await approachClickLocator(page, composer, { timeout: 12_000 }).catch(
        () => {},
      );
      await humanWait(180, 1_200);
    }

    await composer.press("Enter");
    await humanWait(1_200, 4_200);
  }
}

/**
 * Connects over Dolphin CDP, opens Preply Messages, prefers an unread thread when
 * present, otherwise recent rows with jitter, types with human-ish bursts/pauses,
 * sends with Enter. Retries once on failure. Disconnects Playwright when done.
 *
 * Open-profile UI starts **tutor automation first, then student** — never parallel
 * Preply hello on the same narrative beat (avoids “same second” pairing).
 */
export async function runPreplyRecentThreadHello(params: {
  wsEndpoint: string;
  message?: string;
  messagesUrl?: string;
  typing?: PreplyHelloTypingBehavior;
}): Promise<void> {
  const {
    wsEndpoint,
    message = "Hello",
    messagesUrl = DEFAULT_MESSAGES_URL,
    typing,
  } = params;

  const raw = normalizeMessageForPreplyComposer(message);
  if (raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
    throw new Error(
      `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
    );
  }

  const browser = await chromium.connectOverCDP(wsEndpoint);
  let lastError: unknown;
  try {
    for (let attempt = 1; attempt <= MAX_AUTOMATION_ATTEMPTS; attempt++) {
      try {
        const context = browser.contexts()[0] ?? (await browser.newContext());
        const page = await context.newPage();
        page.setDefaultTimeout(120_000);
        try {
          await runPreplyFlowOnce(page, raw, messagesUrl, typing);
          return;
        } finally {
          await page.close().catch(() => {});
        }
      } catch (e) {
        lastError = e;
        if (attempt < MAX_AUTOMATION_ATTEMPTS) {
          await humanWait(1_200, 5_200);
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(String(lastError));
  } finally {
    await browser.close().catch(() => {});
  }
}
