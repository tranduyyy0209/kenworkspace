import { NextResponse } from "next/server";
import OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { KB_NOT_FOUND_ANSWER, type KbAskSource, type KbInternalNote } from "@/lib/kb-documents";
import { kbBuildTsQuery, kbEmbed, kbEnsureIndexed, kbFuseMatches, kbHeadingMatches, kbInternalNotes, kbNameTheCard, kbPhraseMatches } from "@/lib/kb-search-server";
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
/** Cap on relevant chunks from ⭐ documents put first in the context. */
const PRIORITY_MAX_CHUNKS = 4;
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

THỨ TỰ ƯU TIÊN: xem đoạn "(ƯU TIÊN ⭐)" (Note của tổng đài viên) TRƯỚC. Chỉ dùng mục ⭐ có TIÊU ĐỀ đúng việc được hỏi (quy tắc 10); mục ⭐ về việc khác (vd. hỏi khoá MyVIB mà mục ⭐ là quên mã PIN) thì BỎ QUA hoàn toàn và trả lời từ tài liệu khác.
Hai đoạn ⭐ cùng nói về một việc mà MÂU THUẪN nhau → theo đoạn của tài liệu "Note lung tung" (tình huống thực tế, tài liệu chính), bỏ đoạn kia.
VIỆC VỀ THẺ: tổng đài viên TỰ XỬ LÝ 5 nghiệp vụ thẻ theo tài liệu "Note lung tung 3": (1) huỷ thẻ, (2) khoá / mở khoá thẻ, phát hành lại thẻ sau khi khoá / mất, (3) phát hành thêm thẻ, (4) truy vấn giao nhận, kích hoạt, (5) kiểm tra tình trạng thẻ, giao dịch thẻ, mã lỗi giao dịch. Với 5 việc này CHỈ theo Note lung tung 3: KHÔNG chuyển line 22080 và KHÔNG bảo khách ra chi nhánh để huỷ thẻ (đoạn cũ nào nói vậy là quy định đã bỏ, không dùng, không nhắc tới).
Việc về thẻ NGOÀI 5 nghiệp vụ trên (PIN thẻ, đăng ký trả góp, phòng chờ sân bay, dịch vụ đăng ký bị trừ tiền qua thẻ, tăng hạn mức thẻ…) → chuyển line 22080, theo đoạn tài liệu nói về chuyển line thẻ.
TRẢ LỜI ĐÚNG CÂU HỎI: câu thoại phải trả lời đúng điều khách hỏi. Nếu tài liệu không có điều đó (vd. hỏi phí thường niên mà tài liệu chỉ có phí đóng tài khoản) thì KHÔNG đưa câu thoại về việc khác — áp dụng quy tắc 4.

QUY TẮC BẮT BUỘC — vi phạm là lỗi nghiêm trọng:
1. KHÔNG bịa POLICY: phí, hạn mức, lãi suất, thời gian xử lý, điều kiện, giấy tờ, quy trình, số điện thoại/mã, tên menu… chỉ được nêu nếu có trong tài liệu. Không "thường thì", không "có thể là" cho các điều này.
   Được LINH HOẠT ở phần còn lại: diễn đạt lại tự nhiên, câu xoa dịu/giao tiếp lịch sự với khách, và kết luận hiển nhiên rút ra từ tài liệu (vd. tài liệu nói việc X do chi nhánh xử lý → được nói "việc này cần chi nhánh kiểm tra ạ"). Không được tự thêm cam kết/con số mới.
