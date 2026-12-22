/**
 * Spelling practice, shared by the server (word list, seeding) and the client
 * (letter diff, trap labels, Listening Part 1 drills).
 */

export type SpellingSource = "mistake" | "listening" | "common";

export type SpellingItem = {
  id: string;
  word: string;
  source: SpellingSource;
  /** What the user wrote in the test, when known. */
  wrote: string;
  /** Right answers in a row so far (3 = learnt). */
  streak: number;
  /** The test sentence the word came from ("" when none). */
  sentence: string;
  /** Listening: just that sentence's audio. */
  audio: { urls: string[]; startSec: number; endSec: number | null; approx: boolean } | null;
  /** "Cambridge 13 Test 1 · Q5" ("" when none). */
  label: string;
};

/** Words a day in one practice session. */
export const SPELLING_DAILY_LIMIT = 12;
/** New words a day from the common list (the rest wait their turn). */
export const SPELLING_NEW_COMMON_PER_DAY = 4;

/**
 * Words often misspelt in IELTS Listening answers (Cambridge keys, Part 1–4
 * topics: accommodation, transport, health, study, environment, work).
 */
export const SPELLING_COMMON_WORDS = [
  "accommodation", "necessary", "environment", "government", "restaurant", "library",
  "February", "Wednesday", "temperature", "equipment", "available", "convenient",
  "recommend", "professional", "questionnaire", "occasionally", "definitely", "separate",
  "beginning", "committee", "address", "business", "calendar", "colleague",
  "embarrassed", "exhibition", "guarantee", "independent", "knowledge", "maintenance",
  "Mediterranean", "millennium", "occurrence", "parliament", "pronunciation", "receipt",
  "schedule", "souvenir", "technology", "tomorrow", "vegetable", "vehicle",
  "weather", "whether", "insurance", "advertisement", "assessment", "attendance",
  "behaviour", "centre", "colour", "programme", "theatre", "neighbour",
  "experiment", "laboratory", "psychology", "research", "statistics", "survey",
  "agriculture", "pollution", "volunteer", "reference", "registration", "deposit",
  "furniture", "parking", "passport", "discount", "license", "certificate",
  "occupation", "nutrition", "protein", "diet", "conference", "seminar",
] as const;

// ——— Letter diff ———

export type DiffPart = { kind: "same" | "missing" | "extra" | "wrong"; text: string; wrote?: string };

/**
 * How `wrote` differs from `word`, letter by letter (case ignored): runs of
 * right letters, letters left out, letters added, and letters swapped.
 */
export function letterDiff(word: string, wrote: string): DiffPart[] {
  const a = word;
  const b = wrote;
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  const n = a.length;
  const m = b.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (al[i - 1] === bl[j - 1] ? 0 : 1),
      );
    }
  }
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string, wroteText?: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) {
      last.text = text + last.text;
      if (wroteText !== undefined) last.wrote = wroteText + (last.wrote ?? "");
    } else out.push({ kind, text, ...(wroteText !== undefined ? { wrote: wroteText } : {}) });
  };
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && al[i - 1] === bl[j - 1] && d[i]![j] === d[i - 1]![j - 1]) {
      push("same", a[i - 1]!);
      i--;
      j--;
    } else if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + 1) {
      push("wrong", a[i - 1]!, b[j - 1]!);
      i--;
      j--;
    } else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) {
      push("missing", a[i - 1]!);
      i--;
    } else {
      push("extra", "", b[j - 1]!);
      j--;
    }
  }
  return out.reverse();
}

export type SpellingTrap =
  | "plural"
  | "double"
  | "single"
  | "silent"
  | "vowel"
  | "swap"
  | "british"
  | "capital";

