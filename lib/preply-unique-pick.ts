import type { Subject } from "@/lib/preply-chat-scenario";
import { pickCatalogOutreachMessage } from "@/lib/preply-catalog-outreach-pool";
import { pickPretrialPair } from "@/lib/preply-pretrial-pool";
import {
  catalogOutreachContentHash,
  pretrialPairContentHash,
} from "@/lib/preply-pretrial-hash";
import {
  sanitizePretrialStudentDmCopy,
  sanitizePretrialTeacherDmCopy,
} from "@/lib/dolphin/preply-hello-composer-shared";

/** Random draws before giving up (pool is large; registry is the real guard). */
export const PREPLY_UNIQUE_PICK_MAX_ATTEMPTS = 400;

export class PreplyContentPoolExhaustedError extends Error {
  readonly code: "pretrial_pair_exhausted" | "catalog_outreach_exhausted";
  readonly subject: Subject;

  constructor(
    code: PreplyContentPoolExhaustedError["code"],
    subject: Subject,
    attempts: number,
  ) {
    super(
      `${code}: no unused copy for subject ${subject} after ${attempts} attempts`,
    );
    this.name = "PreplyContentPoolExhaustedError";
    this.code = code;
    this.subject = subject;
  }
}

export function pickUniquePretrialPairContent(
  subject: Subject,
  excludePair: ReadonlySet<string>,
): { teacher: string; student: string; pretrialContentHash: string } {
  for (let attempt = 0; attempt < PREPLY_UNIQUE_PICK_MAX_ATTEMPTS; attempt++) {
    const base = pickPretrialPair(subject);
    const teacher = sanitizePretrialTeacherDmCopy(base.teacher);
    const student = sanitizePretrialStudentDmCopy(base.student);
    const pretrialContentHash = pretrialPairContentHash(teacher, student);
    if (!excludePair.has(pretrialContentHash)) {
      return { teacher, student, pretrialContentHash };
    }
  }
  throw new PreplyContentPoolExhaustedError(
    "pretrial_pair_exhausted",
    subject,
    PREPLY_UNIQUE_PICK_MAX_ATTEMPTS,
  );
}

export function pickUniqueCatalogOutreachContent(
  subject: Subject,
  excludeCatalog: ReadonlySet<string>,
): { catalog: string; catalogContentHash: string } {
  for (let attempt = 0; attempt < PREPLY_UNIQUE_PICK_MAX_ATTEMPTS; attempt++) {
    const catalog = pickCatalogOutreachMessage(subject);
    const catalogContentHash = catalogOutreachContentHash(catalog);
    if (!excludeCatalog.has(catalogContentHash)) {
      return { catalog, catalogContentHash };
    }
  }
  throw new PreplyContentPoolExhaustedError(
    "catalog_outreach_exhausted",
    subject,
    PREPLY_UNIQUE_PICK_MAX_ATTEMPTS,
  );
}
