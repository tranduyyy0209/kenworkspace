import type { Locator, Page } from "playwright-core";
import {
  randFloat,
  randInt,
  randomChance,
  randomPauseMs,
} from "@/lib/dolphin/human-random";

async function sleepHuman(msMin: number, msMax: number): Promise<void> {
  await new Promise((r) => setTimeout(r, randomPauseMs(msMin, msMax)));
}

/** Curved mouse path + short idle; call before/after sensitive steps. */
export async function wiggleMouseHuman(page: Page): Promise<void> {
  const n = randInt(2, 6);
  for (let i = 0; i < n; i++) {
    const x = randInt(32, 1_180);
    const y = randInt(48, 760);
    const steps = randInt(5, 28);
    await page.mouse.move(x, y, { steps }).catch(() => {});
    await new Promise((r) =>
      setTimeout(r, randomPauseMs(80, 1_200)),
    );
  }
}

const NEIGHBOR_QWERTY: Partial<Record<string, string>> = {
  a: "s",
  e: "r",
  h: "j",
  i: "o",
  m: "n",
  n: "m",
  o: "i",
  r: "t",
  s: "a",
  t: "y",
  u: "y",
  g: "h",
  l: "k",
  c: "v",
  d: "s",
  p: "o",
  b: "v",
  w: "q",
  q: "w",
  z: "x",
  x: "z",
};

type TypingProfile = {
  allowTypos: boolean;
  allowPasteBurst: boolean;
  typoProb: [number, number];
  pasteProb: [number, number];
  /** Inter-key delay sampling (ms) before each character. */
  delayLo: [number, number];
  delayHi: [number, number];
  /** Occasional long “thinking” pause between keys. */
  longPauseProb: [number, number];
  longPauseMs: [number, number];
  /** Extra pause at word/symbol boundaries (@, ., space). */
  boundaryPauseProb: [number, number];
  /** Short burst of faster keys, then slow again. */
  burstProb: [number, number];
  burstKeysMin: number;
  burstKeysMax: number;
  burstDelayScale: number;
  wiggleEveryKeys: [number, number];
  wiggleChance: [number, number];
  /** After every N consecutive digits, add a short “reading PAN” pause (checkout). */
  pauseEveryNDigits?: number;
};

const PROFILE_EMAIL: TypingProfile = {
  allowTypos: true,
  allowPasteBurst: true,
  typoProb: [0.016, 0.034],
  pasteProb: [0.01, 0.026],
  delayLo: [105, 165],
  delayHi: [300, 580],
  longPauseProb: [0.1, 0.2],
  longPauseMs: [480, 3_200],
  boundaryPauseProb: [0.24, 0.4],
  burstProb: [0.16, 0.3],
  burstKeysMin: 2,
  burstKeysMax: 5,
  burstDelayScale: 0.55,
  wiggleEveryKeys: [4, 10],
  wiggleChance: [0.14, 0.3],
};

/** Preply Messages / catalog composer — typos + paste bursts on long text. */
const PROFILE_COMPOSER: TypingProfile = {
  allowTypos: true,
  allowPasteBurst: true,
  typoProb: [0.01, 0.024],
  pasteProb: [0.012, 0.03],
  delayLo: [110, 175],
  delayHi: [320, 620],
  longPauseProb: [0.12, 0.22],
  longPauseMs: [520, 3_600],
  boundaryPauseProb: [0.28, 0.44],
  burstProb: [0.14, 0.28],
  burstKeysMin: 3,
  burstKeysMax: 7,
  burstDelayScale: 0.52,
  wiggleEveryKeys: [5, 12],
  wiggleChance: [0.16, 0.32],
};

/** In-lesson bubble: human pace, no typo/paste (React composer stability). */
const PROFILE_CHAT_EXACT: TypingProfile = {
  allowTypos: false,
  allowPasteBurst: false,
  typoProb: [0, 0],
  pasteProb: [0, 0],
  delayLo: [100, 160],
  delayHi: [310, 600],
  longPauseProb: [0.1, 0.18],
  longPauseMs: [400, 2_400],
  boundaryPauseProb: [0.2, 0.36],
  burstProb: [0.08, 0.16],
  burstKeysMin: 2,
  burstKeysMax: 4,
  burstDelayScale: 0.6,
  wiggleEveryKeys: [6, 14],
  wiggleChance: [0.1, 0.22],
};

