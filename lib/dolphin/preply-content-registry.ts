import { promises as fs } from "fs";
import path from "path";

const REGISTRY_FILENAME = "dolphin-preply-used-hashes.json";
const REGISTRY_MAX_PER_BUCKET = 25_000;

export type PreplyContentRegistry = {
  v: 1;
  pretrial: string[];
  catalog: string[];
};

const EMPTY_REGISTRY: PreplyContentRegistry = {
  v: 1,
  pretrial: [],
  catalog: [],
};

function registryPath(): string {
  const override = process.env.PREPLY_CONTENT_REGISTRY_PATH?.trim();
  if (override) return override;
  return path.join(process.cwd(), "data", REGISTRY_FILENAME);
}

let registryLock: Promise<unknown> = Promise.resolve();

function withRegistryLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = registryLock.then(fn, fn);
  registryLock = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function normalizeHashList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const h = item.trim();
    if (!/^[a-z0-9]{1,48}$/i.test(h) || seen.has(h)) continue;
    seen.add(h);
    out.push(h);
  }
  return out;
}

async function readRegistryFile(): Promise<PreplyContentRegistry> {
  const file = registryPath();
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as Partial<PreplyContentRegistry>;
    if (parsed.v !== 1) return { ...EMPTY_REGISTRY };
    return {
      v: 1,
      pretrial: normalizeHashList(parsed.pretrial),
      catalog: normalizeHashList(parsed.catalog),
    };
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as NodeJS.ErrnoException).code)
        : "";
    if (code === "ENOENT") return { ...EMPTY_REGISTRY };
    console.warn("[preply-content-registry] read failed, starting empty", err);
    return { ...EMPTY_REGISTRY };
  }
}

async function writeRegistryFile(data: PreplyContentRegistry): Promise<void> {
  const file = registryPath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await fs.rename(tmp, file);
}

function appendUnique(
  bucket: string[],
  hashes: readonly string[],
): string[] {
  const seen = new Set(bucket);
  const next = [...bucket];
  for (const h of hashes) {
    const x = h.trim();
    if (!x || seen.has(x)) continue;
    seen.add(x);
    next.push(x);
  }
  if (next.length <= REGISTRY_MAX_PER_BUCKET) return next;
  return next.slice(next.length - REGISTRY_MAX_PER_BUCKET);
}

/** Global hashes already used for any prior account (server-persisted). */
export async function loadPreplyContentRegistry(): Promise<PreplyContentRegistry> {
  return readRegistryFile();
}

/** Reserve fingerprints so the next account cannot reuse this copy. */
export async function registerPreplyContentUsage(opts: {
  pretrialHash?: string;
  catalogHash?: string;
}): Promise<void> {
  const pretrial = opts.pretrialHash?.trim();
  const catalog = opts.catalogHash?.trim();
  if (!pretrial && !catalog) return;

  await withRegistryLock(async () => {
    const reg = await readRegistryFile();
    const next: PreplyContentRegistry = {
      v: 1,
      pretrial: pretrial
        ? appendUnique(reg.pretrial, [pretrial])
        : reg.pretrial,
      catalog: catalog ? appendUnique(reg.catalog, [catalog]) : reg.catalog,
    };
    await writeRegistryFile(next);
  });
}

export function mergeExcludeHashes(
  client: readonly string[] | undefined,
  global: readonly string[],
): Set<string> {
  const out = new Set<string>();
  for (const h of global) out.add(h);
  for (const h of client ?? []) {
    const x = h.trim();
    if (x) out.add(x);
  }
  return out;
}
