/**
 * Spelling practice, shared by the server (own words, seeding) and the client
 * (letter diff, trap labels, Listening Part 1 drills).
 */

/** Both are words from the user's own tests ("common" rows, an old general list, are no longer used). */
export type SpellingSource = "mistake" | "listening";

export type SpellingItem = {
  id: string;
  word: string;
  source: SpellingSource;
  /** What the user wrote in the test, when known. */
  wrote: string;
  /** Right answers in a row so far (3 = learnt, 2 if never wrong). */
  streak: number;
  /** The test sentence the word came from ("" when none). */
  sentence: string;
  /** The test question with its gap, e.g. "it provides ____ and food" ("" when none). */
  question: string;
  /** Listening: just that sentence's audio. */
  audio: { urls: string[]; startSec: number; endSec: number | null; approx: boolean } | null;
  /** "Cambridge 13 Test 1 · Q5" ("" when none). */
  label: string;
};

/** Own words a day, after the Part 1 round. */
export const SPELLING_DAILY_LIMIT = 4;
/** Questions in the day's Part 1 round (makePart1Round). */
export const PART1_ROUND_SIZE = 8;
/** Saved progress once the whole day (round and words) is finished: done until tomorrow, whatever falls due later. */
export const SPELLING_DAY_DONE = PART1_ROUND_SIZE + SPELLING_DAILY_LIMIT;

// ——— Letter diff ———

type DiffPart = { kind: "same" | "missing" | "extra" | "wrong"; text: string; wrote?: string };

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

/** "staff" asks (form filler), "caller" gives the details; each has its own voice. */
type DrillSpeaker = "staff" | "caller";
export type DrillLine = { who: DrillSpeaker; text: string };

export type Part1Drill = {
  kind: "name" | "street" | "phone" | "date" | "postcode" | "price" | "ending";
  /** "ending": the sentence with its gap ("____"), shown while listening. */
  question?: string;
  /** The short dialogue, one clip per line. Spelt letters are written "H... A...":
   *  each part between the dots is read on its own, with an even pause. */
  lines: DrillLine[];
  /** The answer as it should be written. */
  answer: string;
  /** Accepted spellings of the answer (normalised compare). */
  accept: string[];
  /** Whether a trap (a correction, a changed date, a discount…) is in it. */
  trap: boolean;
};

const SURNAMES = [
  "Harrington", "Pemberton", "Whitfield", "Castellano", "Fairbairn", "McAllister", "Rothwell",
  "Jefferies", "Thistlewood", "Gallagher", "Brennan", "Carrington", "Dempsey", "Ellingham",
  "Fitzgerald", "Hollingsworth", "Llewellyn", "Mortimer", "Garnham", "Bradbury", "Kemble", "Morrell",
  "Abernethy", "Blackwell", "Cavanagh", "Donnelly", "Eastwood", "Featherstone", "Goodridge", "Hathaway",
  "Jennings", "Kirkpatrick", "Lockhart", "Macmillan", "Nettleton", "Osbourne", "Prescott", "Quigley",
  "Rutherford", "Sheppard", "Templeton", "Underwood", "Vickers", "Wainwright", "Yardley", "Braithwaite",
];
const STREETS = ["Hillcrest", "Marlborough", "Ashby", "Kingsley", "Westfield", "Beaumont", "Thornton", "Greenway", "Pembroke", "Selwyn",
  "Wetherby", "Dunmore", "Rosslyn", "Farringdon", "Bellamy", "Cromwell", "Hartley", "Stanhope", "Millbrook", "Ainsworth"];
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
/** Letters people mishear, and the word used to make them clear. */
const CONFUSABLE: Record<string, string> = { M: "N", N: "M", B: "P", P: "B", D: "T", T: "D", F: "S", S: "F", G: "J", V: "B" };
const NATO: Record<string, string> = {
  A: "Alpha", B: "Bravo", C: "Charlie", D: "Delta", E: "Echo", F: "Foxtrot", G: "Golf", H: "Hotel",
  J: "Juliet", K: "Kilo", L: "Lima", M: "Mike", N: "November", P: "Papa", R: "Romeo", S: "Sierra",
  T: "Tango", V: "Victor", W: "Whiskey", Y: "Yankee",
};

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const int = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
const chance = (p: number) => Math.random() < p;

