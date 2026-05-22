/** Synthetic sidebar id — all cards across collections (not a DB set). */
export const FLASHCARD_ALL_SET_ID = "__all__";

export function isFlashcardAllSetId(
  setId: string | null | undefined,
): setId is typeof FLASHCARD_ALL_SET_ID {
  return setId === FLASHCARD_ALL_SET_ID;
}
