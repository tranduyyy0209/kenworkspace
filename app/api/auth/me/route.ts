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
    // One round trip: the session and its user through the auth_sessions.user_id FK.
    const {
        data: session,
        error: sessionErr,
    } = await db
        .from("auth_sessions")
        .select("user_id, auth_users(id, username, created_at, email, password_hash, avatar_url)")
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
    type MeRow = {
        id: string;
        username: string;
        email: string | null;
        password_hash: string | null;
        avatar_url: string | null;
    };
    const joined = (session as { auth_users?: MeRow | MeRow[] | null }).auth_users;
    const user = Array.isArray(joined) ? joined[0] : joined;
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
