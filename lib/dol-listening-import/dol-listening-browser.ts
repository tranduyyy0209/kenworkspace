import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext } from "playwright";

const DOL_ORIGIN = "https://tuhoc.dolenglish.vn";

function dolAuthPaths(cacheDir = path.join(process.cwd(), ".cache/dol")) {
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

async function openDolBrowserContext(options?: {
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

function extractDolIdTokenFromStorage(localStorage: Record<string, string>): string | null {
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
