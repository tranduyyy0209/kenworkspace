import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { supabaseForUserData } from "@/lib/supabase-server";

/**
 * After a call: pick one workcode from the user's list and write a one-line topic,
 * from the questions asked in the KB chat and the answers given.
 */
export const maxDuration = 30;

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) }))
    .min(1)
    .max(40),
  note: z.string().max(1000).optional(),
});

const PROMPT = `Bạn giúp tổng đài viên ngân hàng VIB ghi nhận cuộc gọi sau khi kết thúc.
Đầu vào: các câu tổng đài viên đã hỏi trợ lý (mô tả việc khách gọi) và câu trả lời/câu thoại đã dùng, kèm note nhanh nếu có.
Nhiệm vụ:
1. "workcode": chọn ĐÚNG MỘT mục trong DANH SÁCH WORKCODE, chép nguyên văn. Chọn mục khớp nhất với việc CHÍNH khách gọi tới. Không có mục nào khớp thì để "".
2. "topic": chủ đề / nội dung cuộc gọi, MỘT dòng ngắn (tối đa ~15 từ), văn phong ghi chú nội bộ: "KH …, HD/tư vấn …". Chỉ ghi việc khách hỏi và hướng xử lý đã đưa; không bịa thông tin, không ghi số CCCD/SĐT/số tài khoản.
Trả về JSON: {"workcode": "...", "topic": "..."}`;

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success || !parsed.data.messages.some((m) => m.role === "user")) {
    return NextResponse.json({ error: "Chưa có câu hỏi nào trong khung chat để gợi ý." }, { status: 400 });
  }

  const row = await supabaseForUserData().from("kb_call_scripts").select("workcodes").eq("user_id", user.id).maybeSingle();
  const workcodes = ((row.data as { workcodes?: string[] } | null)?.workcodes ?? []).filter(Boolean);

  // Answers can be long: keep the start (the câu thoại) of each.
  const transcript = parsed.data.messages
    .map((m) => (m.role === "user" ? `Tổng đài viên hỏi: ${m.content}` : `Trợ lý trả lời: ${m.content.slice(0, 1200)}`))
    .join("\n\n");
  const note = parsed.data.note?.trim();

  try {
    const r = await createOpenAI({ apiKey }).chat.completions.create({
      model: "gpt-4.1-mini",
      temperature: 0,
      max_tokens: 200,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: PROMPT },
        {
          role: "user",
          content:
            `DANH SÁCH WORKCODE:\n${workcodes.length ? workcodes.map((w) => `- ${w}`).join("\n") : "(trống)"}\n\n` +
            (note ? `NOTE NHANH: ${note}\n\n` : "") +
            `HỘI THOẠI:\n${transcript}`,
        },
      ],
    });
    const out = JSON.parse(r.choices[0]?.message?.content ?? "{}") as { workcode?: string; topic?: string };
    const picked = (out.workcode ?? "").trim();
    // Only a workcode from the list (exact, else case-insensitive) — never an invented one.
    const workcode =
      workcodes.find((w) => w === picked) ?? workcodes.find((w) => w.toLowerCase() === picked.toLowerCase()) ?? "";
    const topic = (out.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    return NextResponse.json({ workcode, topic, hasList: workcodes.length > 0 });
  } catch (e) {
    console.error("[kb/workcode]", e);
    return NextResponse.json({ error: "Không gợi ý được, thử lại." }, { status: 500 });
  }
}
