import { chromium } from "playwright-core";
import {
  attachDolphinBrowserProfile,
  isDolphinCdpStuckError,
  materializeDolphinBrowserProfile,
  stopDolphinBrowserProfileLoose,
} from "@/lib/dolphin/local-api-start-profile";
import {
  acquirePreplyCheckoutPage,
  acquireTutorPublicProfilePage,
} from "@/lib/dolphin/preply-automation-page";
import { bookPreplyTrialLesson } from "@/lib/dolphin/preply-book-trial";
import { fillPreplyCheckoutCard } from "@/lib/dolphin/preply-checkout-card";
import { makeTutorProfileVisibleOnDescriptions } from "@/lib/dolphin/preply-tutor-make-profile-visible";

export type BookLesson1Step = "tutor-visible" | "book-trial" | "pay";

async function attachDolphinProfile(
  profileId: string,
  log: (...args: unknown[]) => void,
  label: string,
) {
  await materializeDolphinBrowserProfile(profileId);
  try {
    const attached = await attachDolphinBrowserProfile(profileId, {
      fastAttach: true,
    });
    log(
      `${label} attached`,
      profileId,
      attached.reusedRunningProfile ? "(reused)" : "(started)",
    );
    return attached;
  } catch (err) {
    if (!isDolphinCdpStuckError(err)) throw err;
    log(`${label} CDP stuck — stop once then retry`, profileId);
    await stopDolphinBrowserProfileLoose(profileId);
    await new Promise<void>((r) => setTimeout(r, 1_200));
    const attached = await attachDolphinBrowserProfile(profileId, {
      fastAttach: true,
    });
    log(`${label} attached after stop`, profileId);
    return attached;
  }
}

export async function runBookLesson1TutorVisible(
  tutorProfileId: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const attached = await attachDolphinProfile(tutorProfileId, log, "tutor");
  const browser = await chromium.connectOverCDP(attached.wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page =
      context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
    const result = await makeTutorProfileVisibleOnDescriptions(page, log, "en", {
      pace: "fast",
    });
    if (!result.madeVisible) {
      throw new Error(
        "Tutor profile still hidden — open Preply home, click Make visible (eye), then retry.",
      );
    }
    log("tutor-visible done", tutorProfileId);
  } finally {
    // connectOverCDP: never browser.close()
  }
}

export async function runBookLesson1BookTrial(
  buffProfileId: string,
  tutorPublicUrl: string,
  log: (...args: unknown[]) => void,
): Promise<void> {
  const buffAttached = await attachDolphinProfile(buffProfileId, log, "buff");
  const browser = await chromium.connectOverCDP(buffAttached.wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());

    const bookPage = await acquireTutorPublicProfilePage(
      context,
      tutorPublicUrl,
      log,
    );
    await bookPage.bringToFront().catch(() => {});

    const checkoutUrl = await bookPreplyTrialLesson(
      bookPage,
      tutorPublicUrl,
      log,
      { pace: "fast" },
    );

    if (!checkoutUrl && !/\/checkout\//i.test(bookPage.url())) {
      throw new Error(
        "Did not reach Preply checkout — check buff is logged in, tutor is visible, and has open timeslots.",
      );
    }

    const payPage = await acquirePreplyCheckoutPage(context, bookPage, log);
    await payPage.bringToFront().catch(() => {});
    log("book-trial done — checkout ready", payPage.url());
  } finally {
    // Never browser.close() — Dolphin tabs must stay open.
  }
}

export async function runBookLesson1Pay(
  buffProfileId: string,
  card: { cardNumber: string; cardExpiryDate: string; cardCvv: string },
  log: (...args: unknown[]) => void,
): Promise<void> {
  const buffAttached = await attachDolphinProfile(buffProfileId, log, "buff");
  const browser = await chromium.connectOverCDP(buffAttached.wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const payPage = await acquirePreplyCheckoutPage(context, null, log);
    await payPage.bringToFront().catch(() => {});

    await fillPreplyCheckoutCard(
      payPage,
      {
        cardNumber: card.cardNumber,
        expiryDate: card.cardExpiryDate,
        cvv: card.cardCvv,
        pace: "fast",
        submitPayment: true,
      },
      log,
    );
    log("pay done — card filled and payment submitted");
  } finally {
    // Never browser.close()
  }
}
