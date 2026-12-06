import { NextRequest, NextResponse } from "next/server";
import { fetchBongdaArticle, isAllowedBongdaUrl } from "@/lib/bongda/source";
import { translatedReadResponse } from "@/lib/translated-read";

export const runtime = "nodejs";
export const maxDuration = 60;

/** GET /api/bongda/read?url= — one bongda.com.vn story in English (see lib/translated-read). */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid URL." }, { status: 400 });
  }
  if (!isAllowedBongdaUrl(url)) {
    return NextResponse.json({ error: "Only bongda.com.vn stories are allowed." }, { status: 403 });
  }
  return translatedReadResponse(req, url.toString(), fetchBongdaArticle, "football");
}
