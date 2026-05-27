import { chromium, type Browser, type Locator, type Page } from "playwright-core";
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
} from "@/lib/dolphin/playwright-human-macro";
import { resolvePreplyAutomationContext } from "@/lib/dolphin/preply-automation-context";
import { compressedLessonTimelineMs } from "@/lib/dolphin/preply-in-lesson-timeline";
import {
  ensurePreplyClassroomChatOpen,
  enterPreplyClassroomWithChat,
  findPreplyClassroomPage,
  preparePreplyClassroomChatSurface,
} from "@/lib/dolphin/preply-classroom-chat";

const DEFAULT_MESSAGES_URL = "https://preply.com/en/messages";

const OMNI_HUB = '[data-qa-id="omni-hub"]';
/** First conversation in sidebar (recent-first sort). */
const OMNI_FIRST_THREAD_LINK = `${OMNI_HUB} a[href*="/messages/"]`;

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
export async function warmPreplyComposerBeforeTyping(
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

  const hub = page.locator(OMNI_HUB);
  if (await hub.isVisible({ timeout: 800 }).catch(() => false)) {
    await hub.evaluate((el) => {
      el.scrollBy(0, -Math.floor(12 + Math.random() * 88));
    });
    await humanWait(140, 920);
  }
}

/** Steady chat pace: one WPM band per message, mild jitter (no 6s gaps / machine-gun paste). */
function msPerKeyFromWpm(wpm: number): number {
  return Math.round(12_000 / Math.max(28, wpm));
}

function chatKeyDelayMs(
  baseMs: number,
  inBurst: boolean,
  ch: string,
  prev: string,
): number {
  let d = baseMs * randFloat(0.82, 1.18);
  if (inBurst) d *= randFloat(0.78, 0.95);
  if (ch === " ") d *= randFloat(0.88, 1.05);
  if (/[.,;:!?]/.test(prev)) d *= randFloat(1.05, 1.28);
  return Math.min(320, Math.max(72, Math.round(d)));
}

/**
 * Chat-like typing via page.keyboard (stable on Preply's controlled textarea).
 * Avoids locator.pressSequentially(char) per key — that interleaves badly with React.
 */
export async function typeLikeHuman(
  page: Page,
  composer: Locator,
  text: string,
  behavior?: PreplyHelloTypingBehavior,
): Promise<void> {
  const wpm = randFloat(40, 55);
  const baseMs = msPerKeyFromWpm(wpm);
  const typoOn = Boolean(behavior?.simulateTypoCorrections);

  await composer.focus();
  await humanWait(80, 220);

  if (!typoOn) {
    const delay = Math.max(42, Math.min(98, baseMs));
    await composer.pressSequentially(text, { delay });
    return;
  }

  const typoProb = randFloat(0.003, 0.008);
  const tokens = text.split(/(\s+)/);
  let prev = " ";

  for (const token of tokens) {
    if (!token) continue;

    if (/^\s+$/.test(token)) {
      for (const ch of token) {
        const delay = chatKeyDelayMs(baseMs, true, ch, prev);
        await page.keyboard.type(ch, { delay });
        prev = ch;
        if (ch === " " && Math.random() < 0.18) {
          await humanWait(100, 280);
        }
        if (ch === "\n") {
          await humanWait(280, 620);
        }
      }
      continue;
    }

    for (let i = 0; i < token.length; i++) {
      const ch = token[i]!;
      if (
        typoOn &&
        /[a-z]/.test(ch) &&
        NEIGHBOR_QWERTY[ch] &&
        Math.random() < typoProb
      ) {
        const wrong = NEIGHBOR_QWERTY[ch]!;
        await page.keyboard.type(wrong, {
          delay: chatKeyDelayMs(baseMs, true, wrong, prev),
        });
        await humanWait(80, 220);
        await page.keyboard.press("Backspace");
        await humanWait(60, 180);
      }
      const delay = chatKeyDelayMs(baseMs, true, ch, prev);
      await page.keyboard.type(ch, { delay });
      prev = ch;
    }

    if (/[.!?]$/.test(token) && Math.random() < 0.5) {
      await humanWait(280, 720);
    } else if (Math.random() < 0.14) {
      await humanWait(120, 320);
    }
  }
}

