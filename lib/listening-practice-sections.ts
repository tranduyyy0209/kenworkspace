import type { NotesNode } from "@/lib/listening-notes-schema";
import { getChooseTwoBlocksForPart } from "@/lib/listening-part-content-utils";
import type {
  Part1CellPart,
  Part1NotesContentData,
  Part1Table4ColContentData,
  Part1TableContentData,
  Part1TablePlusNotesContentData,
  Part2ContentData,
  Part3ContentData,
  Part4ContentData,
  Part4NotesContentData,
  PartContentMap,
} from "@/lib/listening-part-content";

export type ListeningPracticeTypeSlug =
  | "note_completion"
  | "table_completion"
  | "one_choice"
  | "two_choices"
  | "matching"
  | "map_labeling";

export type ListeningContentSection = {
  type: ListeningPracticeTypeSlug;
  questionStart: number;
  questionEnd: number;
  blockKey: string;
};

export function sectionInFocus(
  start: number,
  end: number,
  focus: { from: number; to: number } | null | undefined,
): boolean {
  if (!focus) return true;
  return start <= focus.to && end >= focus.from;
}

function rangeFromNums(nums: number[]): { start: number; end: number } | null {
  if (nums.length === 0) return null;
  return { start: Math.min(...nums), end: Math.max(...nums) };
}

function blanksFromParts(parts: Part1CellPart[]): number[] {
  return parts
    .map((p) => ("blank" in p ? p.blank : null))
    .filter((n): n is number => n != null && n < 99);
}

function blanksFromNotesSection(section: {
  content?: Part1CellPart[];
  nodes?: NotesNode[];
}): number[] {
  if (section.nodes?.length) {
    const nums: number[] = [];
    for (const node of section.nodes) {
      if (!("parts" in node)) continue;
      for (const p of node.parts) {
        if (p.type === "blank" && p.qNum < 99) nums.push(p.qNum);
      }
    }
    return nums;
  }
  return blanksFromParts(section.content ?? []);
}

function pushSection(
  out: ListeningContentSection[],
  type: ListeningPracticeTypeSlug,
  nums: number[],
  blockKey: string,
): void {
  const range = rangeFromNums(nums);
  if (!range) return;
  out.push({
    type,
    questionStart: range.start,
    questionEnd: range.end,
    blockKey,
  });
}

function collectPart1Sections(
  content:
    | Part1TableContentData
    | Part1Table4ColContentData
    | Part1NotesContentData
    | Part1TablePlusNotesContentData,
): ListeningContentSection[] {
  const out: ListeningContentSection[] = [];

  if ("rows" in content && "columns" in content && !("table" in content)) {
    const cols = content.columns.length;
    const blanks =
      cols === 4
        ? (content as Part1Table4ColContentData).rows.flatMap((r) =>
            blanksFromParts([
              ...r.name,
              ...r.location,
              ...r.reason,
              ...r.other,
            ]),
          )
        : (content as Part1TableContentData).rows.flatMap((r) =>
            blanksFromParts([...r.name, ...r.costs, ...r.notes]),
          );
    pushSection(out, "table_completion", blanks, "table");
    return out;
  }

  if ("table" in content && content.table) {
    const combo = content as Part1TablePlusNotesContentData;
    const sectionBlanks = (combo.sections ?? []).flatMap((s) =>
      blanksFromParts(s.content),
    );
    if (sectionBlanks.length > 0) {
      pushSection(out, "note_completion", sectionBlanks, "notes");
    }

    const tableBlanks: number[] = [];
    for (const row of combo.table!.rows) {
      for (const key of [
        "name",
        "costs",
        "notes",
        "location",
        "reason",
        "other",
      ] as const) {
        const cell = (row as Record<string, Part1CellPart[] | undefined>)[key];
        if (cell) tableBlanks.push(...blanksFromParts(cell));
      }
    }
    if (tableBlanks.length > 0) {
      pushSection(out, "table_completion", tableBlanks, "table");
    }

    if (combo.matching?.items.length) {
      pushSection(
        out,
        "matching",
        combo.matching.items.map((i) => i.qNum),
        "matching",
      );
    }
    return out;
  }

  if ("sections" in content) {
    const notes = content as Part1NotesContentData;
    if (notes.singleChoice?.questions.length) {
      pushSection(
        out,
        "one_choice",
        notes.singleChoice.questions.map((q) => q.qNum),
        "single",
      );
    }
    const noteBlanks = notes.sections.flatMap((s) => blanksFromNotesSection(s));
    if (noteBlanks.length > 0) {
      pushSection(out, "note_completion", noteBlanks, "notes");
    }
    const notesWithMatching = content as Part1TablePlusNotesContentData;
    if (notesWithMatching.matching?.items.length) {
      pushSection(
        out,
        "matching",
        notesWithMatching.matching.items.map((i) => i.qNum),
        "matching",
      );
    }
  }

  return out;
}

