import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
export async function PATCH(req: Request, { params }: {
    params: Promise<{
        cardId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { cardId } = await params;
    try {
        const body = await req.json();
        const word = typeof body?.word === "string" ? body.word.trim() : undefined;
        const definition = typeof body?.definition === "string" ? body.definition.trim() : undefined;
        const example = typeof body?.example === "string" ? body.example.trim() : undefined;
        const setIdRaw = body?.setId;
        const setId =
            typeof setIdRaw === "string" && setIdRaw.trim().length > 0
                ? setIdRaw.trim()
                : undefined;
        if (
            word === undefined &&
            definition === undefined &&
            example === undefined &&
            setId === undefined
        ) {
            return NextResponse.json(
                { error: "word, definition, example, or setId required" },
                { status: 400 },
            );
        }
        const updates: {
            word?: string;
            definition?: string;
            example?: string;
            set_id?: string;
        } = {};
        if (word !== undefined)
            updates.word = word;
        if (definition !== undefined)
            updates.definition = definition;
        if (example !== undefined)
            updates.example = example;
        if (setId !== undefined) {
            const { data: targetSet, error: setErr } = await supabaseServer
                .from("flashcard_sets")
                .select("id")
                .eq("id", setId)
                .eq("user_id", user.id)
                .maybeSingle();
            if (setErr)
                throw setErr;
            if (!targetSet) {
                return NextResponse.json({ error: "Set not found" }, { status: 404 });
            }
            updates.set_id = setId;
        }
        if (Object.keys(updates).length === 0) {
            return NextResponse.json({ error: "No updates" }, { status: 400 });
        }
        const { data, error } = await supabaseServer
            .from("flashcard_cards")
            .update(updates)
            .eq("id", cardId)
            .eq("user_id", user.id)
            .select("id,set_id,word,definition,example,created_at")
            .single();
        if (error) {
            if (error.code === "23505") {
                return NextResponse.json(
                    { error: "duplicate_word_in_set" },
                    { status: 409 },
                );
            }
            throw error;
        }
        return NextResponse.json({
            id: data.id,
            setId: data.set_id,
            word: data.word,
            definition: data.definition ?? "",
            example: data.example ?? "",
            createdAt: data.created_at,
        });
    }
    catch (e) {
        console.error("flashcards card PATCH", e);
        return NextResponse.json({ error: "Failed to update card" }, { status: 500 });
    }
}
export async function DELETE(req: Request, { params }: {
    params: Promise<{
        cardId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { cardId } = await params;
    try {
        const { error } = await supabaseServer
            .from("flashcard_cards")
            .delete()
            .eq("id", cardId)
            .eq("user_id", user.id);
        if (error)
            throw error;
        return NextResponse.json({ ok: true });
    }
    catch (e) {
        console.error("flashcards card DELETE", e);
        return NextResponse.json({ error: "Failed to delete card" }, { status: 500 });
    }
}