/** Scroll Preply Messages sidebar to the top (recent threads). */
async function scrollMessagesSidebarToTop(page: Page): Promise<void> {
  await page.locator(OMNI_HUB).evaluate((root) => {
    const visit = (el: HTMLElement | null) => {
      while (el) {
        if (el.scrollHeight > el.clientHeight + 4) {
          el.scrollTop = 0;
        }
        el = el.parentElement;
      }
    };
    visit(root as HTMLElement);
    root.querySelectorAll("*").forEach((node) => {
      if (
        node instanceof HTMLElement &&
        node.scrollHeight > node.clientHeight + 4
      ) {
        node.scrollTop = 0;
      }
    });
  });
}

/**
 * Open the first (most recent) thread without Playwright scroll-into-view
 * (which was scrolling the list to the bottom).
 */
async function openMessagesThreadSmart(page: Page): Promise<void> {
  const hub = page.locator(OMNI_HUB);
  await hub.waitFor({ state: "visible", timeout: 90_000 });
  await page
    .locator(OMNI_FIRST_THREAD_LINK)
    .first()
    .waitFor({ state: "attached", timeout: 75_000 });

  const composer = page.getByPlaceholder(/your message/i);

  for (let attempt = 0; attempt < 3; attempt++) {
    await scrollMessagesSidebarToTop(page);
    await humanWait(220, 700);

    const clicked = await page.evaluate(() => {
      const hubEl = document.querySelector('[data-qa-id="omni-hub"]');
      if (!hubEl) return false;
      const link = hubEl.querySelector<HTMLAnchorElement>(
        'a[href*="/messages/"]',
      );
      if (!link) return false;
      link.click();
      return true;
    });
    if (!clicked) {
      throw new Error("No Messages thread link in omni-hub.");
    }

    await humanWait(350, 1_400);
    try {
      await composer.waitFor({ state: "visible", timeout: 22_000 });
      return;
    } catch {
      /* scroll top + retry */
    }
  }

  throw new Error(
    "Could not open the first Messages thread (composer did not appear).",
  );
}

