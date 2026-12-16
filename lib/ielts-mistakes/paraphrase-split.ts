/**
 * Turn a free-form paraphrase note into front/back card pairs.
 *
 *   "hauled = pulled"                               → hauled | pulled
 *   "relocate ~ move; newly constructed ~ better housing → suburbs"
 *                                                   → relocate | move
 *                                                     newly constructed | better housing
 *   "không còn bàn tối, chỉ vài bàn trưa → almost fully booked"
 *                                                   → không còn bàn tối, … | almost fully booked
 *   "violin; clarinet = kèn clarinet"               → clarinet | kèn clarinet ("violin" has no pair)
 */

export type ParaphrasePair = { front: string; back: string };

const MAX_SIDE = 300;

function clean(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:.\-–—]+|[\s,;:\-–—]+$/g, "")
    .trim()
    .slice(0, MAX_SIDE);
}

/** Split one piece on the strongest separator it contains: "=", then "~", then "→". */
function splitPiece(piece: string): ParaphrasePair | null {
  for (const sep of ["=", "~", "→", "->"]) {
    const i = piece.indexOf(sep);
    if (i <= 0) continue;
    const front = clean(piece.slice(0, i));
    let back = piece.slice(i + sep.length);
    // "hauled = pulled → oxen": keep the answer after the arrow out of the pair.
    if (sep === "=" || sep === "~") {
      const arrow = back.search(/→|->/);
      if (arrow > 0) back = back.slice(0, arrow);
    }
    const b = clean(back);
    if (front && b) return { front, back: b };
  }
  return null;
}

export function splitParaphraseNote(text: string): ParaphrasePair[] {
  const pairs: ParaphrasePair[] = [];
  const seen = new Set<string>();
  // ";" separates independent pairs. "," does not (it appears inside phrases).
  for (const raw of text.split(/\s*;\s*/)) {
    const pair = splitPiece(raw.trim());
    if (!pair) continue;
    const key = `${pair.front.toLowerCase()}|${pair.back.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push(pair);
  }
  return pairs;
}

/** "boots (đôi ủng)" → "boots"; "liter / liters" → "liters"; "grasses (cỏ)" → "grasses". */
export function spellingWordFrom(text: string): string {
  const noGloss = text.replace(/\([^)]*\)/g, " ");
  const options = noGloss.split("/").map((s) => s.trim()).filter(Boolean);
  const pick = options[options.length - 1] ?? "";
  const word = pick.split(/[,;]/)[0]?.trim() ?? "";
  return /^[A-Za-z][A-Za-z' -]{0,40}$/.test(word) ? word : "";
}
