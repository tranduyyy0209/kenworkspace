/** Sidebar nhóm Preply: chỉ hiện khi đăng nhập bằng một trong các username (không phân biệt hoa thường). */
const PREPLY_SIDEBAR_USERNAMES = new Set([
  "duykfc",
  "quang",
  "quang1810kfc",
  "ngoclam2000",
]);

export function userHasPreplyFeatureAccess(
  username: string | null | undefined,
): boolean {
  if (!username?.trim()) return false;
  return PREPLY_SIDEBAR_USERNAMES.has(username.trim().toLowerCase());
}
