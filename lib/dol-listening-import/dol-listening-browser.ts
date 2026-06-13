import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import { dolPracticePagePath } from "./test-key";
import type { DolUserTestPayload } from "./types";

const DOL_ORIGIN = "https://tuhoc.dolenglish.vn";
const DOL_API = "https://api.dolenglish.vn/online-test-v2/api";

export function dolAuthPaths(cacheDir = path.join(process.cwd(), ".cache/dol")) {
  return {
    cacheDir,
    authState: path.join(cacheDir, "auth-state.json"),
    idToken: path.join(cacheDir, "id-token.txt"),
    chromeProfile: path.join(cacheDir, "chrome-profile"),
  };
}

/** Real Chrome — Google blocks bundled "Chrome for Testing" on sign-in. */
function launchOptions(headless: boolean) {
  return {
    channel: "chrome" as const,
    headless,
  };
}

function cleanupStaleChromeProfileLock(profileDir: string): void {
  for (const name of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
    try {
      fs.unlinkSync(path.join(profileDir, name));
    } catch {
      /* absent or in use */
    }
  }
}

export async function openDolBrowserContext(options?: {
  headless?: boolean;
}): Promise<BrowserContext> {
  const paths = dolAuthPaths();
  fs.mkdirSync(paths.chromeProfile, { recursive: true });
  cleanupStaleChromeProfileLock(paths.chromeProfile);
  return chromium.launchPersistentContext(paths.chromeProfile, {
    ...launchOptions(options?.headless ?? false),
    viewport: { width: 1280, height: 900 },
  });
}

