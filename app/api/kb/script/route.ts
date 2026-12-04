import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  defaultKbCallScript,
  KB_SCRIPT_MAX_LINE,
  KB_SCRIPT_MAX_LINES,
  KB_SCRIPT_MAX_STEPS,
  type KbCallScript,
} from "@/lib/kb-call-script";
import { supabaseForUserData } from "@/lib/supabase-server";

/** The user's call script (`kb_call_scripts`, scripts/sql/kb_call_scripts.sql). */

function isMissingTable(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  return /kb_call_scripts/i.test(err.message ?? "") && /does not exist|schema cache/i.test(err.message ?? "");
}

function isMissingColumn(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42703" || /verify_questions|workcodes/i.test(err.message ?? "");
}

const BANK_MISSING =
  "Chưa có cột lưu câu hỏi xác thực. Chạy lại scripts/sql/kb_call_scripts.sql trên Supabase để lưu kho câu hỏi.";

const MISSING_TABLE = "Chưa có bảng kb_call_scripts. Chạy scripts/sql/kb_call_scripts.sql trên Supabase để lưu kịch bản.";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = supabaseForUserData();
  let { data, error } = await db
    .from("kb_call_scripts")
    .select("agent_name, steps, updated_at, verify_questions, workcodes")
    .eq("user_id", user.id)
    .maybeSingle();
  let bankMissing = false;
  if (error && isMissingColumn(error)) {
    // verify_questions not added yet (scripts/sql/kb_call_scripts.sql): still serve the script.
    bankMissing = true;
    ({ data, error } = await db
      .from("kb_call_scripts")
      .select("agent_name, steps, updated_at")
      .eq("user_id", user.id)
      .maybeSingle());
  }
  if (error) {
    if (isMissingTable(error)) {
      return NextResponse.json({ script: defaultKbCallScript(), saved: false, warning: MISSING_TABLE });
    }
    console.error("[kb/script] get", error);
    return NextResponse.json({ error: "Không tải được kịch bản." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ script: defaultKbCallScript(), saved: false });
  const script: KbCallScript = {
    agentName: (data as { agent_name: string }).agent_name ?? "",
    steps: (data as { steps: KbCallScript["steps"] }).steps ?? [],
    updatedAt: (data as { updated_at: string }).updated_at,
    verifyQuestions: (data as { verify_questions?: KbCallScript["verifyQuestions"] }).verify_questions ?? [],
    workcodes: (data as { workcodes?: string[] }).workcodes ?? [],
  };
  return NextResponse.json({ script, saved: true, ...(bankMissing ? { warning: BANK_MISSING } : {}) });
}

const scriptSchema = z.object({
  agentName: z.string().trim().max(60),
  steps: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        title: z.string().trim().min(1).max(60),
        lines: z.array(z.string().trim().min(1).max(KB_SCRIPT_MAX_LINE)).max(KB_SCRIPT_MAX_LINES),
        required: z.boolean().optional(),
      }),
    )
    .max(KB_SCRIPT_MAX_STEPS),
  /** updatedAt the client started editing from; null when it started from the default script. */
  baseUpdatedAt: z.string().nullable().optional(),
  verifyQuestions: z
    .array(z.object({
          id: z.string().min(1).max(80),
          type: z.enum(["cn", "tc"]),
          text: z.string().trim().min(1).max(300),
          group: z.string().trim().max(80).optional(),
        }))
    .max(300)
    .optional(),
  workcodes: z.array(z.string().trim().min(1).max(200)).max(500).optional(),
});

export async function PUT(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = scriptSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Kịch bản không hợp lệ (bước cần có tên, câu không được trống)." }, { status: 400 });
  }
  const db = supabaseForUserData();
  // Refuse to overwrite a version newer than the one being edited (e.g. another tab or device saved since).
  if (parsed.data.baseUpdatedAt !== undefined) {
    const cur = await db.from("kb_call_scripts").select("updated_at").eq("user_id", user.id).maybeSingle();
    const curAt = (cur.data as { updated_at?: string } | null)?.updated_at ?? null;
    const base = parsed.data.baseUpdatedAt;
    const stale = curAt !== null && (base === null || new Date(curAt).getTime() !== new Date(base).getTime());
    if (stale) {
      return NextResponse.json(
        { error: "Kịch bản vừa được cập nhật ở nơi khác. Bấm Huỷ rồi Sửa lại để lấy bản mới nhất.", code: "stale" },
        { status: 409 },
      );
    }
  }
  const updatedAt = new Date().toISOString();
  const { error } = await db.from("kb_call_scripts").upsert({
    user_id: user.id,
    agent_name: parsed.data.agentName,
    steps: parsed.data.steps,
    updated_at: updatedAt,
    ...(parsed.data.verifyQuestions !== undefined ? { verify_questions: parsed.data.verifyQuestions } : {}),
    ...(parsed.data.workcodes !== undefined ? { workcodes: parsed.data.workcodes } : {}),
  });
  if (error) {
    if (isMissingColumn(error)) return NextResponse.json({ error: BANK_MISSING }, { status: 503 });
    if (isMissingTable(error)) return NextResponse.json({ error: MISSING_TABLE }, { status: 503 });
    console.error("[kb/script] put", error);
    return NextResponse.json({ error: "Không lưu được kịch bản." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, updatedAt });
}
