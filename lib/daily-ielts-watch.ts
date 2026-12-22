/** Playlist folder names that count toward the daily IELTS watch task. */
export function isIeltsWatchFolder(folderName: string | null | undefined): boolean {
  const n = (folderName ?? "").trim().toLowerCase();
  return n === "ielts" || n === "ielts lessons" || n.startsWith("ielts ");
}
