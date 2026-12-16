"use client";

import { useCallback, useMemo } from "react";
import { useI18n } from "@/components/i18n-provider";
import {
  IELTS_MISTAKE_RULE_GROUP_LABELS,
  categoryLabel,
  type IeltsMistakeCategory,
  type IeltsMistakeLocale,
  type IeltsMistakeRule,
} from "@/lib/ielts-mistakes/rules";
import { dueInDays } from "@/lib/ielts-mistakes/schedule";

/**
 * Copy for the IELTS mistake log. Kept next to the feature (it is only loaded
 * on the pages that use it); the locale comes from the app's I18nProvider.
 * `{name}` placeholders are filled by `t(key, { name })`.
 */
const en = {
  // Page
  pageTitle: "Mistake log",
  pageIntro: "Log your mistakes and the app keeps bringing them back until you stop making them.",
  pageStats: "{mistakes} mistakes · {redoable} questions to redo · {done} mastered",
  signedOut: "Log in to use the mistake log.",
  logIn: "Log in",
  loading: "Loading your mistake log…",
  missingTableTitle: "The database tables need to be created first.",
  missingTableBody: "Open Supabase → SQL Editor, paste the contents of {file} and press Run. Then reload this page.",
  retry: "Try again",
  logMistake: "Log mistake",
  emptyTitle: "Your mistake log is empty.",
  emptyBody:
    "Import your old “Bảng lỗi IELTS.xlsx”: each mistake is sorted into one of the 8 rules, paraphrase pairs become review cards, and every wrong question the app has the test for is scheduled for a redo (about 10 a day).",
  reviewHint:
    "When you review a Reading / Listening test, press “Log mistake” next to a wrong answer: the AI fills in the mistake type and the fix, you just check it and save.",
  deleted: "Deleted.",
  ownCardContext: "Added by you",

  // Today tiles
  tileRedoTitle: "Redo wrong questions",
  tileRedoUnit: "today",
  tileRedoHint: "Answer the exact questions you got wrong; the app marks them.",
  tileCardsTitle: "Review paraphrases",
  tileCardsUnit: "cards today",
  tileCardsHint: "About 3–5 minutes.",
  tileSpellingTitle: "Spelling practice",
  tileSpellingUnit: "words",
  tileSpellingHint: "Words you misheard or misspelled (dogs, bones…). Listen, then type.",
  tileMoreTomorrow: "{n} more left for tomorrow.",
  tileAllDone: "All done. {next}",
  tileNext: "Next: {when}.",
  start: "Start",
  reviewNow: "Review",
  practise: "Practise",

  // Due
  dueToday: "today",
  dueTomorrow: "tomorrow",
  dueDays: "in {n} days",

  // Rules
  rulesTitle: "8 test rules",
  rulesIntro: "Read them for a minute before every test.",
  rulesPickHint: "Show the mistakes for this rule",
  rulesTimes: "mistakes",
  rulesRecent: "+{n} / 30 days",

  // List
  listTitle: "All mistakes",
  allSkills: "All skills",
  allCategories: "All mistake types",
  skillLabel: "Skill",
  categoryLabel: "Mistake type",
  searchPlaceholder: "Search: Cam 13, visitors, NOT GIVEN…",
  noMatches: "No mistakes match these filters.",
  nextTime: "Next time: ",
  redoNow: "Redo now",
  edit: "Edit",
  delete: "Delete",
  confirmDelete: "Delete it",
  cancelDelete: "Keep",
  showMore: "Show {n} more",
  mastered: "Mastered ✓",
  notRedoable: "Can't be redone in the app",
  redoDue: "Redo: {when}",
  deleteFailed: "Couldn't delete.",

  // Cards
  cardsTitle: "Paraphrase cards",
  cardsLearned: "{n} cards learned (remembered 4 times or more).",
  cardsSearch: "Search cards…",
  addCard: "Add card",
  cardFront: "Front",
  cardBack: "Back",
  save: "Save",
  cancel: "Cancel",
  cardDue: "review {when}",
  editCard: "Edit card",
  deleteCard: "Delete card",
  showMoreCards: "Show more",

  // Card session
  cardSessionTitle: "Review paraphrases",
  cardPrompt: "Another way to say…",
  cardThinkFirst: "Think of the other phrase first, then tap to flip.",
  cardPromptMeaning: "What does it mean?",
  cardThinkMeaning: "Say the meaning to yourself first, then tap to flip.",
  cardPromptEnglish: "How did the test say it?",
  cardThinkEnglish: "Recall the English wording first, then tap to flip.",
  cardInTest: "In the test",
  cardPromptPassage: "How did the passage say it?",
  cardPromptRecording: "How did the recording say it?",
  cardThinkPassage: "The test asked this. Recall the words the passage used, then flip.",
  cardThinkRecording: "The test asked this. Recall the words the speaker used, then flip.",
  cardMeaning: "Meaning",
  tidyingCards: "Tidying cards…",
  cardQuestion: "Question",
  cardEvidence: "Evidence",
  cardAnswer: "Answer",
  showBack: "Show back",
  forgot: "Forgot",
  remembered: "Remembered",
  listen: "Listen",
  doneToday: "Done for today!",
  cardTally: "Remembered {remember} · Forgot {forget}",
  cardDoneHint: "Cards you remember come back later each time: 1 → 3 → 7 → 16 → 35 days. Cards you forget come back tomorrow.",
  close: "Close",

  // Spelling
  spellingTitle: "Spelling practice",
  spellingScore: "{right}/{total} correct",
  spellingNeedsWork: "Practise these again: ",
  spellingPerfect: "No mistakes.",
  spellingPrompt: "Listen, then type the word with the right spelling.",
  listenAgain: "Listen again",
  spellingPlaceholder: "Type the word you hear",
  check: "Check",
  nextWord: "Next word",
  seeResult: "See result",
  correct: "Correct",
  correctIs: "Correct: {word}",

  // Redo session
  redoTitle: "Redo wrong questions",
  redoTally: "Right {right} · Wrong {wrong}",
  redoDoneHint:
    "Questions you get right come back after 7 and then 30 days; right 3 times in a row means mastered. Wrong ones come back tomorrow.",
  skip: "Skip this one",
  nextQuestion: "Next question",
  finish: "Finish",
  loadingQuestion: "Loading the question…",
  lastTimeWrongBecause: "Last time you got it wrong because",
  howToFix: "Fix: ",
  countsAsRight: "Counts as right",
  countsAsWrong: "Counts as wrong",
  seeAgain: " → see it again {when}.",
  nowMastered: " → mastered, it won't be asked again.",
  iGuessed: "I guessed, count it as wrong",
  myAnswerIsRight: "My answer is right too (the app marked it wrong)",
  saveResultFailed: "Couldn't save the result.",

  // Question card
  question: "Question {n}",
  openTest: "Open the test",
  openTestToSee: "Open the test to see question {n}.",
  pickTwo: "Choose TWO answers.",
  typeAnswer: "Type your answer…",
  rightAnswer: "Correct!",
  wrongAnswer: "Not quite. Answer: {answer}",
  yourAnswer: "Your answer: {answer}",
  passageLabel: "Passage: {title}",
  transcript: "Transcript",
  transcriptAfter: " (easier after you answer)",
  mapHint: "The options are on a map or list in the test: open the test to see them.",

  // Audio
  pause: "Pause",
  playOn: "Keep playing",
  playClip: "Play this part",
  replayClip: "Replay from the start",
  playFullPart: "Play the whole part",
  audioFailed: "Couldn't load the audio. Open the test to listen.",
  audioNoTiming: "No timing for this question: play the whole part.",
  audioApprox:
    "This clip is estimated around the answer (it starts about 30 seconds early). If you don't hear it, press “Play the whole part”.",
  audioExact: "The clip starts about 30 seconds before the answer and stops right after it.",

  // Import
  importButton: "Import old Excel file",
  importing: "Importing…",
  importFailed: "Couldn't import the file.",
  importNothingNew: "This file was already imported ({n} mistakes). Nothing new added.",
  importDone: "Imported {mistakes} mistakes and {cards} paraphrase cards. {redoable} questions can be redone in the app.",

  // Form
  formEditTitle: "Edit mistake",
  formNewTitle: "Log a new mistake",
  unknown: "Unknown",
  questionNo: "Question",
  questionPlaceholder: "e.g. 9 or 19-20",
  myAnswer: "My answer (optional)",
  myAnswerPlaceholder: "e.g. NOT GIVEN, ducks…",
  aiSuggest: "AI suggestion",
  aiThinking: "AI is looking at this question…",
  aiHint: "The AI reads the question and answer and fills in the form below. Edit it so it says what you mean.",
  aiFailed: "The AI couldn't make a suggestion.",
  whatType: "What type of mistake was it?",
  choose: "Choose…",
  groupRules: "8 rules",
  groupWords: "Missing words",
  paraphraseOption: "{label}: didn't see two ways of saying the same thing",
  vocabOption: "{label}: didn't know the word",
  whatHappened: "What happened?",
  whatHappenedPlaceholder: "e.g. The passage only says “visitors”, the statement says “most visitors” → NOT GIVEN",
  whatNext: "What will I do differently next time?",
  optional: "(optional)",
  whatNextPlaceholder: "One concrete action, e.g. Underline most / only / all in the statement before reading",
  targetWord: "Word to practise spelling (optional)",
  targetWordPlaceholder: "e.g. bones",
  cardBoxTitle: "Review card (you'll be reminded on a schedule)",
  cardFrontVocabPlaceholder: "e.g. monopoly",
  cardFrontParaPlaceholder: "The wording in the question, e.g. no longer visible",
  cardBackVocabPlaceholder: "e.g. exclusive control of a market",
  cardBackParaPlaceholder: "The wording in the passage, e.g. disappeared",
  needCategory: "Choose the mistake type.",
  needCard: "Fill in the pair to remember (or a note).",
  needFix: "Write “What will I do differently next time?”",
  saved: "Saved.",
  savedToLog: "Added to your mistake log.",
  saveFailed: "Couldn't save.",

  // Log button
  logButton: "Log mistake",
  logButtonDone: "Logged",
  logButtonTitle: "Add this question to your mistake log",

  // API error codes
  err_unauthorized: "Please log in.",
  err_missing_table: "The mistake log tables don't exist yet.",
  err_server_error: "Server error, please try again.",
  err_invalid: "Invalid data.",
  err_not_found: "Not found.",
  err_nothing_to_save: "Nothing to save.",
  err_card_front_required: "The card needs a front side.",
  err_question_missing_info: "Missing question details.",
  err_no_answer_key: "The app has no answer key for this question.",
  err_question_load_failed: "Couldn't load the question.",
  err_file_required: "Choose an Excel file to import.",
  err_file_too_large: "File too large (max 5 MB).",
  err_file_unreadable: "Couldn't read the file. Choose an .xlsx file.",
  err_no_rows:
    "No mistake rows found. The sheet needs the columns “Kỹ năng”, “Đề”, “Câu”, “Loại lỗi”, “Ghi chú”.",
  err_openai_not_configured: "OpenAI is not configured.",
  err_suggest_needs_context: "Pick the test and question, or write a short note, so the AI can help.",
  err_suggest_failed: "The AI couldn't make a suggestion. Try again.",
  err_load_failed: "Couldn't load your mistake log.",
} as const;