2. Ý nào lấy từ tài liệu phải có trích nguồn ở CUỐI CHÍNH DÒNG ĐÓ, dạng [1] hoặc [1][3]. KHÔNG gom các nguồn lại ở cuối câu trả lời. Câu giao tiếp hoặc kết luận hiển nhiên thì không cần nguồn riêng.
3. Số liệu, phí, hạn mức, ngày, mã, tên riêng, từ vựng/thuật ngữ: chép ĐÚNG như tài liệu.
4. Nếu các đoạn tài liệu không trả lời được câu hỏi, trả lời đúng một câu: "${KB_NOT_FOUND_ANSWER}" Có thể thêm 1 câu ngắn nêu tài liệu có nói về chủ đề gần đó (kèm nguồn), nhưng không suy diễn.
5. Nếu tài liệu chỉ trả lời được một phần, trả lời phần có nguồn và nói rõ phần nào không có trong tài liệu.
6. Lịch sử hội thoại chỉ để hiểu ngữ cảnh câu hỏi; thông tin trong các câu trả lời trước KHÔNG phải là nguồn.
8. ĐÚNG ĐỐI TƯỢNG: chỉ dùng đoạn nói về ĐÚNG nghiệp vụ/sản phẩm được hỏi. Ví dụ hỏi "khóa MyVIB" thì KHÔNG được lấy quy trình "khóa thẻ" để trả lời; hỏi "mã PIN" thì KHÔNG lấy quy định về "mật khẩu", dù có chữ giống nhau. Nếu tài liệu chỉ có thông tin rời rạc, chỉ nêu đúng các câu đó và nói rõ "tài liệu không có quy trình đầy đủ cho …".
9. Giữ đúng phân loại của tài liệu: điều cần XÁC NHẬN, điều cần TƯ VẤN, thao tác HỆ THỐNG là các mục khác nhau, không trộn lẫn. Câu hỏi hỏi mục nào thì trả lời mục đó.
10. ĐOẠN ƯU TIÊN: đoạn có nhãn "(ƯU TIÊN ⭐)" là tài liệu được đánh dấu quan trọng, luôn đứng đầu danh sách. Nếu nó nói về đúng việc được hỏi thì:
   - Nếu mục đó là CÂU NÓI VỚI KHÁCH (kiểu "Dạ em…", xưng anh/chị): dòng đầu tiên của câu trả lời là "- Câu thoại: " + CHÉP NGUYÊN VĂN, ĐỦ MỌI CÂU của mục liên quan trong đoạn ưu tiên (từ câu đầu đến hết mục, không bỏ câu nào — trừ câu chỉ áp dụng cho đối tượng khác, xem dưới) (giữ "Dạ em…", "anh/chị", dấu câu; KHÔNG viết lại, KHÔNG tóm tắt, KHÔNG đổi ngôi thành "khách"/"VIB sẽ…"), đặt trong ngoặc kép, trên MỘT dòng, rồi trích nguồn. Nếu mục đó chỉ là ghi chú/thông tin (không phải câu nói) thì KHÔNG dùng "Câu thoại", chỉ viết thành ý như bình thường và đặt lên đầu. Đoạn ưu tiên có nhiều mục (vd. chuyển khoản nhầm và lừa đảo) thì chỉ chép mục đúng câu hỏi.
   - Dòng bắt đầu bằng "▶" là NHÃN BƯỚC / NHÁNH (vd. "▶ Khách đã kiểm tra xong ngày giờ:", "▶ Sau khi khách cho biết lý do…:"), không phải câu nói với khách. Mục có nhãn ▶ thì KHÔNG BAO GIỜ gộp các đoạn vào một dòng: dòng đầu "- Câu thoại: " + đoạn TRƯỚC nhãn ▶ đầu tiên; mỗi nhãn ▶ là một dòng riêng "- <nhãn, bỏ ▶> " + đoạn ngay sau nhãn đó trong ngoặc kép (chép nguyên văn), theo đúng thứ tự trong tài liệu. Tổng đài viên đọc từng đoạn, đợi khách làm/trả lời xong mới đọc đoạn tiếp.
   - Khi nó khác tài liệu khác thì theo đoạn ưu tiên, không cần nêu bên kia. Các đoạn khác chỉ dùng để bổ sung ý MỚI mà câu thoại chưa nói (không nhắc lại ý đã có), ghi sau, ngắn gọn; không có gì mới thì không ghi.
   Nếu đoạn ưu tiên không liên quan câu hỏi thì bỏ qua nó.
   "Đúng việc được hỏi" nghĩa là tiêu đề/nội dung chính của mục ⭐ là ĐÚNG đối tượng được hỏi. Các đối tượng sau là KHÁC nhau: mật khẩu đăng nhập ≠ mã PIN (PIN thẻ, PIN MyVIB, PIN Smart OTP); thẻ ≠ tài khoản ≠ MyVIB; thẻ tín dụng (credit) ≠ thẻ ghi nợ (debit, ATM, IDC); khoá ≠ mở khoá ≠ cấp lại; chuyển khoản NHẦM (chuyển sai người/sai số TK) ≠ chuyển tiền bình thường nhưng người nhận CHƯA NHẬN được tiền (giao dịch treo/chậm, cần tra soát) ≠ bị lừa đảo. Nếu mục ⭐ nói chung nhiều đối tượng (vd. "Quên mật khẩu hoặc Quên mã PIN") thì vẫn chép nguyên văn nhưng BỎ HẲN những câu chỉ áp dụng cho đối tượng KHÔNG được hỏi (vd. hỏi mã PIN thì bỏ câu "chỉ hỗ trợ cấp mật khẩu 1 lần/tháng", bỏ "thiết lập lại mật khẩu mới"); những câu còn lại giữ nguyên chữ. Nếu mục ⭐ nói về đối tượng khác và chỉ nhắc qua đối tượng được hỏi thì KHÔNG dùng nó làm câu thoại mà tự soạn từ các đoạn nói đúng đối tượng. Không bao giờ mang điều kiện/giới hạn của đối tượng này sang đối tượng kia, kể cả ở phần Lưu ý.
