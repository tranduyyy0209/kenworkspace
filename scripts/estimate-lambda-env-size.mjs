#!/usr/bin/env node
/**
 * Rough size of NAME=value pairs as AWS Lambda / Netlify count toward the ~4 KiB env limit.
 * Usage:
 *   # Export env from Netlify (or paste plain .env) into a file, then:
 *   node scripts/estimate-lambda-env-size.mjs path/to/export.env
 *
 * Only "Build"-scoped vars on Netlify are omitted from Lambda — this script totals everything
 * in the file (as if all keys were injected into Functions).
 */

import fs from "node:fs";

const LIMIT = 4096;
const path = process.argv[2];

if (!path) {
  console.error("Usage: node scripts/estimate-lambda-env-size.mjs <env-file>");
  process.exit(1);
}

const raw = fs.readFileSync(path, "utf8");
let sum = 0;
const rows = [];

for (const line of raw.split(/\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq < 1) continue;
  const name = trimmed.slice(0, eq);
  let value = trimmed.slice(eq + 1);
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  const chunk = Buffer.byteLength(name, "utf8") + Buffer.byteLength(value, "utf8") + 2;
  sum += chunk;
  rows.push({ name, bytes: chunk });
}

rows.sort((a, b) => b.bytes - a.bytes);

console.log(
  JSON.stringify(
    {
      approximateLambdaUtf8Bytes: sum,
      limit: LIMIT,
      overByApprox: Math.max(0, sum - LIMIT),
      topHeaviestKeys: rows.slice(0, 15),
    },
    null,
    2,
  ),
);
