/** Match pathname `/watch/:roomSegment` with decoded room name. */
export function watchPathMatchesRoom(
    pathname: string | null | undefined,
    displayName: string,
): boolean {
    if (!pathname?.startsWith("/watch/")) return false;
    const rest = pathname.slice("/watch/".length);
    const segment = rest.split("/")[0] ?? "";
    if (!segment) return false;
    try {
        return decodeURIComponent(segment) === displayName;
    } catch {
        return segment === displayName;
    }
}
