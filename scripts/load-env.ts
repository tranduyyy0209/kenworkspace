import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Parse one line from a dotenv file. */
function parseEnvLine(line: string): [string, string] | null {
  let s = line.trim();
  if (!s || s.startsWith("#")) return null;
  if (s.startsWith("export ")) s = s.slice(7).trim();
  const eq = s.indexOf("=");
  if (eq <= 0) return null;
  const key = s.slice(0, eq).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  let val = s.slice(eq + 1).trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1);
  }
  return [key, val];
}

/**
 * Load `.env` then `.env.local` from project root (later overrides earlier).
 * Node/tsx scripts do not load these automatically — unlike `next dev`.
 */
export function loadProjectEnv(cwd = process.cwd()): void {
  for (const file of [".env", ".env.local"]) {
    const path = resolve(cwd, file);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    for (const line of text.split("\n")) {
      const parsed = parseEnvLine(line);
      if (!parsed) continue;
      const [key, val] = parsed;
      process.env[key] = val;
    }
  }
}