function collectPart2Sections(part2: Part2ContentData): ListeningContentSection[] {
  const out: ListeningContentSection[] = [];

  if (part2.tableCompletion) {
    const blanks = part2.tableCompletion.rows.flatMap((row) =>
      blanksFromParts([...row.name, ...row.costs, ...row.notes]),
    );
    pushSection(out, "table_completion", blanks, "table");
  }

  if (part2.notesCompletion) {
    const blanks = part2.notesCompletion.sections.flatMap((s) =>
      blanksFromParts(s.content),
    );
    pushSection(out, "note_completion", blanks, "notes");
  }

  if (part2.matchingRole) {
    pushSection(
      out,
      "matching",
      part2.matchingRole.items.map((i) => i.qNum),
      "matchrole",
    );
  }

  if (part2.mapLabeling) {
    pushSection(
      out,
      "map_labeling",
      part2.mapLabeling.labels.map((l) => l.qNum),
      "map",
    );
  }

  if (part2.singleChoice?.questions.length) {
    pushSection(
      out,
      "one_choice",
      part2.singleChoice.questions.map((q) => q.qNum),
      "single",
    );
  }

  part2.chooseTwoBlocks?.forEach((block, i) => {
    pushSection(out, "two_choices", [...block.qNums], `ct2-${i}`);
  });

  if (part2.matching) {
    pushSection(
      out,
      "matching",
      part2.matching.years.map((y) => y.qNum),
      "match",
    );
  }

  return out;
}

function collectPart3Sections(part3: Part3ContentData): ListeningContentSection[] {
  const out: ListeningContentSection[] = [];

  if (part3.notesCompletion) {
    const blanks = part3.notesCompletion.sections.flatMap((s) =>
      blanksFromParts(s.content),
    );
    pushSection(out, "note_completion", blanks, "notes");
  }

  part3.chooseTwoBlocks?.forEach((block, i) => {
    pushSection(out, "two_choices", [...block.qNums], `ct2-${i}`);
  });

  if (part3.singleChoice?.questions.length) {
    pushSection(
      out,
      "one_choice",
      part3.singleChoice.questions.map((q) => q.qNum),
      "single",
    );
  }

  if (part3.matching) {
    pushSection(
      out,
      "matching",
      part3.matching.items.map((i) => i.qNum),
      "match",
    );
  }

  if (part3.matchingRole?.items.length) {
    const matchingQNums = new Set(part3.matching?.items.map((i) => i.qNum) ?? []);
    const uncoveredQNums = part3.matchingRole.items
      .map((i) => i.qNum)
      .filter((q) => !matchingQNums.has(q));
    if (uncoveredQNums.length > 0) {
      pushSection(out, "matching", uncoveredQNums, "matchrole");
    }
  }

  if (part3.timetableCompletion) {
    const blanks = part3.timetableCompletion.rows.flatMap((row) => [
      ...(row.morning !== "x" ? blanksFromParts(row.morning) : []),
      ...(row.afternoon !== "x" ? blanksFromParts(row.afternoon) : []),
    ]);
    pushSection(out, "table_completion", blanks, "timetable");
  }

  return out;
}

function collectPart4Sections(
  part4: Part4NotesContentData | Part4ContentData,
): ListeningContentSection[] {
  const out: ListeningContentSection[] = [];

  if ("singleChoice" in part4 && "notes" in part4) {
    const combo = part4 as Part4ContentData;
    pushSection(
      out,
      "one_choice",
      combo.singleChoice.questions.map((q) => q.qNum),
      "single",
    );
    const noteBlanks = combo.notes.sections.flatMap((s) =>
      blanksFromNotesSection(s),
    );
    pushSection(out, "note_completion", noteBlanks, "notes");
    return out;
  }

  const notes = part4 as Part4NotesContentData;
  const noteBlanks = notes.sections.flatMap((s) => blanksFromNotesSection(s));
  pushSection(out, "note_completion", noteBlanks, "notes");
  return out;
}

export function collectListeningPartSections(
  partContent: PartContentMap,
  part: 1 | 2 | 3 | 4,
): ListeningContentSection[] {
  switch (part) {
    case 1:
      return partContent.part1 ? collectPart1Sections(partContent.part1) : [];
    case 2:
      return partContent.part2 ? collectPart2Sections(partContent.part2) : [];
    case 3:
      return partContent.part3 ? collectPart3Sections(partContent.part3) : [];
    case 4:
      return partContent.part4 ? collectPart4Sections(partContent.part4) : [];
    default:
      return [];
  }
}

/** Sections whose question range overlaps the focus window. */
export function filterListeningSectionsForFocus(
  sections: ListeningContentSection[],
  focus: { from: number; to: number } | null | undefined,
): ListeningContentSection[] {
  if (!focus) return sections;
  return sections.filter((s) =>
    sectionInFocus(s.questionStart, s.questionEnd, focus),
  );
}

/** Choose-two pair metadata for a part (Part 2–3 only). */
export function getListeningChooseTwoBlocksForPart(
  partContent: PartContentMap,
  part: 1 | 2 | 3 | 4,
) {
  if (part === 2 || part === 3) {
    return getChooseTwoBlocksForPart(partContent, part);
  }
  return undefined;
}
