import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { KB_NOT_FOUND_ANSWER, type KbAskSource } from "@/lib/kb-documents";
import { kbBuildTsQuery, kbEmbed, kbEnsureIndexed, kbFuseMatches, kbPhraseMatches } from "@/lib/kb-search-server";
import { supabaseForUserData } from "@/lib/supabase-server";

/**
 * Conversational Q&A over the user's KB documents (RAG).
 * The model may only use the retrieved passages; every claim must cite [n]; otherwise it must say "not found".
 */
export const maxDuration = 60;

const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(40),
});

const MATCH_COUNT = 10;
const HISTORY_TURNS = 8;

type MatchRow = {
  id: number;
  doc_id: string;
  chunk_index: number;
  heading: string;
  content: string;
  score: number;
};

const CONDENSE_PROMPT = `Rewrite the user's LAST message as a standalone search query for a personal knowledge base of uploaded documents (work policies, study notes, …), resolving references to earlier turns (e.g. "thế còn thẻ tín dụng?" → the full question). Keep the user's language. Output only the query.`;

const ANSWER_PROMPT = `Bạn là trợ lý tra cứu tài liệu cá nhân (tài liệu nghiệp vụ, ghi chú học tập, …). Bạn CHỈ được dùng các ĐOẠN TÀI LIỆU được cung cấp trong tin nhắn cuối (đánh số [1], [2], ...).

QUY TẮC BẮT BUỘC — vi phạm là lỗi nghiêm trọng:
1. TUYỆT ĐỐI KHÔNG bịa, suy đoán hay dùng kiến thức bên ngoài (chính sách, phí, hạn mức, thời gian, điều kiện, quy trình, định nghĩa, ví dụ…). Không "thường thì", không "có thể là".
2. Mọi ý đưa ra phải có trích nguồn ở CUỐI CHÍNH DÒNG ĐÓ, dạng [1] hoặc [1][3]. KHÔNG gom các nguồn lại ở cuối câu trả lời. Ý nào không có nguồn thì KHÔNG được viết.
3. Số liệu, phí, hạn mức, ngày, mã, tên riêng, từ vựng/thuật ngữ: chép ĐÚNG như tài liệu.
4. Nếu các đoạn tài liệu không trả lời được câu hỏi, trả lời đúng một câu: "${KB_NOT_FOUND_ANSWER}" Có thể thêm 1 câu ngắn nêu tài liệu có nói về chủ đề gần đó (kèm nguồn), nhưng không suy diễn.
5. Nếu tài liệu chỉ trả lời được một phần, trả lời phần có nguồn và nói rõ phần nào không có trong tài liệu.
6. Lịch sử hội thoại chỉ để hiểu ngữ cảnh câu hỏi; thông tin trong các câu trả lời trước KHÔNG phải là nguồn.
8. ĐÚNG ĐỐI TƯỢNG: chỉ dùng đoạn nói về ĐÚNG nghiệp vụ/sản phẩm được hỏi. Ví dụ hỏi "khóa MyVIB" thì KHÔNG được lấy quy trình "khóa thẻ" để trả lời, dù có chữ giống nhau. Nếu tài liệu chỉ có thông tin rời rạc, chỉ nêu đúng các câu đó và nói rõ "tài liệu không có quy trình đầy đủ cho …".
9. Giữ đúng phân loại của tài liệu: điều cần XÁC NHẬN, điều cần TƯ VẤN, thao tác HỆ THỐNG là các mục khác nhau, không trộn lẫn. Câu hỏi hỏi mục nào thì trả lời mục đó.
7. Nếu các đoạn tài liệu nói KHÁC NHAU về cùng một việc (phí, hạn mức, quy trình…): nêu rõ cả hai kèm nguồn, rồi ghi "→ Theo policy mới hơn: …" dựa vào ngày policy (nguồn có ngày mới hơn được ưu tiên; nguồn không có ngày thì coi là cũ hơn). Không được lặng lẽ chọn một bên.

Cách trình bày: tiếng Việt, ngắn gọn, đi thẳng vào ý. Dùng gạch đầu dòng "- " cho các bước/điều kiện; ý con nằm dưới một ý thì viết "  - " (2 dấu cách + gạch). Không dùng markdown khác (không **, không #, không "+").
Ví dụ:
- Xác nhận thông tin thẻ với khách [1]
- Tư vấn:
  - Khoá thẻ không chặn giao dịch định kỳ [2]
  - Nếu mất điện thoại: tư vấn khoá SIM [2]`;