const PROFILE_PASSWORD: TypingProfile = {
  allowTypos: false,
  allowPasteBurst: false,
  typoProb: [0, 0],
  pasteProb: [0, 0],
  delayLo: [120, 185],
  delayHi: [340, 620],
  longPauseProb: [0.14, 0.26],
  longPauseMs: [380, 2_400],
  boundaryPauseProb: [0.1, 0.2],
  burstProb: [0.1, 0.2],
  burstKeysMin: 2,
  burstKeysMax: 4,
  burstDelayScale: 0.62,
  wiggleEveryKeys: [3, 8],
  wiggleChance: [0.1, 0.24],
};

const PROFILE_OTP: TypingProfile = {
  allowTypos: false,
  allowPasteBurst: false,
  typoProb: [0, 0],
  pasteProb: [0, 0],
  delayLo: [110, 165],
  delayHi: [380, 720],
  longPauseProb: [0.18, 0.32],
  longPauseMs: [280, 1_650],
  boundaryPauseProb: [0.08, 0.16],
  burstProb: [0.06, 0.14],
  burstKeysMin: 2,
  burstKeysMax: 3,
  burstDelayScale: 0.7,
  wiggleEveryKeys: [2, 5],
  wiggleChance: [0.08, 0.18],
};

/** Card number / expiry / CVV (Skyflow); no typos, digit-group paste burst on long PAN. */
const PROFILE_CHECKOUT: TypingProfile = {
  allowTypos: false,
  allowPasteBurst: true,
  typoProb: [0, 0],
  pasteProb: [0.02, 0.05],
  delayLo: [110, 175],
  delayHi: [340, 640],
  longPauseProb: [0.14, 0.26],
  longPauseMs: [400, 2_400],
  boundaryPauseProb: [0.2, 0.34],
  burstProb: [0.12, 0.22],
  burstKeysMin: 3,
  burstKeysMax: 5,
  burstDelayScale: 0.55,
  wiggleEveryKeys: [3, 6],
  wiggleChance: [0.12, 0.26],
  pauseEveryNDigits: 4,
};

export type HumanTypingPace = "fast" | "normal" | "careful";

/** Default `normal` (human). `fast` for bulk speed; `careful` for max delay + typo rate. */
export function resolveHumanTypingPace(): HumanTypingPace {
  const v = process.env.DOLPHIN_HUMAN_TYPING_PACE?.trim().toLowerCase();
  if (v === "fast") return "fast";
  if (v === "careful" || v === "slow") return "careful";
  if (v === "normal") return "normal";
  return "normal";
}

function scaleProfile(base: TypingProfile, pace: HumanTypingPace): TypingProfile {
  if (pace === "careful") return base;
  const scale = pace === "normal" ? 0.62 : 0.36;
  const mul = (n: number) => Math.max(12, Math.round(n * scale));
  return {
    ...base,
    typoProb:
      pace === "fast" && base.allowTypos
        ? [0.004, 0.012]
        : base.typoProb,
    pasteProb:
      pace === "fast" && base.allowPasteBurst
        ? [0.003, 0.01]
        : base.pasteProb,
    delayLo: [mul(base.delayLo[0]), mul(base.delayLo[1])],
    delayHi: [mul(base.delayHi[0]), mul(base.delayHi[1])],
    longPauseProb: [
      base.longPauseProb[0] * (pace === "fast" ? 0.35 : 0.55),
      base.longPauseProb[1] * (pace === "fast" ? 0.45 : 0.65),
    ],
    longPauseMs: [
      mul(base.longPauseMs[0]),
      mul(base.longPauseMs[1]),
    ],
    boundaryPauseProb: [
      base.boundaryPauseProb[0] * (pace === "fast" ? 0.4 : 0.65),
      base.boundaryPauseProb[1] * (pace === "fast" ? 0.5 : 0.75),
    ],
    burstProb: [
      base.burstProb[0] * (pace === "fast" ? 0.5 : 0.75),
      base.burstProb[1] * (pace === "fast" ? 0.65 : 0.85),
    ],
    wiggleChance: [
      base.wiggleChance[0] * (pace === "fast" ? 0.35 : 0.6),
      base.wiggleChance[1] * (pace === "fast" ? 0.45 : 0.7),
    ],
  };
}

