import { NextResponse } from "next/server";

import { buildStudyCatalogSections } from "@/lib/chess/lichess-studies/featured";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
};

/** GET /api/chess/studies/catalog — curated lesson catalog (fixed order, no Lichess fetch). */
export async function GET(): Promise<NextResponse> {
  const sections = buildStudyCatalogSections();
  return NextResponse.json({ sections }, { headers: CACHE_HEADERS });
}
