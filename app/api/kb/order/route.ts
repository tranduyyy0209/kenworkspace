import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

const bodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(1000),
});

/** Save the sidebar's manual order: `ids` top → bottom. */
export async function PUT(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  const db = supabaseForUserData();
  const results = await Promise.all(
    parsed.data.ids.map((id, i) =>
      db.from("kb_documents").update({ sort_order: i }).eq("id", id).eq("user_id", user.id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    console.error("[kb/order]", failed.error);
    return NextResponse.json({ error: "Không lưu được thứ tự." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