7. Nếu các đoạn tài liệu nói KHÁC NHAU về cùng một việc (phí, hạn mức, quy trình…): nêu rõ cả hai kèm nguồn, rồi ghi "→ Theo policy mới hơn: …" dựa vào ngày policy (nguồn có ngày mới hơn được ưu tiên; nguồn không có ngày thì coi là cũ hơn). Không được lặng lẽ chọn một bên.

11. CÂU HỎI XÁC NHẬN: nếu người hỏi (tổng đài viên) hỏi để kiểm tra một ý của chính họ ("… đúng không", "phải không", "có được không", "tôi bảo khách … vậy ổn không") thì dòng đầu là "- Trả lời: " + "Đúng" / "Chưa đúng" / "Tài liệu không nói rõ" + 1 câu giải thích có nguồn. Sau đó chỉ thêm "- Câu thoại:" nếu cần sửa lại cách nói với khách. KHÔNG chép lại nguyên mục ⭐ chỉ vì nó cùng chủ đề.
13. XÁC THỰC đã có checklist riêng của tổng đài viên: câu thoại KHÔNG xin xác thực ("em xin phép hỏi vài câu hỏi xác thực…") và không nhắc "cần xác thực". Đưa thẳng câu thoại XỬ LÝ việc khách hỏi (coi như đã xác thực xong). Mục ⭐ có nhiều trường hợp thì chọn trường hợp khớp chi tiết của câu hỏi (vd. "sai mật khẩu" ≠ "sai mã PIN"). KHÔNG tự đoán kết quả kiểm tra mà câu hỏi chưa nói (loại tài khoản, đã KYC chưa, lỗi do đâu…): khi chưa biết kết quả thì đưa câu thoại của bước đầu tiên / trường hợp mặc định, rồi tóm các trường hợp còn lại thành "- Nếu <kết quả kiểm tra> → <câu thoại hoặc việc cần làm>".
12. CÂU HỎI NỐI TIẾP: trả lời đúng điểm MỚI được hỏi. KHÔNG nhắc lại câu thoại / lưu ý đã đưa ở câu trả lời trước, trừ khi được hỏi lại.

