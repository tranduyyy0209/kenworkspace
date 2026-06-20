#!/usr/bin/env node
/**
 * Extract hyperlinks from IELTS Thanh Loan's public Google Sheet (htmlview).
 * Download/xlsx is blocked for viewers, but published htmlview still exposes <a href>.
 *
 * Usage:
 *   node scripts/import-thanh-loan-sheet-links.mjs
 *   node scripts/import-thanh-loan-sheet-links.mjs --out data/thanh-loan-sheet-links.json
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SHEET_ID = "1qaKv1LaL32DhWcAyQtKHC5RDGUftmKrfw1XbX0NYns0";
const DEFAULT_GID = "1533429249";
const HTMLVIEW = (gid) =>
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview/sheet?headers=true&gid=${gid}`;

const CAM_LABEL =
  /^(Reading|Listening|Writing)\s+Cam\s+(\d+)\s+Test\s+(\d+)$/i;

const CAM_MIN = 10;
const CAM_MAX = 20;
const SKILLS = new Set(["listening", "reading"]);

function camInRange(camNum) {
  const n = Number(camNum);
  return n >= CAM_MIN && n <= CAM_MAX;
}

function keepCamCell(skill, camNum) {
  return SKILLS.has(skill) && camInRange(camNum);
}

function unwrapGoogleRedirect(href) {
  try {
    const u = new URL(href);
    if (u.hostname.endsWith("google.com") && u.pathname === "/url") {
      const q = u.searchParams.get("q");
      if (q) return decodeURIComponent(q);
    }
    return href;
  } catch {
    return href;
  }
}

function stripHtml(s) {
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCell(tdHtml) {
  const anchor = tdHtml.match(
    /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
  );
  if (!anchor) {
    const text = stripHtml(tdHtml);
    return text ? { label: text, url: null } : null;
  }
  return {
    label: stripHtml(anchor[2]),
    url: unwrapGoogleRedirect(anchor[1]),
  };
}

function camKey(cam, test) {
  return `cambridge-${cam}|test-${test}`;
}

function parseSheetHtml(html) {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const all = [];
  const cam = { listening: {}, reading: {} };

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const cells = [
      ...rows[rowIndex][1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi),
    ];
    for (let colIndex = 0; colIndex < cells.length; colIndex++) {
      const cell = parseCell(cells[colIndex][1]);
      if (!cell?.label || !cell.url) continue;

      const m = CAM_LABEL.exec(cell.label);
      if (m) {
        const skill = m[1].toLowerCase();
        if (!keepCamCell(skill, m[2])) continue;

        all.push({
          row: rowIndex + 1,
          col: colIndex + 1,
          label: cell.label,
          url: cell.url,
        });

        const key = camKey(m[2], m[3]);
        cam[skill][key] = cell.url;
      }
    }
  }

  return { all, cam };
}

async function main() {
  const outArg = process.argv.indexOf("--out");
  const outPath =
    outArg >= 0
      ? resolve(process.cwd(), process.argv[outArg + 1])
      : resolve(dirname(fileURLToPath(import.meta.url)), "../data/thanh-loan-sheet-links.json");

  const gid = process.env.SHEET_GID ?? DEFAULT_GID;
  const res = await fetch(HTMLVIEW(gid));
  if (!res.ok) {
    console.error(`Fetch failed: ${res.status} ${res.statusText}`);
    process.exit(1);
  }

  const html = await res.text();
  const { all, cam } = parseSheetHtml(html);

  const payload = {
    source: {
      title: "IELTS Thanh Loan — Kho tài liệu IELTS",
      sheetId: SHEET_ID,
      gid,
      htmlview: HTMLVIEW(gid),
      edit: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit?gid=${gid}`,
      fetchedAt: new Date().toISOString(),
    },
    filter: {
      camMin: CAM_MIN,
      camMax: CAM_MAX,
      skills: [...SKILLS],
    },
    /** Cam 10–20 listening & reading; keys match app (`cambridge-20|test-1`). */
    cam,
    hyperlinks: all,
    counts: {
      hyperlinks: all.length,
      listening: Object.keys(cam.listening).length,
      reading: Object.keys(cam.reading).length,
    },
  };

  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.error(`Wrote ${outPath}`);
  console.error(payload.counts);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
