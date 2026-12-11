import { supabaseForUserData } from "@/lib/supabase-server";
export type AuthUser = {
    id: string;
    username: string;
};
function authTokenFromRequest(req: Request): string | null {
    const auth = req.headers.get("authorization");
    const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
    if (bearer) {
        return bearer;
    }
    try {
        const q = new URL(req.url).searchParams.get("access_token")?.trim();
        if (q) {
            return q;
        }
    }
    catch {
        /* ignore */
    }
    return null;
}

export async function getAuthUser(req: Request): Promise<AuthUser | null> {
    const token = authTokenFromRequest(req);
    if (!token)
        return null;
    const db = supabaseForUserData();
    // One round trip: session + its user via the auth_sessions.user_id FK.
    const { data: session } = await db
        .from("auth_sessions")
        .select("user_id, auth_users(id, username)")
        .eq("token", token)
        .maybeSingle();
    if (!session)
        return null;
    const joined = (session as { auth_users?: AuthUser | AuthUser[] | null }).auth_users;
    const user = Array.isArray(joined) ? joined[0] : joined;
    if (!user?.id)
        return null;
    return { id: user.id, username: user.username };
}
