import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import {
    inferTopicFromSetName,
    normalizeFlashcardTopic,
    resolveSetTopic,
} from "@/lib/flashcard-set-topics";
import { supabaseServer } from "@/lib/supabase-server";
import { loadFlashcardSetCounts } from "@/lib/flashcard-set-counts";
export async function GET(req: Request) {
    const user = await resolveIeltsGuestOrAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        const { data, error } = await supabaseServer
            .from("flashcard_sets")
            .select("id,name,created_at,pinned,topic")
            .eq("user_id", user.id)
            .order("pinned", { ascending: false })
            .order("created_at", { ascending: false });
        if (error)
            throw error;
        const setRows = data ?? [];
        const setIds = setRows.map((r) => r.id as string);
        const countsBySet = await loadFlashcardSetCounts(user.id, setIds);
        const sets = setRows.map((r) => {
            const c = countsBySet.get(r.id as string) ?? {
                cardCount: 0,
                activeCount: 0,
            };
            return {
                id: r.id,
                name: r.name,
                createdAt: r.created_at,
                pinned: r.pinned ?? false,
                topic: resolveSetTopic(r.name as string, r.topic as string | null),
                cardCount: c.cardCount,
                activeCount: c.activeCount,
            };
        });
        return NextResponse.json(sets);
    }
    catch (e) {
        console.error("flashcards sets GET", e);
        return NextResponse.json({ error: "Failed to load sets" }, { status: 500 });
    }
}
export async function POST(req: Request) {
    const user = await resolveIeltsGuestOrAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    try {
        const body = await req.json();
        const name = typeof body?.name === "string" ? body.name.trim() || "New set" : "New set";
        const topic =
            body?.topic != null
                ? normalizeFlashcardTopic(body.topic)
                : inferTopicFromSetName(name);
        const { data, error } = await supabaseServer
            .from("flashcard_sets")
            .insert({ user_id: user.id, name, topic })
            .select("id,name,created_at,pinned,topic")
            .single();
        if (error)
            throw error;
        return NextResponse.json({
            id: data.id,
            name: data.name,
            createdAt: data.created_at,
            pinned: data.pinned ?? false,
            topic: resolveSetTopic(data.name, data.topic),
        });
    }
    catch (e) {
        console.error("flashcards sets POST", e);
        return NextResponse.json({ error: "Failed to create set" }, { status: 500 });
    }
}
