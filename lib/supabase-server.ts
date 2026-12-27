import { createClient, type SupabaseClient } from "@supabase/supabase-js";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseServer = createClient(supabaseUrl || "https://placeholder.supabase.co", anonKey);
/** One client for the whole server: it was made again for every query. */
let serviceClient: SupabaseClient | null = null;
export function getSupabaseServiceClient(): SupabaseClient | null {
    if (serviceClient)
        return serviceClient;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !key)
        return null;
    serviceClient = createClient(supabaseUrl, key, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return serviceClient;
}
export function supabaseForUserData(): SupabaseClient {
    return getSupabaseServiceClient() ?? supabaseServer;
}