export type MistakesKey = keyof typeof en;

const vi: Record<MistakesKey, string> = {
  pageTitle: "Sổ lỗi",
  pageIntro: "Ghi lại lỗi sai, rồi app nhắc bạn sửa cho tới khi không còn sai nữa.",
  pageStats: "{mistakes} lỗi · {redoable} câu làm lại được · {done} câu đã thuộc",
  signedOut: "Đăng nhập để dùng Sổ lỗi.",
  logIn: "Đăng nhập",
  loading: "Đang tải Sổ lỗi…",
  missingTableTitle: "Cần tạo bảng dữ liệu trước.",
  missingTableBody: "Mở Supabase → SQL Editor, dán nội dung file {file} rồi bấm Run. Sau đó tải lại trang này.",
  retry: "Thử lại",
  logMistake: "Ghi lỗi",
  emptyTitle: "Sổ lỗi đang trống.",
  emptyBody:
    "Nhập file “Bảng lỗi IELTS.xlsx” cũ: mỗi lỗi được xếp vào 1 trong 8 quy tắc, cặp paraphrase thành thẻ ôn, và câu sai nào app có đề thì sẽ được làm lại theo lịch (khoảng 10 câu mỗi ngày).",
  reviewHint:
    "Khi chữa đề Reading / Listening, bấm “Ghi lỗi” cạnh câu sai: AI điền sẵn loại lỗi và cách sửa, bạn chỉ cần kiểm tra rồi lưu.",
  deleted: "Đã xoá.",
  ownCardContext: "Tự thêm",

  tileRedoTitle: "Làm lại câu sai",
  tileRedoUnit: "câu hôm nay",
  tileRedoHint: "Làm lại đúng câu đã sai, app tự chấm.",
  tileCardsTitle: "Ôn paraphrase",
  tileCardsUnit: "thẻ hôm nay",
  tileCardsHint: "Khoảng 3–5 phút.",
  tileSpellingTitle: "Luyện chính tả",
  tileSpellingUnit: "từ",
  tileSpellingHint: "Từ bạn từng nghe / viết nhầm (dogs, bones…). Nghe rồi gõ lại.",
  tileMoreTomorrow: "Còn {n} nữa, để mai.",
  tileAllDone: "Xong rồi. {next}",
  tileNext: "Lần tới: {when}.",
  start: "Bắt đầu",
  reviewNow: "Ôn ngay",
  practise: "Luyện",

  dueToday: "hôm nay",
  dueTomorrow: "ngày mai",
  dueDays: "{n} ngày nữa",

  rulesTitle: "8 quy tắc làm bài",
  rulesIntro: "Đọc 1 phút trước mỗi lần làm đề.",
  rulesPickHint: "Xem các lỗi thuộc quy tắc này",
  rulesTimes: "lần sai",
  rulesRecent: "+{n} / 30 ngày",

  listTitle: "Tất cả lỗi",
  allSkills: "Mọi kỹ năng",
  allCategories: "Mọi loại lỗi",
  skillLabel: "Kỹ năng",
  categoryLabel: "Loại lỗi",
  searchPlaceholder: "Tìm: Cam 13, visitors, NOT GIVEN…",
  noMatches: "Không có lỗi nào khớp bộ lọc.",
  nextTime: "Lần sau: ",
  redoNow: "Làm lại ngay",
  edit: "Sửa",
  delete: "Xoá",
  confirmDelete: "Xoá thật",
  cancelDelete: "Thôi",
  showMore: "Xem thêm {n} lỗi",
  mastered: "Đã thuộc ✓",
  notRedoable: "Không làm lại được",
  redoDue: "Làm lại: {when}",
  deleteFailed: "Không xoá được.",

  cardsTitle: "Thẻ paraphrase",
  cardsLearned: "{n} thẻ đã nhớ lâu (ôn đúng 4 lần trở lên).",
  cardsSearch: "Tìm thẻ…",
  addCard: "Thêm thẻ",
  cardFront: "Mặt trước",
  cardBack: "Mặt sau",
  save: "Lưu",
  cancel: "Huỷ",
  cardDue: "ôn {when}",
  editCard: "Sửa thẻ",
  deleteCard: "Xoá thẻ",
  showMoreCards: "Xem thêm",

  cardSessionTitle: "Ôn paraphrase",
  cardPrompt: "Cách nói khác của…",
  cardThinkFirst: "Tự nghĩ ra cách nói kia trước, rồi bấm để lật.",
  cardPromptMeaning: "Nghĩa là gì?",
  cardThinkMeaning: "Tự nói nghĩa trước, rồi bấm để lật.",
  cardPromptEnglish: "Trong đề nói bằng tiếng Anh thế nào?",
  cardThinkEnglish: "Tự nhớ cách nói tiếng Anh trước, rồi bấm để lật.",
  cardInTest: "Trong đề",
  cardPromptPassage: "Trong bài đọc nói thế nào?",
  cardPromptRecording: "Trong bài nghe nói thế nào?",
  cardThinkPassage: "Đề hỏi như trên. Nhớ lại bài đọc dùng từ gì, rồi lật thẻ.",
  cardThinkRecording: "Đề hỏi như trên. Nhớ lại người nói dùng từ gì, rồi lật thẻ.",
  cardMeaning: "Nghĩa",
  tidyingCards: "Đang dọn thẻ…",
  cardQuestion: "Câu hỏi",
  cardEvidence: "Dẫn chứng",
  cardAnswer: "Đáp án",
  showBack: "Hiện mặt sau",
  forgot: "Quên",
  remembered: "Nhớ",
  listen: "Nghe",
  doneToday: "Xong phần hôm nay!",
  cardTally: "Nhớ {remember} · Quên {forget}",
  cardDoneHint: "Thẻ nhớ được sẽ giãn dần: 1 → 3 → 7 → 16 → 35 ngày. Thẻ quên sẽ gặp lại ngày mai.",
  close: "Đóng",

  spellingTitle: "Luyện chính tả",
  spellingScore: "Đúng {right}/{total}",
  spellingNeedsWork: "Cần luyện thêm: ",
  spellingPerfect: "Không sai từ nào.",
  spellingPrompt: "Nghe rồi gõ lại từ cho đúng chính tả.",
  listenAgain: "Nghe lại",
  spellingPlaceholder: "Gõ từ bạn nghe được",
  check: "Kiểm tra",
  nextWord: "Từ tiếp",
  seeResult: "Xem kết quả",
  correct: "Đúng",
  correctIs: "Đúng là: {word}",

  redoTitle: "Làm lại câu sai",
  redoTally: "Đúng {right} · Sai {wrong}",
  redoDoneHint:
    "Câu đúng sẽ quay lại sau 7 rồi 30 ngày; đúng cả 3 lần là coi như đã thuộc. Câu sai sẽ gặp lại vào ngày mai.",
  skip: "Bỏ qua câu này",
  nextQuestion: "Câu tiếp",
  finish: "Xong",
  loadingQuestion: "Đang tải câu hỏi…",
  lastTimeWrongBecause: "Lần trước bạn sai vì",
  howToFix: "Cách sửa: ",
  countsAsRight: "Tính là đúng",
  countsAsWrong: "Tính là sai",
  seeAgain: " → gặp lại {when}.",
  nowMastered: " → đã thuộc, không hỏi lại nữa.",
  iGuessed: "Mình đoán mò, tính là sai",
  myAnswerIsRight: "Đáp án mình cũng đúng (app chấm nhầm)",
  saveResultFailed: "Không lưu được kết quả.",

  question: "Câu {n}",
  openTest: "Mở đề gốc",
  openTestToSee: "Mở đề gốc để xem câu {n}.",
  pickTwo: "Chọn HAI đáp án.",
  typeAnswer: "Gõ đáp án…",
  rightAnswer: "Đúng rồi!",
  wrongAnswer: "Chưa đúng. Đáp án: {answer}",
  yourAnswer: "Bạn trả lời: {answer}",
  passageLabel: "Bài đọc: {title}",
  transcript: "Transcript",
  transcriptAfter: " (xem sau khi trả lời sẽ dễ hơn)",
  mapHint: "Các lựa chọn nằm trên bản đồ / danh sách trong đề: mở đề gốc để xem.",

  pause: "Dừng",
  playOn: "Nghe tiếp",
  playClip: "Nghe đoạn này",
  replayClip: "Nghe lại từ đầu đoạn",
  playFullPart: "Nghe cả part",
  audioFailed: "Không tải được audio. Mở đề gốc để nghe.",
  audioNoTiming: "Không có mốc thời gian cho câu này: nghe cả part.",
  audioApprox:
    "Đoạn audio được ước lượng quanh đáp án (bắt đầu sớm hơn ~30 giây). Nếu chưa nghe thấy, bấm “Nghe cả part”.",
  audioExact: "Đoạn audio bắt đầu khoảng 30 giây trước đáp án và dừng ngay sau đó.",

  importButton: "Nhập file Excel cũ",
  importing: "Đang nhập…",
  importFailed: "Không nhập được file.",
  importNothingNew: "File này đã được nhập rồi ({n} lỗi). Không thêm gì mới.",
  importDone: "Đã nhập {mistakes} lỗi, {cards} thẻ paraphrase. {redoable} câu làm lại được trong app.",

  formEditTitle: "Sửa lỗi",
  formNewTitle: "Ghi lỗi mới",
  unknown: "Không rõ",
  questionNo: "Câu số",
  questionPlaceholder: "VD: 9 hoặc 19-20",
  myAnswer: "Mình đã trả lời (không bắt buộc)",
  myAnswerPlaceholder: "VD: NOT GIVEN, ducks…",
  aiSuggest: "AI gợi ý",
  aiThinking: "AI đang xem câu này…",
  aiHint: "AI đọc câu hỏi + đáp án rồi điền sẵn bên dưới. Bạn sửa lại cho đúng ý mình.",
  aiFailed: "AI chưa gợi ý được.",
  whatType: "Lỗi thuộc loại nào?",
  choose: "Chọn…",
  groupRules: "8 quy tắc",
  groupWords: "Thiếu từ",
  paraphraseOption: "{label}: không nhận ra 2 cách nói cùng ý",
  vocabOption: "{label}: không biết từ",
  whatHappened: "Chuyện gì xảy ra?",
  whatHappenedPlaceholder: "VD: Bài chỉ nói “visitors”, câu hỏi nói “most visitors” → phải là NOT GIVEN",
  whatNext: "Lần sau mình sẽ làm gì khác?",
  optional: "(không bắt buộc)",
  whatNextPlaceholder: "Một việc cụ thể, VD: Gạch chân most / only / all trong câu hỏi trước khi đọc bài",
  targetWord: "Từ cần luyện viết đúng (không bắt buộc)",
  targetWordPlaceholder: "VD: bones",
  cardBoxTitle: "Thẻ ôn (sẽ được nhắc ôn lại theo lịch)",
  cardFrontVocabPlaceholder: "VD: monopoly",
  cardFrontParaPlaceholder: "Cách nói trong câu hỏi, VD: no longer visible",
  cardBackVocabPlaceholder: "VD: độc quyền",
  cardBackParaPlaceholder: "Cách nói trong bài, VD: disappeared",
  needCategory: "Chọn lỗi thuộc loại nào.",
  needCard: "Điền cặp từ cần nhớ (hoặc ghi chú).",
  needFix: "Viết “Lần sau mình sẽ làm gì khác?”",
  saved: "Đã lưu.",
  savedToLog: "Đã ghi vào Sổ lỗi.",
  saveFailed: "Không lưu được.",

  logButton: "Ghi lỗi",
  logButtonDone: "Đã ghi",
  logButtonTitle: "Ghi câu này vào Sổ lỗi",

  err_unauthorized: "Bạn cần đăng nhập.",
  err_missing_table: "Chưa tạo bảng Sổ lỗi.",
  err_server_error: "Lỗi máy chủ, thử lại sau.",
  err_invalid: "Dữ liệu không hợp lệ.",
  err_not_found: "Không tìm thấy.",
  err_nothing_to_save: "Không có gì để lưu.",
  err_card_front_required: "Cần điền mặt trước của thẻ.",
  err_question_missing_info: "Thiếu thông tin câu hỏi.",
  err_no_answer_key: "App chưa có đáp án cho câu này.",
  err_question_load_failed: "Không tải được câu hỏi.",
  err_file_required: "Chọn file Excel để nhập.",
  err_file_too_large: "File quá lớn (tối đa 5 MB).",
  err_file_unreadable: "Không đọc được file. Hãy chọn file .xlsx.",
  err_no_rows: "Không thấy dòng lỗi nào. File cần có cột “Kỹ năng”, “Đề”, “Câu”, “Loại lỗi”, “Ghi chú”.",
  err_openai_not_configured: "Chưa cấu hình OpenAI.",
  err_suggest_needs_context: "Cần chọn đúng đề + câu, hoặc viết vài chữ ghi chú để AI gợi ý.",
  err_suggest_failed: "AI chưa gợi ý được, thử lại nhé.",
  err_load_failed: "Không tải được Sổ lỗi.",
};

