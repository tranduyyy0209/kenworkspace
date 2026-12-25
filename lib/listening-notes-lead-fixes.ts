import { engnovatePartContent } from "./engnovate-listening-generated/part-content";

/**
 * Notes blocks whose Engnovate copy lost its first heading (and the blanks under
 * it), so the cam10–19 overlay won instead, flattened onto one line with the
 * instructions glued on. Here: the lost first section, typed out from the test
 * as Cambridge lays it out, in front of Engnovate's own (well laid out) sections.
 */
type Piece = { text: string } | { blank: number };
type Section = { title: string; content: Piece[] };

const LEADS: Record<string, { part: "part1" | "part4"; instructionSub: string; lead: Section }> = {
  "cambridge-18|test-1": {
    part: "part1",
    instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer.",
    lead: {
      title: "Transport survey",
      content: [
        { text: "\nName:   Sadie Jones\nYear of birth:   1991\nPostcode:" },
        { blank: 1 },
        { text: "\n" },
      ],
    },
  },
  "cambridge-18|test-4": {
    part: "part1",
    instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer.",
    lead: {
      title: "Job details from employment agency",
      content: [
        { text: "\nRole:" },
        { blank: 1 },
        { text: "\nLocation: Fordham" },
        { blank: 2 },
        { text: "Centre," },
        { blank: 3 },
        { text: "Road, Fordham\n" },
      ],
    },
  },
  "cambridge-15|test-1": {
    part: "part1",
    instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer.",
    lead: {
      title: "Bankside Recruitment Agency",
      content: [
        {
          text: "\nAddress of agency:   497 Eastside, Docklands\nName of agent:   Becky",
        },
        { blank: 1 },
        { text: "\nPhone number:   07866 510333\nBest to call her in the" },
        { blank: 2 },
        { text: "\n" },
      ],
    },
  },
  "cambridge-18|test-4#4": {
    part: "part4",
    instructionSub: "Write ONE WORD ONLY for each answer.",
    lead: {
      title: "Victor Hugo",
      content: [
        {
          text: "\nHis novel, Les Misérables\nIt has been adapted for theatre and cinema.\nWe know more about its overall",
        },
        { blank: 31 },
        { text: "than about its author.\n" },
      ],
    },
  },
  "cambridge-16|test-1": {
    part: "part4",
    instructionSub: "Write ONE WORD ONLY for each answer.",
    lead: {
      title: "Stoicism",
      content: [
        { text: "\nStoicism is still relevant today because of its" },
        { blank: 31 },
        { text: "appeal.\n" },
      ],
    },
  },
  "cambridge-12|test-1": {
    part: "part4",
    instructionSub: "Write NO MORE THAN TWO WORDS for each answer.",
    lead: {
      title: "Four business values",
      content: [
        { text: "\nMany business values can result in" },
        { blank: 31 },
        { text: ".\nSenior managers need to understand and deal with the potential" },
        { blank: 32 },
        { text: "that may result.\n" },
      ],
    },
  },
  "cambridge-12|test-2": {
    part: "part4",
    instructionSub: "Write ONE WORD ONLY for each answer.",
    lead: {
      title: "Conflict at work",
      content: [
        { text: "\nConflict mostly consists of behaviour in the general category of" },
        { blank: 31 },
        { text: "\nOften a result of people wanting to prove their" },
        { blank: 32 },
        { text: "\nAlso caused by differences in" },
        { blank: 33 },
        { text: "between people\n‘" },
        { blank: 34 },
        { text: "’ conflicts: people more concerned about own team than about company\nConflict-related stress can cause" },
        { blank: 35 },
        { text: "that may last for months\n" },
      ],
    },
  },
  "cambridge-11|test-3": {
    part: "part4",
    instructionSub: "Write ONE WORD ONLY for each answer.",
    lead: {
      title: "ETHNOGRAPHY IN BUSINESS",
      content: [
        {
          text: "\nEthnography: research which explores human cultures\nIt can be used in business:\n–   to investigate customer needs and",
        },
        { blank: 31 },
        { text: "\n–   to help companies develop new designs\n" },
      ],
    },
  },
};

function blanksIn(sections: Section[]): Set<number> {
  const out = new Set<number>();
  for (const s of sections) for (const p of s.content) if ("blank" in p) out.add(p.blank);
  return out;
}

/** The fixed part (Engnovate's sections with the lost first one back), or null. */
export function notesLeadFix(key: string, part: "part1" | "part4"): Record<string, unknown> | null {
  const fix = LEADS[part === "part4" && LEADS[`${key}#4`] ? `${key}#4` : key];
  if (!fix || fix.part !== part) return null;
  const eng = (engnovatePartContent as Record<string, Record<string, { sections?: Section[] }>>)[key]?.[part];
  if (!eng?.sections?.length) return null;
  // Only while Engnovate still lacks exactly these blanks (a later fix there wins).
  const have = blanksIn(eng.sections);
  const lead = blanksIn([fix.lead]);
  if ([...lead].some((n) => have.has(n))) return null;
  return {
    ...eng,
    instruction: "Complete the notes below.",
    instructionSub: fix.instructionSub,
    sections: [fix.lead, ...eng.sections],
  };
}