/** Full Messages → thread → composer → send (used by hello-only and lesson+chat flows). */
export async function runPreplyFlowOnce(
  page: Page,
  text: string,
  messagesUrl: string,
  typing?: PreplyHelloTypingBehavior,
): Promise<void> {
  await page.goto(messagesUrl, { waitUntil: "domcontentloaded" });
  await humanWait(randInt(1_200, 2_800), randInt(2_400, 5_200));
  await openMessagesThreadSmart(page);

  const composer = page.getByPlaceholder(/your message/i);
  await composer.waitFor({ state: "visible", timeout: 60_000 });
  if (Math.random() < 0.44) {
    await dwellReadPage(page, { weight: "light" }).catch(() => {});
  }
  await warmPreplyComposerBeforeTyping(page, composer);

  await typeLikeHuman(page, composer, text, typing);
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

export async function sendPreplyClassroomChatBubble(
  page: Page,
  text: string,
  typing?: PreplyHelloTypingBehavior,
): Promise<void> {
  const raw = normalizeMessageForPreplyComposer(text);
  const composer = await ensurePreplyClassroomChatOpen(page);
  await warmPreplyComposerBeforeTyping(page, composer);
  await typeLikeHuman(page, composer, raw, typing);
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

/** One timed bubble on an already-open Dolphin profile (in-classroom chat only). */
export async function runPreplySendOneInLessonBubble(params: {
  wsEndpoint: string;
  dolphinProfileId: string;
  /** @deprecated Ignored — chat stays in the live lesson UI, not /messages. */
  messagesUrl?: string;
  text: string;
  typing?: PreplyHelloTypingBehavior;
  preplyLocale?: string;
}): Promise<void> {
  const { acquirePreplyLessonPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );
  const lo = (params.preplyLocale ?? "en")
    .replace(/[^a-z]/gi, "")
    .slice(0, 2)
    .toLowerCase();
  const locale = lo.length === 2 ? lo : "en";
  const startUrl = `https://preply.com/${locale}/home`;

  const browser = await chromium.connectOverCDP(params.wsEndpoint);
  try {
    const context = await resolvePreplyAutomationContext(browser);
    const { findPreplyLessonShellPage } = await import(
      "@/lib/dolphin/preply-automation-page"
    );
    let page = await findPreplyClassroomPage(context);
    if (!page) {
      page =
        findPreplyLessonShellPage(context) ??
        (await acquirePreplyLessonPage(context, startUrl));
      page = await enterPreplyClassroomWithChat(page, {
        locale,
        maxAttempts: 3,
      });
    } else {
      try {
        await ensurePreplyClassroomChatOpen(page, {
          composerTimeoutMs: 18_000,
        });
      } catch {
        page = await enterPreplyClassroomWithChat(page, {
          locale,
          maxAttempts: 3,
        });
      }
    }

    await sendPreplyClassroomChatBubble(page, params.text, params.typing);
  } finally {
    await browser.close().catch(() => {});
  }
}

export {
  compressedLessonTimelineMs,
  PREPLY_IN_LESSON_TIMELINE_TARGET_MS,
} from "@/lib/dolphin/preply-in-lesson-timeline";

export async function sleepUntilEpochMs(targetMs: number): Promise<void> {
  if (!Number.isFinite(targetMs)) return;
  const cap = Math.min(targetMs, Number.MAX_SAFE_INTEGER);
  while (Date.now() < cap) {
    const left = cap - Date.now();
    const ms = Math.min(60_000, Math.max(1, Math.floor(left)));
    await new Promise<void>((r) => setTimeout(r, ms));
  }
}

export type PreplyInLessonTimelineBubble = {
  role: "teacher" | "student";
  atSec: number;
  text: string;
};

/**
 * Two Dolphin profiles stay open; bubbles follow **global timeline order**.
 * Bubbles that share the same `atSec` are sent on tutor/student browsers with a
 * short stagger (never parallel typing — avoids CDP races and garbled composers).
 * Otherwise sequential with role-change pauses and minimum gaps between sends.
 */
export async function runPreplyInLessonPairedInterleaved(params: {
  tutorWsEndpoint: string;
  studentWsEndpoint: string;
  tutorStartUrl: string;
  studentStartUrl: string;
  messagesUrl: string;
  anchorEpochMs: number;
  durationSec: number;
  timeline: readonly PreplyInLessonTimelineBubble[];
  typing?: PreplyHelloTypingBehavior;
  tutorProfileId?: string;
  studentProfileId?: string;
}): Promise<void> {
  const tutorWs = params.tutorWsEndpoint.trim();
  const studentWs = params.studentWsEndpoint.trim();
  if (!tutorWs || !studentWs) {
    throw new Error("Missing tutor or student CDP wsEndpoint for paired Preply automation.");
  }

  const [ct, cs] = await Promise.allSettled([
    chromium.connectOverCDP(tutorWs),
    chromium.connectOverCDP(studentWs),
  ]);
  const connectFails: string[] = [];
  if (ct.status === "rejected") {
    connectFails.push(
      `tutor CDP: ${
        ct.reason instanceof Error ? ct.reason.message : String(ct.reason)
      }`,
    );
  }
  if (cs.status === "rejected") {
    connectFails.push(
      `student CDP: ${
        cs.reason instanceof Error ? cs.reason.message : String(cs.reason)
      }`,
    );
  }
  if (connectFails.length > 0) {
    if (ct.status === "fulfilled") await ct.value.close().catch(() => {});
    if (cs.status === "fulfilled") await cs.value.close().catch(() => {});
    throw new Error(
      `Could not attach Playwright to Dolphin (${connectFails.join("; ")}).`,
    );
  }
  const tutorBrowser = (ct as PromiseFulfilledResult<Browser>).value;
  const studentBrowser = (cs as PromiseFulfilledResult<Browser>).value;
  try {
    const [tutorRes, studentRes] = await Promise.allSettled([
      preparePreplyClassroomChatSurface(tutorBrowser, params.tutorStartUrl),
      preparePreplyClassroomChatSurface(
        studentBrowser,
        params.studentStartUrl,
      ),
    ]);
    const prepErrors: string[] = [];
    if (tutorRes.status === "rejected") {
      prepErrors.push(
        `tutor: ${
          tutorRes.reason instanceof Error
            ? tutorRes.reason.message
            : String(tutorRes.reason)
        }`,
      );
    }
    if (studentRes.status === "rejected") {
      prepErrors.push(
        `student: ${
          studentRes.reason instanceof Error
            ? studentRes.reason.message
            : String(studentRes.reason)
        }`,
      );
    }
    if (prepErrors.length > 0) {
      throw new Error(
        `Could not open Preply classroom chat on both profiles (${prepErrors.join("; ")}).`,
      );
    }
    const tutorChatPage = (tutorRes as PromiseFulfilledResult<Page>).value;
    const studentChatPage = (studentRes as PromiseFulfilledResult<Page>).value;

    const entries = params.timeline.map((m, i) => ({ ...m, i }));
    entries.sort((a, b) => a.atSec - b.atSec || a.i - b.i);

    async function sendOneInLessonBubble(
      entry: (typeof entries)[number],
    ): Promise<void> {
      try {
        const raw = normalizeMessageForPreplyComposer(entry.text);
        if (raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
          throw new Error(
            `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
          );
        }
        const page =
          entry.role === "teacher" ? tutorChatPage : studentChatPage;
        await sendPreplyClassroomChatBubble(page, raw, params.typing);
      } catch (err) {
        const base = err instanceof Error ? err.message : String(err);
        throw new Error(`[${entry.role}] ${base}`);
      }
    }

    let prevRole: "teacher" | "student" | null = null;
    let nextEarliestMs = params.anchorEpochMs;
    let idx = 0;

    while (idx < entries.length) {
      const first = entries[idx]!;
      const wave: typeof entries = [first];
      let j = idx + 1;
      while (j < entries.length && entries[j]!.atSec === first.atSec) {
        wave.push(entries[j]!);
        j += 1;
      }

      const naturalTarget =
        params.anchorEpochMs +
        compressedLessonTimelineMs(first.atSec, params.durationSec);
      const targetMs = Math.max(naturalTarget, nextEarliestMs);
      await sleepUntilEpochMs(targetMs);

      if (wave.length === 1) {
        const entry = wave[0]!;
        if (prevRole !== null && prevRole !== entry.role) {
          await humanWait(randInt(900, 2_400), randInt(2_800, 5_200));
        }
        await sendOneInLessonBubble(entry);
        prevRole = entry.role;
      } else {
        const failures: string[] = [];
        for (let wi = 0; wi < wave.length; wi++) {
          if (wi > 0) {
            await humanWait(randInt(1_800, 4_500), randInt(3_200, 6_800));
          }
          try {
            await sendOneInLessonBubble(wave[wi]!);
          } catch (err) {
            const role = wave[wi]!.role;
            const reason = err instanceof Error ? err.message : String(err);
            failures.push(`${role}: ${reason}`);
          }
        }
        if (failures.length > 0) {
          throw new Error(
            `In-lesson send failed (${failures.join("; ")}).`,
          );
        }
        prevRole = wave[wave.length - 1]!.role;
      }

      nextEarliestMs = Date.now() + randomPauseMs(4_800, 12_500);
      idx = j;
    }
  } finally {
    await tutorBrowser.close().catch(() => {});
    await studentBrowser.close().catch(() => {});
  }
}

/**
 * In-classroom chat only — each bubble after compressed `atSec` wait.
 * `anchorEpochMs` is shared across tutor/student so the second leg can catch up.
 */
export async function runPreplyInLessonBubbleSequence(
  page: Page,
  _messagesUrl: string | undefined,
  anchorEpochMs: number,
  durationSec: number,
  bubbles: readonly { atSec: number; text: string }[],
  typing?: PreplyHelloTypingBehavior,
): Promise<void> {
  const sorted = [...bubbles].sort((a, b) => a.atSec - b.atSec);
  if (sorted.length === 0) return;

  await ensurePreplyClassroomChatOpen(page);

  let nextEarliestMs = anchorEpochMs;
  for (const entry of sorted) {
    const raw = normalizeMessageForPreplyComposer(entry.text);
    if (raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
      throw new Error(
        `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
      );
    }
    const naturalTarget =
      anchorEpochMs + compressedLessonTimelineMs(entry.atSec, durationSec);
    const target = Math.max(naturalTarget, nextEarliestMs);
    await sleepUntilEpochMs(target);

    await sendPreplyClassroomChatBubble(page, raw, typing);
    nextEarliestMs = Date.now() + randomPauseMs(4_200, 11_500);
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
  /** Dolphin profile id — for CDP attach / cache keys. */
  dolphinProfileId?: string;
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

  const { acquirePreplyMessagesPage } = await import(
    "@/lib/dolphin/preply-automation-page"
  );

  const browser = await chromium.connectOverCDP(wsEndpoint);
  let lastError: unknown;
  let messagesPage: Page | null = null;
  try {
    for (let attempt = 1; attempt <= MAX_AUTOMATION_ATTEMPTS; attempt++) {
      try {
        const context = await resolvePreplyAutomationContext(browser);
        messagesPage = await acquirePreplyMessagesPage(
          context,
          messagesUrl,
          messagesPage,
        );
        messagesPage.setDefaultTimeout(120_000);
        await runPreplyFlowOnce(messagesPage, raw, messagesUrl, typing);
        return;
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
