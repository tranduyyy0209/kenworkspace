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
  const n = randInt(1, 5);
  for (let i = 0; i < n; i++) {
    const x = randInt(32, 1_180);
    const y = randInt(48, 760);
    const steps = randInt(4, 22);
    await page.mouse.move(x, y, { steps }).catch(() => {});
    await new Promise((r) =>
      setTimeout(r, randomPauseMs(60, 980)),
    );
  }
}

/** Adjacent-key mistype (low rate); only for non-secret text. */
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
};

function nextCredentialKeyDelayMs(prev: string, ch: string): number {
  const scale = randFloat(0.82, 1.28);
  let lo = Math.round(55 * scale);
  let hi = Math.round(215 * scale);
  if (ch === " " || ch === "@") {
    lo = Math.round(88 * scale);
    hi = Math.round(295 * scale);
  }
  if (/[._-]/.test(ch)) {
    lo = Math.round(62 * scale);
    hi = Math.round(215 * scale);
  }
  if (/[.,;:!?]/.test(prev)) {
    lo += randInt(25, 95);
    hi += randInt(55, 220);
  }
  const u = Math.random();
  if (u < randFloat(0.06, 0.12)) return randInt(22, 135);
  if (u < randFloat(0.14, 0.22)) return randInt(320, 1_650);
  if (u < randFloat(0.22, 0.3)) return randInt(200, 1_120);
  return randInt(lo, hi);
}

/**
 * Human-ish typing for email / display name: variable pace, occasional
 * thinking pauses, rare adjacent-key typo + fix, optional short burst
 * (paste-like). Not for passwords or OTP.
 */
export async function typeEmailOrDisplayNameHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  if (page && randomChance(0.35, 0.82)) {
    await wiggleMouseHuman(page);
  }
  await field.click({ timeout: 5_000 }).catch(() => {});
  await field.fill("");

  let prev = " ";
  let burstLeft = randInt(2, 7);
  const pasteProb = randFloat(0.018, 0.042);
  const typoProb = randFloat(0.0028, 0.0065);

  for (let i = 0; i < text.length; i++) {
    if (
      text.length >= 14 &&
      i >= 4 &&
      i < text.length - 4 &&
      Math.random() < pasteProb
    ) {
      const room = Math.min(26, text.length - i);
      const chunkLen =
        room >= 10 ? randInt(7, Math.min(20, room)) : 0;
      if (chunkLen >= 8) {
        const chunk = text.slice(i, i + chunkLen);
        await field.pressSequentially(chunk, {
          delay: randInt(8, 52),
        });
        await sleepHuman(95, 920);
        if (Math.random() < randFloat(0.25, 0.48) && chunkLen >= 4) {
          await field.press("Backspace");
          await sleepHuman(48, 240);
          await field.pressSequentially(text[i + chunkLen - 1]!, {
            delay: randInt(80, 380),
          });
        }
        i += chunkLen - 1;
        prev = text[i] ?? " ";
        continue;
      }
    }

    const ch = text[i]!;

    if (burstLeft <= 0) {
      await sleepHuman(randInt(320, 520), randInt(1_800, 3_200));
      burstLeft = randInt(2, 8);
    }

    if (i > 0 && Math.random() < randFloat(0.04, 0.09)) {
      await sleepHuman(240, 2_600);
    }

    if (
      /[a-z]/.test(ch) &&
      NEIGHBOR_QWERTY[ch] &&
      Math.random() < typoProb
    ) {
      const wrong = NEIGHBOR_QWERTY[ch]!;
      await field.pressSequentially(wrong, { delay: randInt(28, 150) });
      await sleepHuman(55, 280);
      await field.press("Backspace");
      await sleepHuman(38, 220);
    }

    let delay = nextCredentialKeyDelayMs(prev, ch);
    if (burstLeft > 0) {
      delay = Math.min(delay, randInt(42, 210));
    }
    await field.pressSequentially(ch, { delay });
    burstLeft -= 1;
    prev = ch;

    if (page && i > 0 && i % randInt(5, 14) === 0 && randomChance(0.08, 0.22)) {
      await wiggleMouseHuman(page);
    }
  }
}

/** Slower, uneven rhythm; never injects wrong characters. */
export async function typePasswordHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  if (page && randomChance(0.28, 0.72)) {
    await wiggleMouseHuman(page);
  }
  await field.click({ timeout: 5_000 }).catch(() => {});
  await field.fill("");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (i > 0 && Math.random() < randFloat(0.1, 0.2)) {
      await sleepHuman(180, 1_350);
    }
    if (
      i > 0 &&
      i % randInt(2, 9) === 0 &&
      Math.random() < randFloat(0.28, 0.52)
    ) {
      await sleepHuman(120, 780);
    }
    const delay = randInt(
      Math.round(58 * randFloat(0.9, 1.25)),
      Math.round(225 * randFloat(0.85, 1.35)),
    );
    await field.pressSequentially(ch, { delay });
  }
}

/** Short numeric / secret code: steady, no typos. */
export async function typeOtpHuman(
  field: Locator,
  text: string,
  page?: Page,
): Promise<void> {
  if (page && randomChance(0.2, 0.55)) {
    await wiggleMouseHuman(page);
  }
  await field.click({ timeout: 5_000 }).catch(() => {});
  await field.fill("");
  await sleepHuman(140, 820);

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (i > 0 && Math.random() < randFloat(0.15, 0.32)) {
      await sleepHuman(70, 520);
    }
    await field.pressSequentially(ch, {
      delay: randInt(78, 310),
    });
  }
}