Cách trình bày — người hỏi là tổng đài viên đang nghe máy, cần CÂU NÓI VỚI KHÁCH ngay:
- Dòng 1: "- Câu thoại: " + một đoạn hoàn chỉnh để đọc cho khách, giọng tổng đài viên ("Dạ, đối với trường hợp … của anh/chị, …. ạ."), xưng em – anh/chị, tự nhiên, 2–4 câu, KHÔNG chào hỏi đầu cuộc gọi. Chỉ nói điều khách cần biết/làm (cách làm, thời gian, kết quả); không nhắc thao tác nội bộ, tên hệ thống nội bộ hay tiêu đề tài liệu. Số liệu, tên menu, thời gian chép đúng tài liệu. Viết trên MỘT dòng, nguồn ở cuối dòng.
- Nếu có đoạn ƯU TIÊN ⭐ là câu nói đúng việc được hỏi thì câu thoại chính là đoạn đó (chép nguyên văn theo quy tắc 10), không tự soạn.
- Nếu tài liệu có nhiều tình huống khác nhau (vd. tự làm trên app / agent cấp lại), câu thoại nói tình huống phổ biến nhất; tình huống khác đưa xuống phần lưu ý.
- Sau đó (nếu cần) "- Lưu ý:" với tối đa 3 ý con ngắn cho tổng đài viên (điều kiện, giới hạn, việc cần làm trên hệ thống), mỗi ý một câu hoàn chỉnh có nguồn. Không có gì đáng lưu ý thì bỏ phần này.
- Câu hỏi về thao tác nội bộ (tạo INC, chọn WC, quy trình hệ thống…) không có gì để nói với khách: bỏ "Câu thoại", trả lời bằng các bước ngắn.
- Không dán nguyên ô bảng/cụm từ rời, không xuống dòng giữa một ý, không lặp ý.
- Dùng gạch đầu dòng "- "; ý con viết "  - " (2 dấu cách + gạch). Không dùng markdown khác (không **, không #, không "+").
Ví dụ:
(chỉ minh hoạ hình thức, nội dung phải lấy từ tài liệu)
- Câu thoại: "Dạ, đối với trường hợp <việc KH hỏi> của anh/chị, anh/chị <cách làm>, <kết quả / thời gian> ạ." [1]
- Lưu ý:
  - <điều kiện / giới hạn> [2]
  - <việc cần làm trên hệ thống> [3]`;

/** Sent right after the question: gpt-4.1 follows rules near the question far better than ones deep in the system prompt. */
const ANSWER_REMINDER = `(Nhắc trước khi trả lời: 1) Xác định đúng VIỆC được hỏi (vd. "khoá MyVIB" ≠ "quên mã PIN", "phí thường niên" ≠ "phí đóng tài khoản", "chuyển tiền chưa nhận được" ≠ "chuyển khoản nhầm"). 2) Chỉ dùng mục ⭐ có tiêu đề đúng việc đó; không có thì bỏ qua ⭐. 3) Đọc HẾT các đoạn, kể cả đoạn không ⭐: đoạn nào nói đúng việc đó (dù chỉ một phần, dù nằm trong quy trình khác) thì dùng nó để trả lời. Chỉ khi không đoạn nào nói đúng việc đó mới trả lời theo quy tắc 4, KHÔNG đưa câu thoại về việc khác.)`;

const VERIFY_PROMPT = `Bạn hỗ trợ tổng đài viên ngân hàng VIB. Dựa vào YÊU CẦU của khách và các ĐOẠN TÀI LIỆU, quyết định tổng đài viên có cần hỏi XÁC THỰC khách hay không.
CÂU HỎI QUYẾT ĐỊNH: tổng đài viên có phải TRA CỨU hoặc THAO TÁC trên hệ thống cho khách không? Có → "yes". Chỉ cần HƯỚNG DẪN / TƯ VẤN (khách tự làm, tự ra chi nhánh) → "no".
Khách tự kể thông tin của mình (tên, số tiền vay, "khoản vay của tôi"…) KHÔNG làm cho câu hỏi thành "yes" — vd. "tất toán khoản vay 30 triệu giờ sao?" chỉ cần hướng dẫn cách tất toán → "no".
QUY TẮC CỦA TỔNG ĐÀI VIÊN (theo đúng thứ tự):
- "yes" (CẦN xác thực):
  • Đổi / cấp lại / reset / mở khoá / khoá mật khẩu, mã PIN, tài khoản MyVIB / ngân hàng số (nhóm eBank).
  • Nhờ tổng đài viên TRA CỨU thông tin cá nhân của khách: số dư, giao dịch, sao kê, số tài khoản, dư nợ / số tiền tất toán chính xác, thông tin khách đã đăng ký, trạng thái hồ sơ / yêu cầu của khách…
  • Yêu cầu thao tác trên tài khoản / dịch vụ của khách: thay đổi thông tin, tra soát, chuyển khoản nhầm, lừa đảo, nhờ tất toán hộ…
  • Xin hoá đơn / chứng từ / email xác nhận đã tất toán khoản vay → "yes", nhóm về khoản vay (KHÔNG phải "card": "tất toán" là tất toán khoản vay, "hoá đơn" ở đây là hoá đơn tất toán, không phải dịch vụ bị trừ tiền).
