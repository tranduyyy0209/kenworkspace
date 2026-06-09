import type { TranslationKey } from "@/lib/i18n";

/** Stable i18n keys for sidebar rows the user may rename; server validates PATCH against this set. */
export const NAV_LABEL_KEYS = [
    "portfolio",
    "navLanguageSection",
    "dictionary",
    "ielts",
    "navStudySection",
    "navNewsSection",
    "navEntertainmentSection",
    "navScheduleSection",
    "navPreplySection",
    "navBeginningLevelSection",
    "portfolioHome",
    "portfolioProfile",
    "portfolioContact",
    "search",
    "translate",
    "library",
    "languageVocabulary",
    "history",
    "listen",
    "read",
    "write",
    "speak",
    "aiSpeakingNav",
    "ieltsVocabNotes",
    "studyKit",
    "studyKitSessionHistory",
    "studyKitSavedFolder",
    "calendar",
    "meets",
    "preplyChats",
    "preplyLogin",
    "mailLoginNav",
    "dolphin",
    "dolphinOpenProfile",
    "dolphinOpenProfileColumnTutor",
    "dolphinOpenProfileColumnStudent",
    "notes",
    "notesDiary",
    "articleHomeNav",
    "dailyNewsSourceEngoo",
    "dailyNewsSourceGuardian",
    "dailyNewsSourceHBR",
    "dailyNewsSourceExports",
    "watchTogetherNav",
    "spotifyNav",
] as const satisfies readonly TranslationKey[];

export type NavLabelKey = (typeof NAV_LABEL_KEYS)[number];

const KEY_SET = new Set<string>(NAV_LABEL_KEYS);

export function isNavLabelKey(k: string): k is NavLabelKey {
    return KEY_SET.has(k);
}

export const NAV_LABEL_MAX_LEN = 80;