/** The kind of slip, in words a learner knows ("missing -s", "double letter"). */
export function spellingTraps(word: string, wrote: string): SpellingTrap[] {
  const w = word.toLowerCase().trim();
  const u = wrote.toLowerCase().trim();
  const traps = new Set<SpellingTrap>();
  if (!u) return [];
  if (w === u && word.trim() !== wrote.trim() && /^[A-Z]/.test(word)) traps.add("capital");
  if (w === `${u}s` || w === `${u}es` || u === `${w}s` || u === `${w}es`) traps.add("plural");
  const doubles = (s: string) => (s.match(/([a-z])\1/g) ?? []).length;
  if (doubles(w) > doubles(u) && w.replace(/([a-z])\1/g, "$1") === u.replace(/([a-z])\1/g, "$1")) traps.add("double");
  if (doubles(u) > doubles(w) && w.replace(/([a-z])\1/g, "$1") === u.replace(/([a-z])\1/g, "$1")) traps.add("single");
  const brit: [RegExp, string][] = [
    [/our$/, "or"],
    [/our/, "or"],
    [/re$/, "er"],
    [/ise$/, "ize"],
    [/ogue$/, "og"],
    [/mme$/, "m"],
  ];
  if (brit.some(([re, us]) => re.test(w) && w.replace(re, us) === u)) traps.add("british");
  if (w.length === u.length) {
    const diffs = [...w].map((c, i) => (c === u[i] ? -1 : i)).filter((i) => i >= 0);
    if (diffs.length === 2 && diffs[1] === diffs[0]! + 1 && w[diffs[0]!] === u[diffs[1]!] && w[diffs[1]!] === u[diffs[0]!]) {
      traps.add("swap");
    }
    if (diffs.length >= 1 && diffs.every((i) => /[aeiou]/.test(w[i]!) && /[aeiou]/.test(u[i]!))) traps.add("vowel");
  }
  if (!traps.size && u.length < w.length) {
    // A letter you do not hear: "goverment", "enviroment", "Febuary", "Wensday".
    const missing = letterDiff(w, u).filter((p) => p.kind === "missing");
    if (missing.length && missing.every((p) => /^[a-z]{1,2}$/.test(p.text) && /[nrdbhkwt]/.test(p.text))) traps.add("silent");
  }
  if (traps.has("swap")) traps.delete("vowel");
  return [...traps];
}

// ——— Listening Part 1 drills ———

export type Part1Drill = {
  kind: "name" | "phone" | "date" | "postcode" | "price";
  /** What the speaker says (fed to the voice). */
  spoken: string;
  /** The answer as it should be written. */
  answer: string;
  /** Accepted spellings of the answer (normalised compare). */
  accept: string[];
};

const SURNAMES = [
  "Harrington", "Pemberton", "Whitfield", "Castellano", "Fairbairn", "McAllister", "Rothwell",
  "Okonkwo", "Jefferies", "Thistlewood", "Gallagher", "Brennan", "Carrington", "Dempsey",
  "Ellingham", "Fitzgerald", "Hollingsworth", "Kowalski", "Llewellyn", "Mortimer",
];
const STREETS = ["Hillcrest", "Marlborough", "Ashby", "Kingsley", "Westfield", "Beaumont", "Thornton", "Greenway"];
const STREET_TYPES = ["Road", "Street", "Avenue", "Lane", "Close", "Crescent"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DIGIT_WORD = ["oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const ORDINALS = [
  "", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth",
  "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth",
  "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-second", "twenty-third",
  "twenty-fourth", "twenty-fifth", "twenty-sixth", "twenty-seventh", "twenty-eighth",
];

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const int = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));

/** "M-C, double L" style: letters said one by one, a repeated letter as "double". */
function spellOut(word: string): string {
  const letters = word.toUpperCase().replace(/[^A-Z]/g, "");
  const parts: string[] = [];
  for (let i = 0; i < letters.length; i++) {
    if (letters[i] === letters[i + 1]) {
      parts.push(`double ${letters[i]}`);
      i++;
    } else parts.push(letters[i]!);
  }
  return parts.join(", ");
}

