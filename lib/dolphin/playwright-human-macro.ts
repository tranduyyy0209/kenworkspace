import type { Locator, Page } from "playwright-core";
import {
  randInt,
  randomChance,
  randomPauseMs,
} from "@/lib/dolphin/human-random";
import { wiggleMouseHuman } from "@/lib/dolphin/playwright-human-typing";

/**
 * Stay on the current URL: light scroll + idle + optional mouse wander.
 * Mimics scanning the page before committing to the next control.
 */
export async function dwellReadPage(
  page: Page,
  opts?: { weight?: "light" | "medium" | "heavy" },
): Promise<void> {
  const roll = Math.random();
  const weight =
    opts?.weight ??
    (roll < 0.38 ? "light" : roll < 0.78 ? "medium" : "heavy");
  const scrolls =
    weight === "light"
      ? randInt(1, 3)
      : weight === "medium"
        ? randInt(2, 5)
        : randInt(3, 7);
  for (let i = 0; i < scrolls; i++) {
    const down = randInt(35, 260);
    const dir = Math.random() < 0.72 ? 1 : -1;
    await page.mouse.wheel(0, down * dir).catch(() => {});
    await new Promise((r) =>
      setTimeout(
        r,
        randomPauseMs(
          weight === "light" ? 120 : 200,
          weight === "heavy" ? 2_800 : 1_400,
        ),
      ),
    );
  }
  if (randomChance(0.28, 0.72)) {
    await wiggleMouseHuman(page).catch(() => {});
  }
  await new Promise((r) =>
    setTimeout(
      r,
      randomPauseMs(
        weight === "light" ? 90 : 160,
        weight === "heavy" ? 2_200 : 1_100,
      ),
    ),
  );
}

/**
 * Sometimes move the cursor toward the control (or nearby) before clicking,
 * with a short hesitation — reduces “teleport click” patterns.
 */
export async function approachClickLocator(
  page: Page,
  target: Locator,
  options?: { timeout?: number; approach?: boolean },
): Promise<void> {
  const timeout = options?.timeout ?? 14_000;
  await target.waitFor({ state: "visible", timeout }).catch(() => {});
  const approach =
    options?.approach ?? randomChance(0.22, 0.68);
  if (approach) {
    const box = await target.boundingBox().catch(() => null);
    if (box) {
      const ax = Math.max(
        8,
        box.x + randInt(-55, Math.max(8, box.width + 40)),
      );
      const ay = Math.max(
        8,
        box.y + randInt(-35, Math.max(8, box.height + 28)),
      );
      await page.mouse
        .move(ax, ay, { steps: randInt(6, 24) })
        .catch(() => {});
      await new Promise((r) =>
        setTimeout(r, randomPauseMs(60, 720)),
      );
      await page.mouse
        .move(
          box.x + Math.min(box.width * 0.45, 40),
          box.y + Math.min(box.height * 0.45, 22),
          { steps: randInt(4, 16) },
        )
        .catch(() => {});
      await new Promise((r) =>
        setTimeout(r, randomPauseMs(40, 480)),
      );
    }
  }
  await target.click({ timeout });
}

/** Hover a visible control (no click) — decoy interest before another action. */
export async function hoverLocatorBrief(
  page: Page,
  target: Locator,
  opts?: { timeout?: number },
): Promise<void> {
  const timeout = opts?.timeout ?? 6_000;
  const vis = await target.isVisible({ timeout }).catch(() => false);
  if (!vis) return;
  const box = await target.boundingBox().catch(() => null);
  if (!box) {
    await target.hover({ timeout }).catch(() => {});
  } else {
    await page.mouse
      .move(
        box.x + box.width * (0.25 + Math.random() * 0.5),
        box.y + box.height * (0.25 + Math.random() * 0.5),
        { steps: randInt(5, 18) },
      )
      .catch(() => {});
  }
  await new Promise((r) =>
    setTimeout(r, randomPauseMs(120, 900)),
  );
}