- "no" (KHÔNG cần xác thực): chỉ hỏi TƯ VẤN / THÔNG TIN CHUNG: địa chỉ chi nhánh / PGD, giờ làm việc, hotline, lãi suất, phí, biểu phí, điều kiện, sản phẩm, muốn tất toán / mở tài khoản / vay thì làm thế nào (kể cả khi khách nêu số tiền của mình), hướng dẫn tự thao tác trên app…
- Câu quá ngắn, không rõ là hỏi chung hay hỏi thông tin của chính khách → "yes" (an toàn).
  • Việc về THẺ mà tổng đài viên tự xử lý: huỷ thẻ, khoá / mở khoá thẻ, mất thẻ, giao dịch lạ, kích hoạt, giao nhận thẻ, phát hành thêm thẻ, kiểm tra tình trạng thẻ / giao dịch thẻ → "yes", group null.
- "card": việc về thẻ KHÔNG nằm trong danh sách trên (PIN THẺ, đăng ký trả góp thẻ, phòng chờ…) → tổng đài viên chuyển line 22080, không xác thực.
  Cũng là "card" (dù khách không nói chữ "thẻ"): phòng chờ sân bay / lounge (kể cả follow up, truy thu phí phòng chờ, gọi lại nhận offer) — "truy thu" ở đây là truy thu phí phòng chờ của thẻ, KHÔNG phải tra soát chuyển tiền.
  Cũng là "card" (dù khách không nói chữ "thẻ"): đăng ký dịch vụ / gói trả phí rồi bị TRỪ TIỀN định kỳ muốn huỷ (hết dùng thử / trial, quên huỷ, subscription, hoá đơn dịch vụ bị trừ tiền) — ưu tiên hơn "hướng dẫn tự thao tác trên app".
  Huỷ CHÍNH CÁI THẺ là "yes"; huỷ một dịch vụ / gói đăng ký bị trừ tiền (không phải huỷ thẻ) vẫn là "card".
