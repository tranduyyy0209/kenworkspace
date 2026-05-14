import { NextResponse } from "next/server";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Avoid treating Supabase timeouts / overload as “logged out” (would clear localStorage). */
export async function GET(req: Request) {
    const auth = req.headers.get("authorization");
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = supabaseForUserData();
    const {
        data: session,
        error: sessionErr,
    } = await db
        .from("auth_sessions")
        .select("user_id")
        .eq("token", token)
        .maybeSingle();
    if (sessionErr) {
        console.error("[auth/me] session lookup failed", sessionErr);
        return NextResponse.json(
            { error: "service_unavailable", detail: "session_lookup" },
            { status: 503 },
        );
    }
    if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const {
        data: user,
        error: userErr,
    } = await db
        .from("auth_users")
        .select("id, username, created_at, email, password_hash, avatar_url")
        .eq("id", session.user_id)
        .single();
    if (userErr) {
        if (userErr.code === "PGRST116") {
            return NextResponse.json({ error: "User not found" }, { status: 401 });
        }
        console.error("[auth/me] user lookup failed", userErr);
        return NextResponse.json(
            { error: "service_unavailable", detail: "user_lookup" },
            { status: 503 },
        );
    }
    if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 401 });
    }
    return NextResponse.json({
        user: {
            id: user.id,
            username: user.username,
            email: user.email ?? null,
            hasPassword: Boolean(user.password_hash),
            avatarUrl: user.avatar_url ?? null,
        },
    });
}
