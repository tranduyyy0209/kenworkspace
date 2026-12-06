import { NextRequest, NextResponse } from "next/server";
import { fetchVnexpressArticle, isAllowedVnexpressUrl } from "@/lib/vnexpress/source";
import { translatedReadResponse } from "@/lib/translated-read";

export const runtime = "nodejs";
export const maxDuration = 60;

/** GET /api/vnexpress/read?url= — one vnexpress.net story in English (see lib/translated-read). */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid URL." }, { status: 400 });
  }
  if (!isAllowedVnexpressUrl(url)) {
    return NextResponse.json({ error: "Only vnexpress.net stories are allowed." }, { status: 403 });
  }
  return translatedReadResponse(req, url.toString(), fetchVnexpressArticle, "news");
}