/** Digits read the British way: "0" as "oh", a pair as "double seven". */
function sayDigits(digits: string): string {
  const parts: string[] = [];
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[i]);
    if (digits[i] === digits[i + 1] && digits[i] !== digits[i + 2]) {
      parts.push(`double ${DIGIT_WORD[d]}`);
      i++;
    } else parts.push(DIGIT_WORD[d]!);
  }
  return parts.join(" ");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function makePart1Drill(kind?: Part1Drill["kind"]): Part1Drill {
  const k = kind ?? pick(["name", "name", "phone", "date", "postcode", "price"] as const);
  if (k === "name") {
    const surname = pick(SURNAMES);
    const street = Math.random() < 0.4;
    if (street) {
      const s = pick(STREETS);
      const type = pick(STREET_TYPES);
      const n = int(2, 148);
      return {
        kind: "name",
        spoken: `It's ${n} ${s} ${type}. That's ${s}: ${spellOut(s)}. ${s} ${type}.`,
        answer: `${n} ${s} ${type}`,
        accept: [`${n} ${s} ${type}`, `${s} ${type}`, s],
      };
    }
    return {
      kind: "name",
      spoken: `My surname is ${surname}. That's ${spellOut(surname)}.`,
      answer: surname,
      accept: [surname],
    };
  }
  if (k === "phone") {
    let digits = `07${int(100, 999)}${int(100000, 999999)}`;
    // Most numbers get a pair, to practise "double seven".
    if (Math.random() < 0.7) {
      const at = int(3, digits.length - 3);
      digits = digits.slice(0, at + 1) + digits[at] + digits.slice(at + 2);
    }
    const spoken = `My number is ${sayDigits(digits.slice(0, 5))}, ${sayDigits(digits.slice(5))}.`;
    return { kind: "phone", spoken, answer: digits, accept: [digits] };
  }
  if (k === "date") {
    const month = int(0, 11);
    const day = int(1, 28);
    const spoken = Math.random() < 0.5 ? `It's on the ${ORDINALS[day]} of ${MONTHS[month]}.` : `It starts on ${MONTHS[month]} the ${ORDINALS[day]}.`;
    const m = MONTHS[month]!;
    return {
      kind: "date",
      spoken,
      answer: `${day} ${m}`,
      accept: [`${day} ${m}`, `${m} ${day}`, `${day}th ${m}`, `${day}st ${m}`, `${day}nd ${m}`, `${day}rd ${m}`, `${m} ${day}th`, `${m} ${day}st`, `${m} ${day}nd`, `${m} ${day}rd`],
    };
  }
  if (k === "postcode") {
    const L = "ABCDEFGHJKLMNPRSTWY";
    const code = `${L[int(0, L.length - 1)]}${L[int(0, L.length - 1)]}${int(1, 19)} ${int(1, 9)}${L[int(0, L.length - 1)]}${L[int(0, L.length - 1)]}`;
    const spoken = `The postcode is ${code
      .split("")
      .map((c) => (c === " " ? "," : /\d/.test(c) ? DIGIT_WORD[Number(c)] : c))
      .join(" ")}.`;
    return { kind: "postcode", spoken, answer: code, accept: [code] };
  }
  const pounds = int(4, 480);
  const pence = Math.random() < 0.5 ? 0 : pick([25, 50, 75, 99, 45]);
  const answer = pence ? `£${pounds}.${String(pence).padStart(2, "0")}` : `£${pounds}`;
  const spoken = pence ? `It costs ${pounds} pounds ${pence}.` : `It's ${pounds} pounds a week.`;
  return { kind: "price", spoken, answer, accept: [answer, answer.replace("£", ""), `${answer.replace("£", "")} pounds`] };
}

export function part1Correct(drill: Part1Drill, typed: string): boolean {
  const t = norm(typed.replace(/£/g, ""));
  if (!t) return false;
  return drill.accept.some((a) => norm(a.replace(/£/g, "")) === t);
}