function profileEmail() {
  return scaleProfile(PROFILE_EMAIL, resolveHumanTypingPace());
}
function profilePassword() {
  return scaleProfile(PROFILE_PASSWORD, resolveHumanTypingPace());
}
function profileOtp() {
  return scaleProfile(PROFILE_OTP, resolveHumanTypingPace());
}
function profileCheckout() {
  return scaleProfile(PROFILE_CHECKOUT, resolveHumanTypingPace());
}
function profileComposer() {
  return scaleProfile(PROFILE_COMPOSER, resolveHumanTypingPace());
}
function profileChatExact() {
  return scaleProfile(PROFILE_CHAT_EXACT, resolveHumanTypingPace());
}

function sampleInterKeyDelayMs(
  profile: TypingProfile,
  prev: string,
  ch: string,
  inBurst: boolean,
): number {
  let lo = randInt(profile.delayLo[0], profile.delayLo[1]);
  let hi = randInt(profile.delayHi[0], profile.delayHi[1]);
  if (inBurst) {
    lo = Math.round(lo * profile.burstDelayScale);
    hi = Math.round(hi * profile.burstDelayScale);
  }
  if (ch === " " || ch === "@" || ch === "/") {
    lo += randInt(40, 120);
    hi += randInt(80, 280);
  }
  if (/[._-]/.test(ch)) {
    lo += randInt(25, 90);
    hi += randInt(60, 200);
  }
  if (/[.,;:!?]/.test(prev)) {
    lo += randInt(30, 110);
    hi += randInt(70, 240);
  }
  if (/[0-9]/.test(ch) && /[0-9]/.test(prev)) {
    lo = Math.max(70, lo - randInt(10, 45));
    hi = Math.max(lo + 40, hi - randInt(20, 80));
  }
  const u = Math.random();
  if (u < randFloat(0.04, 0.09)) return randInt(35, 160);
  if (u < randFloat(0.1, 0.18)) return randInt(520, 2_200);
  return randomPauseMs(lo, hi);
}

