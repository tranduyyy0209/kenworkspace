/** Thanh Loan blog promo detection — keep in sync with scripts/thanh-loan-promo-patterns.mjs */

export const PROMO_HEADING_RE =
  /^(Mình Là Giáo Viên|Hãy Tham Khảo|Tự học IELTS tại nhà|Tham khảo ngay Khóa học|Xem nội dung còn thiếu|Do IELTS Thanh Loan biên soạn|Sách luyện đề IELTS)/i;

export const PROMO_INTRO_PARAGRAPH_RE =
  /^(IELTS Thanh Loan luôn mang đến|Hôm nay, chúng ta cùng đến với|Nếu bạn đang muốn nâng cao|Giải pháp tự học IELTS tại nhà|Mời bạn cùng tham gia cộng đồng)/i;

export const PROMO_MARKERS = [
  /BỘ SÁCH GIẢI IELTS READING/i,
  /keyword tables/i,
  /Giải pháp tự học IELTS tại nhà/i,
  /Khóa học dạng video bài giảng/i,
  /video bài giảng có lộ trình/i,
  /Tham khảo ngay Khóa học IELTS Online dạng video/i,
  /Tự học IELTS tại nhà chỉ từ/i,
  /chỉ từ 1[,.]2 triệu/i,
  /Học IELTS 0đ/i,
  /zalo\.me\/g\//i,
  /cộng đồng[\s\S]*Zalo[\s\S]*IELTS Thanh Loan/i,
  /không quảng cáo tràn lan/i,
  /trực tiếp đứng lớp/i,
  /Giáo trình tự biên soạn/i,
  /lớp IELTS Online tại IELTS Thanh Loan/i,
  /IELTS Thanh Loan luôn mang đến/i,
  /chấm chữa trực tiếp bởi cô Thanh Loan/i,
  /tài liệu học tập đi kèm/i,
];

export const PROMO_IMG =
  /IMG_4784\.jpg|Bo-Reading-Cam|Bo-Reading|banner-quang-cao|Untitled-design\.gif/i;

export const PROMO_LINK =
  /ielts-thanhloan\.com\/(hoc-ielts-online|sach-ielts|sach-reading)|ielts-thanhloan\.com\/"[^>]*>(?:\s*<strong>)?IELTS Thanh Loan|zalo\.me\/g\//i;

export function normText(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

export function textLooksPromo(text: string) {
  const n = normText(text);
  if (!n) return false;
  if (PROMO_HEADING_RE.test(n)) return true;
  if (PROMO_INTRO_PARAGRAPH_RE.test(n)) return true;
  return PROMO_MARKERS.some((re) => re.test(n));
}
