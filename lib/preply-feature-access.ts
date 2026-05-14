/** Sidebar nhóm Preply: chỉ hiện khi đăng nhập bằng một trong các username (không phân biệt hoa thường). */
const PREPLY_SIDEBAR_USERNAMES = new Set([
  "duykfc",
  "ngoclam2000",
  "quang1810kfc",
]);

export function userHasPreplyFeatureAccess(
  username: string | null | undefined,
): boolean {
  if (!username?.trim()) return false;
  return PREPLY_SIDEBAR_USERNAMES.has(username.trim().toLowerCase());
}