async function fetchUserTestInPageContext(
  page: Page,
  userTestId: string,
): Promise<DolUserTestPayload | null> {
  const apiUrl = `${DOL_API}/user-test/${userTestId}?trackingTest=false`;
  try {
    return (await page.evaluate(async (url) => {
      try {
        const res = await fetch(url, {
          credentials: "include",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { testSections?: unknown[] };
        if (!json.testSections?.length) return null;
        return json;
      } catch {
        return null;
      }
    }, apiUrl)) as DolUserTestPayload | null;
  } catch {
    return null;
  }
}

export function extractDolIdTokenFromStorage(localStorage: Record<string, string>): string | null {
  for (const [key, value] of Object.entries(localStorage)) {
    if (!value) continue;
    if (/idtoken|id_token|auth/i.test(key) && value.length > 100 && !value.startsWith("{")) {
      return value;
    }
    if (value.startsWith("{") && /firebase|stsTokenManager|idToken/i.test(value)) {
      try {
        const parsed = JSON.parse(value) as Record<string, unknown>;
        const direct = parsed.idToken ?? parsed.id_token;
        if (typeof direct === "string" && direct.length > 50) return direct;
        const sts = parsed.stsTokenManager as { accessToken?: string; idToken?: string } | undefined;
        if (typeof sts?.accessToken === "string") return sts.accessToken;
        if (typeof sts?.idToken === "string") return sts.idToken;
      } catch {
        /* continue */
      }
    }
  }
  return null;
}

export async function saveDolAuthInteractive(): Promise<void> {
  const paths = dolAuthPaths();
  fs.mkdirSync(paths.cacheDir, { recursive: true });

  console.log("\n=== Dol login (Chrome thật) ===");
  console.log("Mở Chrome — đăng nhập Google/Dol như bình thường.");
  console.log("Khi đã vào được trang test, quay lại terminal và nhấn Enter.\n");

  const context = await openDolBrowserContext({ headless: false });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${DOL_ORIGIN}/luyen-thi-ielts/free-ielts-online-test`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });

    await new Promise<void>((resolve) => {
      process.stdin.once("data", () => resolve());
    });

    await context.storageState({ path: paths.authState });
    const localStorage = await page.evaluate(() => {
      const out: Record<string, string> = {};
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k) out[k] = window.localStorage.getItem(k) ?? "";
      }
      return out;
    });
    const token = extractDolIdTokenFromStorage(localStorage);
    if (token) {
      fs.writeFileSync(paths.idToken, token, "utf8");
      console.log(`Saved ID token → ${paths.idToken}`);
    }
    console.log(`Saved profile → ${paths.chromeProfile}`);
    console.log(`Saved auth snapshot → ${paths.authState}`);
  } finally {
    await context.close();
  }
}

function waitForUserTestJson(
  page: Page,
  userTestId: string,
  timeoutMs = 120_000,
): Promise<DolUserTestPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          "Timed out waiting for Dol review API. Log in inside the Chrome window, then run the command again.",
        ),
      );
    }, timeoutMs);

    const onResponse = async (response: {
      url: () => string;
      status: () => number;
      json: () => Promise<unknown>;
    }) => {
      const u = response.url();
      if (!u.includes(`/user-test/${userTestId}`)) return;
      if (!u.includes("trackingTest=false")) return;
      if (response.status() !== 200) return;
      try {
        const json = (await response.json()) as DolUserTestPayload;
        if (json.testSections?.length) {
          clearTimeout(timer);
          page.off("response", onResponse);
          resolve(json);
        }
      } catch {
        /* ignore */
      }
    };

    page.on("response", onResponse);
  });
}

/** Fetch review JSON using logged-in Chrome profile (avoids 401 + Google OAuth block). */
export async function fetchDolUserTestViaBrowser(
  userTestId: string,
  options?: { headless?: boolean; timeoutMs?: number },
): Promise<DolUserTestPayload> {
  const timeoutMs = options?.timeoutMs ?? 600_000;
  const resultUrl = `${DOL_ORIGIN}/static/full-test/test-result/${userTestId}`;
  const context = await openDolBrowserContext({ headless: options?.headless ?? false });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const responsePromise = waitForUserTestJson(page, userTestId, timeoutMs);
    console.log(`Opening ${resultUrl}`);
    console.log(
      "Chrome sẽ mở — nếu thấy trang login, đăng nhập Google/Dol rồi đợi trang kết quả load (tối đa 10 phút).",
    );
    await page.goto(resultUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });

    const poll = async (): Promise<DolUserTestPayload> => {
      const deadline = Date.now() + timeoutMs;
      let tick = 0;
      while (Date.now() < deadline) {
        const data = await fetchUserTestInPageContext(page, userTestId);
        if (data) return data;
        tick += 1;
        if (tick === 1 || tick % 6 === 0) {
          console.log("Đang chờ API… (login trong cửa sổ Chrome nếu cần)");
        }
        await page.waitForTimeout(5000);
      }
      throw new Error(
        "Timed out waiting for Dol review API. Log in inside the Chrome window, then run the command again.",
      );
    };

    return await Promise.race([responsePromise, poll()]);
  } finally {
    await context.close();
  }
}

export async function fetchDolUserTest(
  userTestId: string,
  options?: { idToken?: string; preferBrowser?: boolean },
): Promise<DolUserTestPayload> {
  if (options?.preferBrowser !== false) {
    return fetchDolUserTestViaBrowser(userTestId, { headless: false });
  }

  const paths = dolAuthPaths();
  const token =
    options?.idToken ??
    (fs.existsSync(paths.idToken)
      ? fs.readFileSync(paths.idToken, "utf8").trim()
      : process.env.DOL_ID_TOKEN?.trim());

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const url = `${DOL_API}/user-test/${userTestId}?trackingTest=false`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Dol user-test fetch failed: HTTP ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as DolUserTestPayload;
}

async function waitForAnyUserTestResponse(
  page: Page,
  timeoutMs = 120_000,
): Promise<DolUserTestPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out waiting for Dol user-test API response."));
    }, timeoutMs);

    page.on("response", async (response) => {
      const u = response.url();
      if (!u.includes("/online-test-v2/api/user-test/")) return;
      if (!u.includes("trackingTest=false")) return;
      if (response.status() !== 200) return;
      try {
        const json = (await response.json()) as DolUserTestPayload;
        if (json.testSections?.length) {
          clearTimeout(timer);
          resolve(json);
        }
      } catch {
        /* ignore */
      }
    });
  });
}

export async function importDolListeningViaBrowser(
  setId: string,
  testId: string,
): Promise<DolUserTestPayload> {
  const context = await openDolBrowserContext({ headless: false });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const practiceUrl = `${DOL_ORIGIN}${dolPracticePagePath(setId, testId)}`;
    const responsePromise = waitForAnyUserTestResponse(page);

    console.log(`Opening ${practiceUrl}`);
    await page.goto(practiceUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });

    const clickLabels = [/làm bài/i, /làm test/i, /bắt đầu/i, /start/i, /online test/i, /thi thử/i];
    for (const re of clickLabels) {
      const btn = page.getByRole("button", { name: re }).first();
      if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await btn.click().catch(() => undefined);
        await page.waitForTimeout(1500);
      }
    }

    const submitLabels = [/nộp bài/i, /submit/i, /hand in/i];
    for (const re of submitLabels) {
      const btn = page.getByRole("button", { name: re }).first();
      if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await btn.click().catch(() => undefined);
        break;
      }
    }

    console.log("Waiting for user-test review payload…");
    return await responsePromise;
  } finally {
    await context.close();
  }
}
