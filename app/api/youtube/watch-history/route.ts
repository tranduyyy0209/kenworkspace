import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

/**
 * Watch history + resume position per video, so every device (phone, Mac mini,
 * MacBook, localhost) picks up where the clip was left off.
 * Table: scripts/sql/youtube_watch_history.sql
 *
 *   GET    ?videoId=…   → { entry }              one video's position
 *   GET    ?limit=50    → { items }              most recently watched first
 *   POST   { videoId, t, d, at?, title?, thumbnail?, channelTitle? }
 *   DELETE ?videoId=…   → remove from history
 */

const TABLE = "youtube_watch_history";
const VIDEO_ID = /^[\w-]{6,20}$/;

type Row = {
  video_id: string;
  title: string | null;
  thumbnail: string | null;
  channel_title: string | null;
  position_sec: number;
  duration_sec: number;
  watched_at: string;
};

function toEntry(r: Row) {
  return {
    videoId: r.video_id,
    title: r.title ?? "",
    thumbnail: r.thumbnail || `https://i.ytimg.com/vi/${r.video_id}/mqdefault.jpg`,
    channelTitle: r.channel_title ?? "",
    t: r.position_sec,
    d: r.duration_sec,
    watchedAt: r.watched_at,
  };
}

/** Title and channel without an API key, for videos opened outside the library page. */
async function oembed(videoId: string): Promise<{ title: string; channelTitle: string } | null> {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { title?: string; author_name?: string };
    return { title: j.title ?? "", channelTitle: j.author_name ?? "" };
  } catch {
    return null;
  }
}

/** Table not created yet (migration not run): behave as an empty history. */
function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /youtube_watch_history/.test(error.message ?? "");
}

const COLS = "video_id,title,thumbnail,channel_title,position_sec,duration_sec,watched_at";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const db = supabaseForUserData();

  const videoId = params.get("videoId");
  if (videoId) {
    if (!VIDEO_ID.test(videoId)) return NextResponse.json({ error: "Bad videoId" }, { status: 400 });
    const { data, error } = await db.from(TABLE).select(COLS).eq("user_id", user.id).eq("video_id", videoId).maybeSingle();
    if (missingTable(error)) return NextResponse.json({ entry: null, missingTable: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ entry: data ? toEntry(data as Row) : null });
  }

  const limit = Math.min(Math.max(Number(params.get("limit")) || 50, 1), 200);
  const { data, error } = await db
    .from(TABLE)
    .select(COLS)
    .eq("user_id", user.id)
    .order("watched_at", { ascending: false })
    .limit(limit);
  if (missingTable(error)) return NextResponse.json({ items: [], missingTable: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ items: ((data ?? []) as Row[]).map(toEntry) });
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const videoId = typeof body.videoId === "string" ? body.videoId : "";
  if (!VIDEO_ID.test(videoId)) return NextResponse.json({ error: "Bad videoId" }, { status: 400 });
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);

  const t = num(body.t);
  const d = num(body.d);
  const at = typeof body.at === "number" && Number.isFinite(body.at) ? new Date(Math.min(body.at, Date.now())) : new Date();
  const db = supabaseForUserData();

  const { data: existing, error: readError } = await db
    .from(TABLE)
    .select("title,watched_at")
    .eq("user_id", user.id)
    .eq("video_id", videoId)
    .maybeSingle();
  if (missingTable(readError)) return NextResponse.json({ ok: false, missingTable: true });
  // A position saved later on another device wins over this (older) one.
  if (t !== null && existing?.watched_at && new Date(existing.watched_at as string).getTime() > at.getTime()) {
    return NextResponse.json({ ok: true, stale: true });
  }

  const row: Record<string, unknown> = { user_id: user.id, video_id: videoId, watched_at: at.toISOString() };
  if (t !== null) row.position_sec = t;
  if (d !== null && d > 0) row.duration_sec = d;
  let title = str(body.title);
  let channelTitle = str(body.channelTitle);
  if (!title && !existing?.title) {
    const meta = await oembed(videoId);
    title = meta?.title || null;
    channelTitle = channelTitle ?? (meta?.channelTitle || null);
  }
  if (title) row.title = title;
  if (channelTitle) row.channel_title = channelTitle;
  const thumbnail = str(body.thumbnail);
  if (thumbnail) row.thumbnail = thumbnail;

  const { error } = await db.from(TABLE).upsert(row, { onConflict: "user_id,video_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const videoId = new URL(req.url).searchParams.get("videoId") ?? "";
  if (!VIDEO_ID.test(videoId)) return NextResponse.json({ error: "Bad videoId" }, { status: 400 });
  const { error } = await supabaseForUserData().from(TABLE).delete().eq("user_id", user.id).eq("video_id", videoId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