/** Letters as spoken: ["H", "A", "double R", …]. */
function letterTokens(word: string): string[] {
  const letters = word.toUpperCase().replace(/[^A-Z]/g, "");
  const out: string[] = [];
  for (let i = 0; i < letters.length; i++) {
    if (letters[i] === letters[i + 1]) {
      out.push(`double ${letters[i]}`);
      i++;
    } else out.push(letters[i]!);
  }
  return out;
}
const spell = (tokens: string[]) => `${tokens.join("... ")}.`;

/** Digits as spoken, a pair as "double seven", groups split by a pause. */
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
const phoneSpoken = (d: string) => `${sayDigits(d.slice(0, 5))}... ${sayDigits(d.slice(5, 8))}... ${sayDigits(d.slice(8))}`;

function phoneNumber(): string {
  let digits = `07${int(100, 999)}${int(100000, 999999)}`;
  if (chance(0.7)) {
    const at = int(3, digits.length - 3);
    digits = digits.slice(0, at + 1) + digits[at] + digits.slice(at + 2);
  }
  return digits;
}

const PLACES = ["first", "second", "third", "fourth"];

/**
 * The staff member mishears one letter and says which one, so the correction is
 * clear. Null when no easily named letter (the first four, the last) can be misheard.
 */
function misheardLetter(letters: string): DrillLine[] | null {
  const options = [...letters].flatMap((real, i) => {
    const place = i === letters.length - 1 ? "last" : PLACES[i];
    const wrong = CONFUSABLE[real];
    return place && wrong ? [{ real, wrong, place }] : [];
  });
  if (!options.length) return null;
  const { real, wrong, place } = pick(options);
  return [
    staff(`Is the ${place} letter ${wrong}, for ${NATO[wrong]}?`),
    caller(`No, it's ${real}, for ${NATO[real]}.`),
  ];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const staff = (text: string): DrillLine => ({ who: "staff", text });
const caller = (text: string): DrillLine => ({ who: "caller", text });

function nameDrill(): Part1Drill {
  const surname = pick(SURNAMES);
  const tokens = letterTokens(surname);
  const lines: DrillLine[] = [staff("Could I have your surname, please?")];
  let trap = true;
  const roll = Math.random();
  const misheard = misheardLetter(surname.toUpperCase());
  if (roll < 0.25) {
    // Gives an old name first.
    const old = pick(SURNAMES.filter((x) => x !== surname));
    lines.push(caller(`Yes, it's ${old}. Oh, sorry, that's my maiden name. It's ${surname} now.`));
    lines.push(staff("And how do you spell that?"));
    lines.push(caller(spell(tokens)));
  } else if (roll < 0.5 && misheard) {
    lines.push(caller(`It's ${surname}.`));
    lines.push(staff("Could you spell that for me?"));
    lines.push(caller(spell(tokens)));
    lines.push(...misheard);
  } else if (roll < 0.7 && tokens.some((t) => t.startsWith("double"))) {
    const dbl = tokens.find((t) => t.startsWith("double"))!.slice(-1);
    lines.push(caller(`It's ${surname}.`));
    lines.push(staff("How do you spell that?"));
    lines.push(caller(spell(tokens)));
    lines.push(staff(`Is that one ${dbl} or two?`));
    lines.push(caller(`Two. Double ${dbl}.`));
  } else {
    trap = false;
    lines.push(caller(`Yes, it's ${surname}.`));
    lines.push(staff("How do you spell that?"));
    lines.push(caller(spell(tokens)));
  }
  return { kind: "name", lines, answer: surname, accept: [surname], trap };
}

function streetDrill(): Part1Drill {
  const street = pick(STREETS);
  const type = pick(STREET_TYPES);
  // -teen / -ty numbers, the classic Part 1 trap.
  const teen = int(13, 19);
  const pair = [teen, (teen - 10) * 10] as const;
  const trap = chance(0.6);
  const n = trap ? pick(pair) : int(2, 148);
  const other = n === pair[0] ? pair[1] : pair[0];
  const lines: DrillLine[] = [staff("And what's your address?"), caller(`It's ${n} ${street} ${type}.`)];
  if (trap) {
    lines.push(staff(`Sorry, was that ${other}?`));
    lines.push(caller(`No, ${n}. ${n} ${street} ${type}.`));
  }
  lines.push(staff(`${street}. How do you spell that?`));
  lines.push(caller(spell(letterTokens(street))));
  const answer = `${n} ${street} ${type}`;
  return { kind: "street", lines, answer, accept: [answer], trap };
}

function phoneDrill(): Part1Drill {
  const first = phoneNumber();
  const lines: DrillLine[] = [staff("And what's the best number to contact you on?")];
  const roll = Math.random();
  let answer = first;
  if (roll < 0.35) {
    answer = phoneNumber();
    lines.push(caller(`It's ${phoneSpoken(first)}. Oh, wait, sorry, that's my old number. The new one is ${phoneSpoken(answer)}.`));
  } else if (roll < 0.65) {
    // Last group corrected.
    const last = first.slice(8);
    const fixed = `${last.slice(0, 2)}${(Number(last[2]) + int(1, 8)) % 10}`;
    answer = first.slice(0, 8) + fixed;
    lines.push(caller(`It's ${phoneSpoken(first)}. No, sorry. The last three are ${sayDigits(fixed)}.`));
  } else {
    lines.push(caller(`It's ${phoneSpoken(first)}.`));
  }
  return { kind: "phone", lines, answer, accept: [answer], trap: roll < 0.65 };
}

function dateDrill(): Part1Drill {
  const month = MONTHS[int(0, 11)]!;
  // A week later is still a real date, in February too.
  const first = int(1, 21);
  const roll = Math.random();
  let day = first;
  const lines: DrillLine[] = [staff("And when would you like to start?"), caller(`On the ${ORDINALS[first]} of ${month}, if possible.`)];
  if (roll < 0.4) {
    day = first + int(1, 4);
    lines.push(staff(`I'm afraid the ${ORDINALS[first]} is fully booked. Could you do the ${ORDINALS[day]}?`));
    lines.push(caller(`Yes, the ${ORDINALS[day]} is fine.`));
  } else if (roll < 0.65) {
    day = first + 7;
    lines.push(caller(`Oh, hang on. That's the week I'm away. Let's say the ${ORDINALS[day]} instead.`));
  } else {
    lines.push(staff(`The ${ORDINALS[first]} of ${month}. That's fine.`));
  }
  const accept = [`${day} ${month}`, `${month} ${day}`];
  for (const sfx of ["st", "nd", "rd", "th"]) accept.push(`${day}${sfx} ${month}`, `${month} ${day}${sfx}`);
  return { kind: "date", lines, answer: `${day} ${month}`, accept, trap: roll < 0.65 };
}

function postcodeDrill(): Part1Drill {
  const L = "ABDFGMNPSTW";
  const code = `${pick([...L])}${pick([...L])}${int(1, 19)} ${int(1, 9)}${pick([...L])}${pick([...L])}`;
  const chars = code.replace(/\s/g, "").split("");
  const said = chars.map((c) => (/\d/.test(c) ? DIGIT_WORD[Number(c)]! : c)).join("... ");
  const lines: DrillLine[] = [staff("And the postcode?"), caller(`${said}.`)];
  const misheard = chance(0.6) ? misheardLetter(chars.filter((c) => /[A-Z]/.test(c)).join("")) : null;
  if (misheard) lines.push(...misheard);
  return { kind: "postcode", lines, answer: code, accept: [code], trap: misheard !== null };
}

function priceDrill(): Part1Drill {
  const full = int(12, 95) * 5;
  const roll = Math.random();
  let pay = full;
  const lines: DrillLine[] = [caller("And how much does it cost?")];
  if (roll < 0.4) {
    pay = full - int(1, 4) * 5;
    lines.push(staff(`It's normally ${full} pounds, but there's a student discount, so you'd pay ${pay}.`));
  } else if (roll < 0.7) {
    pay = full + int(1, 3) * 5;
    lines.push(staff(`It was ${full} pounds last year, but it's gone up to ${pay} now.`));
  } else {
    lines.push(staff(`It's ${full} pounds a week, and that includes everything.`));
  }
  const answer = `£${pay}`;
  return { kind: "price", lines, answer, accept: [answer, String(pay), `${pay} pounds`], trap: roll < 0.7 };
}

/**
 * Listening gaps where the ending decides the mark: -s, -es, -ies, -ves, and some
 * with none, so an -s is never a safe guess. The answer is in [brackets].
 */
const ENDING_SENTENCES = [
  "You'll need to bring your own [towels].",
  "The price includes all your [meals].",
  "We're looking for people to help with the [deliveries].",
  "Please read the [safety rules] before you start.",
  "Do you have any [health problems] we should know about?",
  "The [lockers] are next to the changing room.",
  "There are two swimming pools and four [tennis courts].",
  "We sell sandwiches and fresh [juices] in the café.",
  "You can borrow up to six [books] at a time.",
  "The flat has two [bathrooms] and a small garden.",
  "We run cookery [classes] every Thursday evening.",
  "Take one of the [buses] from outside the station.",
  "The museum has a fine collection of old [watches].",
  "Dirty plates and [glasses] go on the trolley.",
  "Remember to pack some [matches] and a torch.",
  "There are wooden [benches] all along the river.",
  "They sell cakes and [sandwiches] at the kiosk.",
  "Wear a hat, because there are lots of [mosquitoes].",
  "The farm grows onions and [potatoes].",
  "The soup is made with fresh [tomatoes].",
  "Children enjoy feeding the [ponies].",
  "Most of the [activities] take place outdoors.",
  "The centre has very good sports [facilities].",
  "She has worked in three different [countries].",
  "The library is run by two local [charities].",
  "Our guide will tell you [stories] about the castle.",
  "The [strawberries] are ready to pick in June.",
  "Please put the books back on the [shelves].",
  "We need someone to sweep up the [leaves].",
  "The kitchen has plates, forks and [knives].",
  "The birds feed on seeds and [grasses].",
  "Your [headphones] are included in the ticket price.",
  "All [visitors] must sign in at the desk.",
  "Bring two [photographs] for your membership card.",
  "I'm afraid [pets] are not allowed in the flat.",
  "You'll get a discount on [flights] if you book early.",
  "There's a [car park] behind the hotel.",
  "You'll need a [helmet] for the climbing session.",
  "The walk ends at an old [lighthouse].",
  "Each room has a [fridge] and a kettle.",
  "Bring a waterproof [jacket] in case it rains.",
  "There's a picnic [shelter] near the lake.",
  "The tour starts at the main [entrance].",
  "You should bring your student [card] with you.",
  "The office is opposite the [bank].",
  "You pay a [deposit] when you book.",
  "The job includes a free [uniform].",
  "The hotel provides free [transport] to the airport.",
  "We'll send you all the [information] by post.",
  "You'll need to bring your own [equipment].",
  "The rent includes [furniture] but not bills.",
  "He gave us some useful [advice] about the course.",
] as const;

function endingDrill(): Part1Drill {
  const sentence = pick(ENDING_SENTENCES);
  const answer = /\[(.+)\]/.exec(sentence)![1]!;
  return {
    kind: "ending",
    question: sentence.replace(/\[.+\]/, "____"),
    lines: [caller(sentence.replace(/[[\]]/g, ""))],
    answer,
    accept: [answer],
    trap: true,
  };
}

const MAKERS: Record<Part1Drill["kind"], () => Part1Drill> = {
  name: nameDrill,
  street: streetDrill,
  phone: phoneDrill,
  date: dateDrill,
  postcode: postcodeDrill,
  price: priceDrill,
  ending: endingDrill,
};

/** One day's round: 5 spelt names, codes and numbers, 3 word endings, mixed, no answer twice. */
export function makePart1Round(): Part1Drill[] {
  const kinds: Part1Drill["kind"][] = [
    "name", "street", "postcode", "phone",
    pick(["name", "phone", "date", "price"] as const),
    "ending", "ending", "ending",
  ];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = int(0, i);
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  const used = new Set<string>();
  return kinds.map((kind) => {
    let drill = MAKERS[kind]();
    while (used.has(drill.answer)) drill = MAKERS[kind]();
    used.add(drill.answer);
    return drill;
  });
}

/** The dialogue as text, letters shown "H, A, double R" (after answering). */
export function drillTranscript(drill: Part1Drill): string[] {
  return drill.lines.map((l) => l.text.replace(/\.\.\. /g, ", "));
}

export function part1Correct(drill: Part1Drill, typed: string): boolean {
  const t = norm(typed.replace(/£/g, ""));
  if (!t) return false;
  return drill.accept.some((a) => norm(a.replace(/£/g, "")) === t);
}