const DICTS: Record<IeltsMistakeLocale, Record<MistakesKey, string>> = { en, vi };

export type MistakesT = (key: MistakesKey, vars?: Record<string, string | number>) => string;

export function translateMistakes(
  locale: IeltsMistakeLocale,
  key: MistakesKey,
  vars?: Record<string, string | number>,
): string {
  const text = DICTS[locale][key] ?? en[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/**
 * An error thrown by the mistake API. `code` is one of the server's error codes;
 * the UI turns it into a message in the current language.
 */
export class MistakeApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "MistakeApiError";
  }
}

export function useMistakesT() {
  const { locale: appLocale } = useI18n();
  const locale: IeltsMistakeLocale = appLocale === "vi" ? "vi" : "en";

  const t = useCallback<MistakesT>((key, vars) => translateMistakes(locale, key, vars), [locale]);

  return useMemo(() => {
    const due = (dueAt: string | null, now?: number) => {
      const d = dueInDays(dueAt, now);
      return d.kind === "today" ? t("dueToday") : d.kind === "tomorrow" ? t("dueTomorrow") : t("dueDays", { n: d.days });
    };
    /** A message for an API error (by code), else `fallback`. */
    const errorText = (e: unknown, fallback: MistakesKey) => {
      const code = e instanceof MistakeApiError ? e.code : typeof e === "string" ? e : "";
      const key = `err_${code}` as MistakesKey;
      return code && key in en ? t(key) : t(fallback);
    };
    return {
      locale,
      t,
      due,
      errorText,
      category: (c: IeltsMistakeCategory) => categoryLabel(c, locale),
      rule: (r: IeltsMistakeRule) => r.text[locale],
      ruleGroup: (r: IeltsMistakeRule) => IELTS_MISTAKE_RULE_GROUP_LABELS[r.group][locale],
    };
  }, [locale, t]);
}