async function selectAllShortcut(page: Page): Promise<void> {
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${mod}+a`).catch(() => {});
}

async function focusFieldBackground(field: Locator): Promise<void> {
  await field
    .evaluate((el) => {
      if (el instanceof HTMLElement) {
        el.focus({ preventScroll: true });
      }
    })
    .catch(() => {});
  await sleepHuman(50, 220);
}

async function focusFieldHuman(field: Locator, page?: Page): Promise<void> {
  if (page) {
    const box = await field.boundingBox().catch(() => null);
    if (box && randomChance(0.45, 0.88)) {
      const tx = Math.max(
        4,
        Math.min(
          box.x + box.width - 4,
          box.x + randInt(4, Math.max(8, Math.floor(box.width * 0.85))),
        ),
      );
      const ty = Math.max(
        4,
        Math.min(
          box.y + box.height - 4,
          box.y + randInt(3, Math.max(6, Math.floor(box.height * 0.7))),
        ),
      );
      await page.mouse.move(tx, ty, { steps: randInt(8, 26) }).catch(() => {});
      await sleepHuman(60, 520);
    }
  }
  if (randomChance(0.05, 0.12)) {
    await field.dblclick({ timeout: 6_000 }).catch(() => field.click());
  } else {
    await field.click({ timeout: 6_000 }).catch(() => {});
  }
  await sleepHuman(90, 780);
  if (page && randomChance(0.08, 0.2)) {
    await field.blur().catch(() => {});
    await sleepHuman(120, 640);
    await field.click({ timeout: 5_000 }).catch(() => {});
    await sleepHuman(70, 420);
  }
}

/** Select all + delete + fill — for autofill / saved values (Preply login, etc.). */
export async function clearFieldThoroughly(
  field: Locator,
  page: Page,
): Promise<void> {
  await field.click({ timeout: 5_000 }).catch(() => {});
  await selectAllShortcut(page);
  await sleepHuman(50, 320);
  await page.keyboard.press("Backspace").catch(() => {});
  await sleepHuman(40, 280);
  await field.fill("").catch(() => {});

  let left = await field.inputValue().catch(() => "");
  if (left) {
    await field.fill("").catch(() => {});
    left = await field.inputValue().catch(() => "");
  }
  if (left) {
    await field.click({ clickCount: 3, timeout: 5_000 }).catch(() => {});
    await page.keyboard.press("Backspace").catch(() => {});
    await field.fill("").catch(() => {});
  }
  await sleepHuman(40, 220);
}

/** Clear without instant `.fill("")` when possible (Google watches input timing). */
export async function clearFieldHuman(
  field: Locator,
  page?: Page,
): Promise<void> {
  const existing = await field.inputValue().catch(() => "");
  if (existing.length > 0) {
    if (page) {
      await clearFieldThoroughly(field, page);
      return;
    }
    await field.fill("").catch(() => {});
    await sleepHuman(40, 220);
    return;
  }

  await sleepHuman(20, 80);
}

async function pressCharHuman(field: Locator, ch: string): Promise<void> {
  if (ch === "\n") {
    await field.press("Enter").catch(() => {});
    return;
  }
  await field.pressSequentially(ch, { delay: 0 });
}

/**
 * Core keystroke loop: per-key delay (not fixed-interval pressSequentially),
 * typos, paste-like bursts, mouse wiggles, boundary pauses.
 */
async function typeTextHuman(
  field: Locator,
  text: string,
  page: Page | undefined,
  profile: TypingProfile,
  opts?: { background?: boolean },
): Promise<void> {
  if (!text) return;

  if (!opts?.background && page && randomChance(0.38, 0.82)) {
    await wiggleMouseHuman(page);
  }
  if (opts?.background) {
    await focusFieldBackground(field);
  } else {
    await focusFieldHuman(field, page);
  }
  await clearFieldHuman(field, page);
  await sleepHuman(120, 920);

  let prev = " ";
  let burstLeft = 0;
  let keysSinceWiggle = 0;
  let digitStreak = 0;
  const wiggleEvery = randInt(
    profile.wiggleEveryKeys[0],
    profile.wiggleEveryKeys[1],
  );

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (burstLeft <= 0 && randomChance(...profile.burstProb)) {
      burstLeft = randInt(profile.burstKeysMin, profile.burstKeysMax);
    }

    if (
      profile.allowPasteBurst &&
      text.length >= 12 &&
      i >= 3 &&
      i < text.length - 3 &&
      randomChance(...profile.pasteProb)
    ) {
      const room = Math.min(22, text.length - i);
      const chunkLen =
        room >= 9 ? randInt(6, Math.min(16, room)) : 0;
      if (chunkLen >= 6) {
        const chunk = text.slice(i, i + chunkLen);
        for (let j = 0; j < chunk.length; j++) {
          await sleepHuman(18, 95);
          await pressCharHuman(field, chunk[j]!);
        }
        await sleepHuman(280, 1_400);
        if (Math.random() < randFloat(0.2, 0.42) && chunkLen >= 4) {
          await field.press("Backspace").catch(() => {});
          await sleepHuman(60, 380);
          await sleepHuman(90, 520);
          await pressCharHuman(field, text[i + chunkLen - 1]!);
        }
        i += chunkLen - 1;
        prev = text[i] ?? " ";
        burstLeft = 0;
        continue;
      }
    }

    if (randomChance(...profile.longPauseProb)) {
      await sleepHuman(profile.longPauseMs[0], profile.longPauseMs[1]);
    }

    if (
      (ch === "@" || ch === "." || ch === " " || ch === "/") &&
      randomChance(...profile.boundaryPauseProb)
    ) {
      await sleepHuman(180, 1_350);
    }

    if (
      profile.allowTypos &&
      /[a-z]/i.test(ch) &&
      NEIGHBOR_QWERTY[ch.toLowerCase()] &&
      randomChance(...profile.typoProb)
    ) {
      const wrong = NEIGHBOR_QWERTY[ch.toLowerCase()]!;
      await sleepHuman(40, 280);
      await pressCharHuman(field, wrong);
      await sleepHuman(70, 420);
      await field.press("Backspace").catch(() => {});
      await sleepHuman(50, 320);
    }

    const inBurst = burstLeft > 0;
    await new Promise((r) =>
      setTimeout(
        r,
        sampleInterKeyDelayMs(profile, prev, ch, inBurst),
      ),
    );
    await pressCharHuman(field, ch);
    prev = ch;
    if (burstLeft > 0) burstLeft -= 1;

    if (/[0-9]/.test(ch)) {
      digitStreak += 1;
      const n = profile.pauseEveryNDigits;
      if (n && digitStreak > 0 && digitStreak % n === 0) {
        await sleepHuman(240, 1_050);
      }
    } else {
      digitStreak = 0;
    }

    keysSinceWiggle += 1;
    if (
      page &&
      !opts?.background &&
      keysSinceWiggle >= wiggleEvery &&
      randomChance(...profile.wiggleChance)
    ) {
      await wiggleMouseHuman(page);
      keysSinceWiggle = 0;
    }
  }

  await sleepHuman(160, 1_100);
  if (page && randomChance(0.12, 0.32)) {
    await wiggleMouseHuman(page);
  }
}

/**
 * Human-ish typing for email / display name (Google identifier, Preply name).
 */
export async function typeEmailOrDisplayNameHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profileEmail());
}

/** Slower, uneven rhythm; never injects wrong characters. */
export async function typePasswordHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profilePassword());
}

async function clearFieldQuick(field: Locator, page: Page): Promise<void> {
  await field.click({ timeout: 5_000 }).catch(() => {});
  await selectAllShortcut(page);
  await page.keyboard.press("Backspace").catch(() => {});
  await field.fill("").catch(() => {});
}

/**
 * Preply /login panel — form is already open; user is waiting on screen.
 * ~50–80 ms/char via pressSequentially (no typos, wiggles, or multi-second pauses).
 */
export async function typePreplyLoginField(
  field: Locator,
  text: string,
  page: Page,
): Promise<void> {
  if (!text) return;
  await clearFieldQuick(field, page);
  await field.pressSequentially(text, { delay: randInt(48, 78) });
  await sleepHuman(50, 110);
}

/** TOTP / numeric code: uneven timing, no typos. */
export async function typeOtpHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profileOtp());
}

/** Preply Skyflow checkout + similar payment fields (card, expiry, CVV). */
export async function typeCheckoutFieldHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profileCheckout());
}

/** Poll until a text field's value matches (React/textarea can lag behind keystrokes). */
export async function waitForLocatorInputValue(
  field: Locator,
  expected: string,
  timeoutMs = 45_000,
): Promise<void> {
  const target = expected.trim();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = (await field.inputValue().catch(() => "")).trim();
    if (current === target) return;
    await new Promise((r) => setTimeout(r, 120));
  }
  const final = (await field.inputValue().catch(() => "")).trim();
  throw new Error(
    `Field value incomplete after ${timeoutMs}ms (got ${final.length} chars, expected ${target.length}).`,
  );
}

/** Instant paste — no human typing delays (smail1s OAuth line, etc.). */
export async function pasteFieldText(
  field: Locator,
  text: string,
  timeoutMs = 10_000,
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;
  await field.click({ timeout: 8_000 });
  await field.fill(trimmed);
  await waitForLocatorInputValue(field, trimmed, timeoutMs);
}

/** Long paste lines (OAuth notes, smail1s `#data`) — paste-like insert; wait for full value. */
export async function typeCredentialLineHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  if (!text) return;

  const pg = page ?? field.page();
  if (pg && randomChance(0.15, 0.45)) {
    await wiggleMouseHuman(pg);
  }
  await focusFieldHuman(field, pg);
  await clearFieldHuman(field, pg);
  await sleepHuman(180, 820);

  const pace = resolveHumanTypingPace();
  const timeoutMs = pace === "fast" ? 30_000 : 60_000;

  // insertText pastes the exact string (no Shift+!/*/$ typos from keyboard layout).
  if (pg) {
    await pg.keyboard.insertText(text);
  } else {
    await field.fill(text);
  }
  await sleepHuman(220, 900);

  const current = (await field.inputValue().catch(() => "")).trim();
  if (current !== text.trim()) {
    await clearFieldHuman(field, pg);
    await sleepHuman(80, 240);
    await field.fill(text);
    await sleepHuman(180, 520);
  }

  await waitForLocatorInputValue(field, text, timeoutMs);
}

/** Preply chat / catalog message composers (typos + corrections). */
export async function typeComposerMessageHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profileComposer());
}

/**
 * In-lesson chat bubble: human delays, no typo/paste (exact text for React).
 * Set `simulateTypoCorrections: false` on hello typing behavior.
 */
export async function typeChatExactHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  await typeTextHuman(field, text, page, profileChatExact());
}

/** In-lesson bubble: human keystroke pacing without mouse clicks or window focus. */
export async function typeChatExactBackground(
  field: Locator,
  text: string,
): Promise<void> {
  await typeTextHuman(field, text, undefined, profileChatExact(), {
    background: true,
  });
}