function citedNumbers(answer: string): Set<number> {
  const out = new Set<number>();
  for (const m of answer.matchAll(/\[(\d{1,2})\]/g)) out.add(Number(m[1]));
  return out;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  const last = parsed.success ? parsed.data.messages[parsed.data.messages.length - 1] : null;
  if (!parsed.success || last?.role !== "user") {
    return NextResponse.json({ error: "Câu hỏi không hợp lệ." }, { status: 400 });
  }
  const history = parsed.data.messages.slice(-HISTORY_TURNS * 2);
  const question = last.content.trim();
  // Answering needs care (right topic, no mixing of procedures): gpt-4.1 is clearly better than mini here.
  const model = process.env.KB_ANSWER_MODEL?.trim() || "gpt-4.1";
  const condenseModel = "gpt-4.1-mini";
  const openai = new OpenAI({ apiKey });
  const db = supabaseForUserData();

  try {
    // 0. Index any documents that were saved without chunks (otherwise they can never be found).
    const indexing = kbEnsureIndexed(db, user.id).catch(() => 0);
    // Titles for the source list, fetched in parallel instead of after retrieval (Supabase round trips are slow).
    const docsMeta = db.from("kb_documents").select("id, title, policy_date").eq("user_id", user.id);

    // 1. Standalone query (only needed for follow-ups).
    let query = question;
    if (history.length > 1) {
      const c = await openai.chat.completions.create({
        model: condenseModel,
        temperature: 0,
        max_tokens: 200,
        messages: [
          { role: "system", content: CONDENSE_PROMPT },
          {
            role: "user",
            content: history.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`).join("\n\n"),
          },
        ],
      });
      query = c.choices[0]?.message?.content?.trim() || question;
    }

    // 2. Hybrid retrieval.
    const phraseP = kbPhraseMatches(db, user.id, query);
    const [[embedding]] = await Promise.all([kbEmbed(openai, [query]), indexing]);
    const [match, phraseRows] = await Promise.all([
      db.rpc("kb_match_chunks", {
        p_user_id: user.id,
        p_embedding: JSON.stringify(embedding),
        p_tsquery: kbBuildTsQuery(query),
        p_count: 20,
      }),
      phraseP,
    ]);
    if (match.error) {
      console.error("[kb/ask] match", match.error);
      return NextResponse.json(
        { error: "Chưa bật tìm kiếm AI. Chạy scripts/sql/kb_chunks.sql trên Supabase rồi lưu lại tài liệu." },
        { status: 503 },
      );
    }
    const rows = kbFuseMatches((match.data ?? []) as MatchRow[], phraseRows, MATCH_COUNT);
    if (!rows.length) {
      return NextResponse.json({ answer: KB_NOT_FOUND_ANSWER, sources: [], query, notFound: true });
    }

    const docsRes = await docsMeta;
    const docMeta = new Map(
      ((docsRes.data ?? []) as { id: string; title: string; policy_date: string | null }[]).map((d) => [
        String(d.id),
        d,
      ]),
    );

    const sources: KbAskSource[] = rows.map((r, i) => ({
      n: i + 1,
      docId: String(r.doc_id),
      docTitle: docMeta.get(String(r.doc_id))?.title ?? "(không rõ)",
      policyDate: docMeta.get(String(r.doc_id))?.policy_date ?? null,
      heading: r.heading,
      content: r.content,
      cited: false,
    }));
    const context = sources
      .map(
        (s) =>
          `[${s.n}] Tài liệu: ${s.docTitle}${s.heading ? ` > ${s.heading}` : ""}${
            s.policyDate ? ` (ngày policy: ${s.policyDate})` : ""
          }\n${s.content}`,
      )
      .join("\n\n---\n\n");

    // 3. Grounded answer, streamed as NDJSON: meta (sources) → delta… → done (citation flags).
    const stream = await openai.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 1500,
      stream: true,
      messages: [
        { role: "system", content: ANSWER_PROMPT },
        // Old [n] markers referred to earlier source lists — strip so they can't be mistaken for current sources.
        ...history.slice(0, -1).map((m) => ({ role: m.role, content: m.content.replace(/\[\d{1,2}\]/g, "") })),
        {
          role: "user",
          content: `ĐOẠN TÀI LIỆU:\n\n${context}\n\n=====\nCÂU HỎI: ${question}`,
        },
      ],
    });

    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (o: unknown) => controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
        send({ type: "meta", sources, query });
        let answer = "";
        try {
          for await (const part of stream) {
            const t = part.choices[0]?.delta?.content;
            if (t) {
              answer += t;
              send({ type: "delta", text: t });
            }
          }
          answer = answer.trim() || KB_NOT_FOUND_ANSWER;
          const cited = citedNumbers(answer);
          const notFound = answer.startsWith(KB_NOT_FOUND_ANSWER.slice(0, 20));
          // Safety net: an answer with claims but no valid citation is flagged in the UI.
          const uncited = !notFound && !sources.some((s) => cited.has(s.n));
          send({ type: "done", answer, cited: [...cited], notFound, uncited });
        } catch (e) {
          console.error("[kb/ask] stream", e);
          send({ type: "error", error: "AI bị ngắt giữa chừng, thử lại." });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("[kb/ask]", e);
    return NextResponse.json({ error: "AI đang lỗi, thử lại sau." }, { status: 502 });
  }
}
