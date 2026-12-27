/**
 * The test question a paraphrase card came from, turned into its quiz question.
 * A card only keeps a few words ("another purpose"); alone they can't be guessed.
 */
export type CardQuiz = {
  /** The question as the test asks it; with `gap`, the card's words are left out of it as GAP. */
  lead: string;
  gap: boolean;
  /** The right choice: the full option from the test, or the card's words for a gap. */
  right: string;
  /** The other options of the same question; empty for a gap (the card has its own). */
  wrong: string[];
};

export const GAP = "[…]";

const norm = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();

/** "A. It is continuous.\nB. …" → [["A", "It is continuous."], …]; wrapped lines are joined. */
function parseOptions(options: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of options.split(/\n+/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    const m = /^([A-Z])(?:[.)]\s*|\s+)(.+)$/.exec(line);
    // Letters run A, B, C…: "A lot of…" inside option C is not a new option.
    if (m && m[1] === String.fromCharCode(65 + out.length)) out.push([m[1], m[2]!]);
    else if (line && out.length) out[out.length - 1]![1] += ` ${line}`;
  }
  return out;
}

export function buildCardQuiz(
  front: string,
  q: { questionText: string; options: string; expected: string | string[] },
): CardQuiz | null {
  const words = norm(front);
  if (!words) return null;
  const answers = (Array.isArray(q.expected) ? q.expected : [q.expected]).map((a) => String(a).trim());
  const question = q.questionText.replace(/^Choose (?:TWO|THREE)\s*\([^)]*\)\s*/i, "").trim();

  // The words are part of an option: ask with the real options, in full.
  const options = parseOptions(q.options);
  const rightOption = options.find(([letter, text]) => answers.includes(letter) && norm(text).includes(words));
  if (rightOption && question) {
    const wrong = options.filter(([letter]) => !answers.includes(letter)).map(([, text]) => text);
    if (wrong.length >= 2) return { lead: question, gap: false, right: rightOption[1], wrong };
  }

  // The words are in the question itself (its own blank filled in): leave them out as the gap.
  const single = answers.length === 1 && !/^[A-Z]$/.test(answers[0]!) ? answers[0]! : "";
  const filled = single ? question.replace(/_{2,}|(?<=\s)(?=\.$)/, () => ` ${single} `).replace(/\s+/g, " ").replace(/ (?=[.,;:!?])/g, "").trim() : question;
  // norm() keeps the length when the spacing is already single, so the index fits `filled`.
  const text = filled.replace(/\s+/g, " ");
  const at = norm(text).indexOf(words);
  if (at < 0) return null;
  const lead = `${text.slice(0, at)}${GAP}${text.slice(at + words.length)}`;
  // Nothing left around the gap: no help.
  if (lead.replace(GAP, "").replace(/[^a-z]/gi, "").length < 8) return null;
  // The sentence goes on in the answer's letter ("… they will often" + D "take risks."): add that
  // ending, so the whole sentence can be read. Not known, or not an ending: only show that it goes on.
  const goesOn = /^[A-Z]$/.test(answers[0] ?? "") && /(?:[a-z]|\[…\])$/i.test(lead);
  const ending = answers.length === 1 ? options.find(([letter]) => letter === answers[0])?.[1] : undefined;
  const rest = ending && /^[a-z]/.test(ending) ? ending : lead.endsWith(GAP) ? "" : "…";
  return { lead: goesOn && rest ? `${lead} ${rest}` : lead, gap: true, right: front.trim(), wrong: [] };
}

/**
 * A gap question ready to read: its headings apart, and only the sentence with the gap.
 * "The tortoise: Habitat destruction: by various … not native, which also […] eggs"
 * → title "The tortoise · Habitat destruction", text "… not native, which also […] eggs".
 */
export function splitGapLead(lead: string): { title: string; text: string } {
  const titles: string[] = [];
  let text = lead.trim();
  for (;;) {
    const m = /^([^:.!?…[\]]{1,80}):\s+(?=\S)/.exec(text);
    if (!m) break;
    titles.push(m[1]!.trim());
    text = text.slice(m[0].length);
  }
  const at = text.indexOf(GAP);
  if (at >= 0) {
    const words = (s: string) => s.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
    let before = text.slice(0, at);
    // Earlier sentences of the same note.
    before = before.split(/(?<=[.!?])\s+(?=[A-Z])/).pop() ?? before;
    // Another question's blank ("…"): start after it when enough words are left to read.
    const blank = before.lastIndexOf("…");
    if (blank >= 0 && words(before.slice(blank)) >= 4) before = `… ${before.slice(blank + 1).trimStart()}`;
    text = before + text.slice(at);
  }
  return { title: titles.join(" · "), text };
}
