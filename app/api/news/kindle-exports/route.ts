import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { KINDLE_EPUB_MAX_ARTICLES } from "@/lib/guardian-kindle-epub";
import type {
    KindleExportHistoryItem,
    KindleExportHistoryRecord,
} from "@/lib/kindle-export-history";
import { supabaseForUserData } from "@/lib/supabase-server";

export const runtime = "nodejs";

const MAX_BATCHES_PER_USER = 200;

const itemSchema = z.object({
    title: z.string().trim().min(1).max(600),
    url: z.string().trim().min(1).max(8000),
    source: z.enum(["engoo", "guardian", "hbr", "bongda", "vnexpress"]),
});

const postSchema = z.object({
    exportedAtIso: z.string().min(16).max(40).refine((s) => {
        const ms = Date.parse(s);
        return !Number.isNaN(ms);
    }, "invalid exportedAtIso"),
    filename: z.string().trim().min(1).max(260),
    items: z.array(itemSchema).min(1).max(KINDLE_EPUB_MAX_ARTICLES),
});

function rowToRecord(r: {
    id: string;
    exported_at: string;
    filename: string;
    items: unknown;
}): KindleExportHistoryRecord | null {
    if (!Array.isArray(r.items))
        return null;
    const items = r.items as KindleExportHistoryItem[];
    for (const it of items) {
        if (
            !it
            || typeof it.title !== "string"
            || typeof it.url !== "string"
            || !["engoo", "guardian", "hbr", "bongda", "vnexpress"].includes(it.source)
        )
            return null;
    }
    return {
        id: r.id,
        exportedAtIso: r.exported_at,
        filename: r.filename,
        items,
    };
}

/** List newest export batches for the signed-in user (newest first). */
export async function GET(req: Request) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    try {
        const db = supabaseForUserData();
        const { data, error } = await db
            .from("kindle_export_batches")
            .select("id,exported_at,filename,items")
            .eq("user_id", user.id)
            .order("exported_at", { ascending: false })
            .limit(MAX_BATCHES_PER_USER);
        if (error)
            throw error;
        const batches: KindleExportHistoryRecord[] = [];
        for (const raw of data ?? []) {
            const rec = rowToRecord(raw as {
                id: string;
                exported_at: string;
                filename: string;
                items: unknown;
            });
            if (rec)
                batches.push(rec);
        }
        return NextResponse.json({ batches });
    }
    catch (e) {
        console.error("news/kindle-exports GET", e);
        return NextResponse.json({ code: "SERVER" }, { status: 500 });
    }
}

async function pruneOverflow(
    db: ReturnType<typeof supabaseForUserData>,
    userId: string,
): Promise<void> {
    const { data: rows, error } = await db
        .from("kindle_export_batches")
        .select("id")
        .eq("user_id", userId)
        .order("exported_at", { ascending: false });
    if (error || !rows?.length)
        return;
    const overflow = rows.slice(MAX_BATCHES_PER_USER) as { id: string }[];
    const ids = overflow.map((r) => r.id).filter(Boolean);
    if (ids.length === 0)
        return;
    await db.from("kindle_export_batches").delete().in("id", ids);
}

export async function POST(req: Request) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    let json: unknown;
    try {
        json = await req.json();
    }
    catch {
        return NextResponse.json({ code: "BAD_JSON" }, { status: 400 });
    }
    const parsed = postSchema.safeParse(json);
    if (!parsed.success)
        return NextResponse.json({ code: "BAD_BODY" }, { status: 400 });
    const exportedMs = Date.parse(parsed.data.exportedAtIso);
    const skewMs = 24 * 60 * 60 * 1000;
    if (
        exportedMs > Date.now() + skewMs
        || exportedMs < Date.now() - 365 * 24 * 60 * 60 * 1000
    ) {
        return NextResponse.json({ code: "BAD_BODY" }, { status: 400 });
    }
    try {
        const db = supabaseForUserData();
        const { data, error } = await db
            .from("kindle_export_batches")
            .insert({
                user_id: user.id,
                exported_at: parsed.data.exportedAtIso,
                filename: parsed.data.filename,
                items: parsed.data.items,
            })
            .select("id,exported_at,filename,items")
            .single();
        if (error)
            throw error;
        await pruneOverflow(db, user.id);
        const rec = rowToRecord(data as {
            id: string;
            exported_at: string;
            filename: string;
            items: unknown;
        });
        if (!rec)
            return NextResponse.json({ code: "SERVER" }, { status: 500 });
        return NextResponse.json({ batch: rec });
    }
    catch (e) {
        console.error("news/kindle-exports POST", e);
        return NextResponse.json({ code: "SERVER" }, { status: 500 });
    }
}

/** Delete all Kindle export history rows for the signed-in user. */
export async function DELETE(req: Request) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
    try {
        const db = supabaseForUserData();
        const { error } = await db
            .from("kindle_export_batches")
            .delete()
            .eq("user_id", user.id);
        if (error)
            throw error;
        return NextResponse.json({ ok: true });
    }
    catch (e) {
        console.error("news/kindle-exports DELETE", e);
        return NextResponse.json({ code: "SERVER" }, { status: 500 });
    }
}