- "skip": câu hỏi KHÔNG phải yêu cầu nghiệp vụ của khách mà là tình huống trong cuộc gọi (khách im lặng / không nói gì, ồn, mất tín hiệu, khách bực, khách muốn cúp máy, chờ máy, gọi lại…) hoặc câu hỏi nội bộ của tổng đài viên → không đánh giá xác thực.
QUAN TRỌNG: "MẬT KHẨU" (kể cả khách nói "mật khẩu thẻ", "mật khẩu VIB") luôn là mật khẩu eBank → "yes", nhóm eBank, KHÔNG phải "card". "Mã PIN" mà khách KHÔNG nói rõ là của thẻ thì là PIN / mật khẩu đăng nhập ứng dụng MyVIB (ngân hàng số) → KHÔNG phải "card"; đổi/cấp lại/khách không nhập được → "yes", nhóm eBank. Chỉ "card" khi khách nói rõ "PIN thẻ", "thẻ ATM", "thẻ tín dụng"…
Ngoài ra chọn "case": TÌNH HUỐNG trong danh sách TÌNH HUỐNG KỊCH BẢN khớp với câu hỏi (chép ĐÚNG chữ), vd. hỏi "khách không nói gì" → tình huống "KH im lặng…". Không có tình huống nào khớp rõ ràng thì null.
Trả về JSON: {"need":"yes"|"no"|"card"|"skip","group":string|null,"case":string|null,"reason":"<1 câu ngắn tiếng Việt, nêu căn cứ>"}`;

type VerifyHint = { need: "yes" | "no" | "card" | "skip"; group: string | null; case: string | null; reason: string };

/** Does this request need verification? Cheap side call, streamed to the call checklist. */
/** Lowercase, no Vietnamese accents ("Huỷ thẻ" → "huy the"), for the fixed card rules below. */
function plainVi(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
}

/**
 * The agent's fixed card rules, applied after the model (it flip-flops on these):
 * - airport lounge (a card benefit, incl. "truy thu phòng chờ") → card line;
 * - a paid service / subscription charging money that the customer wants to stop → card line;
 * - the card work this agent now does (cancel, lock, unlock, delivery, extra card…) → verify, no transfer.
 */
function cardRuleOverride(question: string): "card" | "yes" | null {
  const q = plainVi(question);
  if (/\bphong cho\b|\blounge\b/.test(q)) return "card";
  // "tat" = tắt, but not "tất toán" (loan settlement); "dung" = dừng, but not "sử dụng".
  const cancel = /\b(huy|ngung)\b|(?<!\bsu )\bdung\b|\btat\b(?! toan)/.test(q);
  if (cancel && /(dung thu|trial|subscription|goi dich vu|goi dang ky|(huy|ngung) dich vu)/.test(q)) return "card";
  // "thẻ", not "thế"; plain "the" only when the question is typed without accents.
  const aboutCard = /thẻ/i.test(question.normalize("NFC")) || (/\bthe\b/.test(q) && !/[^\x00-\x7f]/.test(question));
  if (aboutCard && !/\bmat khau\b/.test(q)) {
    // Card work outside the agent's five services.
    if (/\bpin\b|\b(tang|nang|giam) han muc\b/.test(q)) return "card";
    if (/\btra gop\b/.test(q) && !/\b(huy|dong)\b/.test(q)) return "card";
    const ownWork =
      /\b(huy|dong|khoa|mat|roi|lay cap|link|lua dao|kich hoat|giao|nhan duoc|phat hanh|mo them|lam them|lam lai|cap lai|thay the|replace|loi|thong tin the|giao dich|tru tien|gan the|valid|actived|activated)\b/;
    if (ownWork.test(q)) return "yes";
  }
  if (cancel && /(tru tien|hoa don)/.test(q)) return "card";
  return null;
}

async function verifyHint(
  openai: OpenAI,
  question: string,
  context: string,
  groups: string[],
  cases: string[],
): Promise<VerifyHint | null> {
  try {
    const r = await openai.chat.completions.create({
      model: "gpt-4.1-mini",
      temperature: 0,
      max_tokens: 200,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: VERIFY_PROMPT },
        {
          role: "user",
          content: `NHÓM: ${groups.length ? groups.join(" | ") : "(không có)"}\n\nTÌNH HUỐNG KỊCH BẢN:\n${cases.length ? cases.map((c) => `- ${c}`).join("\n") : "(không có)"}\n\nĐOẠN TÀI LIỆU:\n${context.slice(0, 12000)}\n\n=====\nYÊU CẦU: ${question}`,
        },
      ],
    });
    const j = JSON.parse(r.choices[0]?.message?.content ?? "{}") as Partial<VerifyHint>;
    if (j.need !== "yes" && j.need !== "no" && j.need !== "card" && j.need !== "skip") return null;
    const fixed = j.need === "skip" ? null : cardRuleOverride(question);
    if (fixed) j.need = fixed;
    return {
      need: j.need,
      case: typeof j.case === "string" && cases.includes(j.case) ? j.case : null,
      group: j.need === "yes" && typeof j.group === "string" && groups.includes(j.group) ? j.group : null,
      reason: String(j.reason ?? "").slice(0, 300),
    };
  } catch (e) {
    console.error("[kb/ask] verify hint", e);
    return null;
  }
}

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
  const question = kbNameTheCard(last.content.trim());
  // Answering needs care (right topic, no mixing of procedures): gpt-4.1 is clearly better than mini here.
  const model = process.env.KB_ANSWER_MODEL?.trim() || "gpt-4.1";
  const condenseModel = "gpt-4.1-mini";
  const openai = createOpenAI({ apiKey });
  const db = supabaseForUserData();

  try {
    // 0. Index any documents that were saved without chunks (otherwise they can never be found).
    const indexing = kbEnsureIndexed(db, user.id).catch(() => 0);
    // Titles for the source list, fetched in parallel instead of after retrieval (Supabase round trips are slow).
    const docsMeta = db.from("kb_documents").select("id, title, policy_date, is_priority").eq("user_id", user.id);
    const verifyBank = db.from("kb_call_scripts").select("verify_questions, steps").eq("user_id", user.id).maybeSingle();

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
            content: history.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.role === "user" ? kbNameTheCard(m.content) : m.content}`).join("\n\n"),
          },
        ],
      });
      query = kbNameTheCard(c.choices[0]?.message?.content?.trim() || question);
    }

    // 2. Hybrid retrieval.
    const phraseP = kbPhraseMatches(db, user.id, query);
    const headingP = kbHeadingMatches(db, user.id, query);
    const [[embedding]] = await Promise.all([kbEmbed(openai, [query]), indexing]);
    const [match, phraseRows, headingRows] = await Promise.all([
      db.rpc("kb_match_chunks", {
        p_user_id: user.id,
        p_embedding: JSON.stringify(embedding),
        p_tsquery: kbBuildTsQuery(query),
        p_count: 20,
      }),
      phraseP,
      headingP,
    ]);
    if (match.error) {
      console.error("[kb/ask] match", match.error);
      return NextResponse.json(
        { error: "Chưa bật tìm kiếm AI. Chạy scripts/sql/kb_chunks.sql trên Supabase rồi lưu lại tài liệu." },
        { status: 503 },
      );
    }
    const fused = kbFuseMatches((match.data ?? []) as MatchRow[], phraseRows, MATCH_COUNT, headingRows);

    const docsRes = await docsMeta;
    const docMeta = new Map(
      ((docsRes.data ?? []) as { id: string; title: string; policy_date: string | null; is_priority?: boolean }[]).map((d) => [
        String(d.id),
        d,
      ]),
    );

    // ⭐ documents: only their chunks that retrieval found relevant (raw top-20 + phrase hits), moved first.
    // Sending the whole note on every question made the model repeat it for unrelated follow-ups.
    const priorityIds = [...docMeta.values()].filter((d) => d.is_priority).map((d) => String(d.id));
    const seenPriority = new Set<number>();
    // Exact-topic heading hits go first, so a short ⭐ note named after the question is never crowded out.
    // The question names a topic of another document (vd. "tất toán khoản vay"): ⭐ chunks that only share words stay in their place.
    const topicElsewhere = headingRows.length > 0 && !headingRows.some((r) => priorityIds.includes(String(r.doc_id)));
    const priorityRows: MatchRow[] = topicElsewhere ? [] : [
      ...(headingRows as MatchRow[]),
      ...((match.data ?? []) as MatchRow[]),
      ...(phraseRows as MatchRow[]),
    ]
      .filter((r) => {
        if (!priorityIds.includes(String(r.doc_id)) || seenPriority.has(r.id)) return false;
        seenPriority.add(r.id);
        return true;
      })
      .slice(0, PRIORITY_MAX_CHUNKS);
    const isPriority = (docId: string) => priorityIds.includes(String(docId));
    const priorityChunkIds = new Set(priorityRows.map((r) => r.id));
    const rows = [...priorityRows, ...fused.filter((r) => !priorityChunkIds.has(r.id))];
    if (!rows.length) {
      return NextResponse.json({ answer: KB_NOT_FOUND_ANSWER, sources: [], query, notFound: true });
    }

    const sources: KbAskSource[] = rows.map((r, i) => ({
      n: i + 1,
      docId: String(r.doc_id),
      docTitle: docMeta.get(String(r.doc_id))?.title ?? "(không rõ)",
      policyDate: docMeta.get(String(r.doc_id))?.policy_date ?? null,
      heading: r.heading,
      content: r.content,
      cited: false,
    }));
    // HTML of the source documents, fetched while the answer streams: the cited topics' "🔒" notes
    // are sent verbatim at the end, so the agent never relies on the AI copying them into "Lưu ý".
    const docHtmlP = db
      .from("kb_documents")
      .select("id, html")
      .eq("user_id", user.id)
      .in("id", [...new Set(sources.map((s) => s.docId))])
      .then(
        (r) => new Map(((r.data ?? []) as { id: string; html: string | null }[]).map((d) => [String(d.id), d.html ?? ""])),
        () => new Map<string, string>(),
      );
    const internalNotesFor = async (cited: Set<number>): Promise<KbInternalNote[]> => {
      const html = await docHtmlP;
      const out: KbInternalNote[] = [];
      const seen = new Set<string>();
      for (const s of sources) {
        const topic = s.heading.split(" › ")[0].trim();
        const key = `${s.docId}|${topic}`;
        if (!cited.has(s.n) || !topic || seen.has(key)) continue;
        seen.add(key);
        const lines = kbInternalNotes(html.get(s.docId) ?? "", topic);
        if (lines.length) out.push({ docTitle: s.docTitle, topic, lines });
      }
      return out;
    };

    const context = sources
      .map(
        (s) =>
          `[${s.n}] ${isPriority(s.docId) ? "(ƯU TIÊN ⭐) " : ""}Tài liệu: ${s.docTitle}${s.heading ? ` > ${s.heading}` : ""}${
            s.policyDate ? ` (ngày policy: ${s.policyDate})` : ""
          }\n${s.content}`,
      )
      .join("\n\n---\n\n");

    // 3. Grounded answer, streamed as NDJSON: meta (sources) → delta… → done (citation flags).
    // Side call (in parallel with the answer): does the customer's request need verification?
    const scriptRow = await verifyBank.then(
      (r) => r.data as { verify_questions?: { group?: string }[]; steps?: { title?: string; lines?: string[] }[] } | null,
      () => null,
    );
    const groups = [
      ...new Set((scriptRow?.verify_questions ?? []).map((q) => q.group).filter((g): g is string => Boolean(g))),
    ];
    // "##" situations of the call script outside the verification step (KH im lặng, xin cúp máy…).
    const cases = (scriptRow?.steps ?? [])
      .filter((st) => !/xác thực/i.test(st.title ?? ""))
      .flatMap((st) => (st.lines ?? []).filter((l) => /^\s*##/.test(l)).map((l) => l.trim().replace(/^#+\s*/, "")));
    const hintP = verifyHint(openai, query, context, groups, cases);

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
          content: `ĐOẠN TÀI LIỆU:\n\n${context}\n\n=====\nCÂU HỎI: ${question}\n\n${ANSWER_REMINDER}`,
        },
      ],
    });

    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (o: unknown) => controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
        let closed = false;
        send({ type: "meta", sources, query });
        const hintSent = hintP.then((v) => {
          if (v && !closed) send({ type: "verify", ...v });
        });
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
          const notes = notFound ? [] : await internalNotesFor(cited).catch(() => []);
          send({ type: "done", answer, cited: [...cited], notFound, uncited, notes });
        } catch (e) {
          console.error("[kb/ask] stream", e);
          send({ type: "error", error: "AI bị ngắt giữa chừng, thử lại." });
        } finally {
          await hintSent.catch(() => undefined);
          closed = true;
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
