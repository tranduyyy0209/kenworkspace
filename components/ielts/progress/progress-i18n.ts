"use client";

import { useCallback, useMemo } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { ChecklistSkill } from "@/lib/ielts-checklist/model";

/** Copy for the IELTS progress checklist; `{name}` placeholders are filled by `t(key, vars)`. */
const en = {
  title: "Progress",
  signedOut: "Log in to track your progress.",
  logIn: "Log in",
  loading: "Loading your progress…",
  missingTableTitle: "The database table needs to be created first.",
  missingTableBody: "Open Supabase → SQL Editor, paste the contents of {file} and press Run. Then reload this page.",
  loadFailed: "Couldn't load your progress.",
  retry: "Try again",

  reading: "Reading",
  listening: "Listening",
  speaking: "Speaking",
  writing: "Writing",
  partsDone: "{done}/{total} parts",
  testsDone: "{n} full tests",
  test: "Test {n}",
  total: "Total",

  // Tooltip
  notDone: "Not done yet",
  doneNoScore: "Done · no score",
  scoreLine: "{correct}/{total} correct",
  bandLine: "Band {band}",
  totalHint: "Click to add a note or open the test",
  partsLeft: "{n} parts left",
  needScores: "Add a score to every part to see the total",

  // Editor
  done: "Done",
  correct: "Correct answers",
  outOf: "out of {n}",
  band: "Band",
  noBand: "–",
  note: "Note",
  notePlaceholder: "e.g. ran out of time, guessed Q12",
  testNote: "Note for this test",
  testNotePlaceholder: "e.g. difficult, skip, redo later",
  openTest: "Open the test",
  openPart: "Do {part}",
  save: "Save",
  cancel: "Cancel",
  clear: "Untick",
  saved: "Saved.",

  // Speaking feedback
  answerUnscored: "Answered, not scored yet",
  answerMissing: "No answer",
  answerUnclear: "Couldn't hear this one, say it again",
  yourAnswer: "You said:",
  betterAnswer: "Better:",
  scoreAnswers: "Score {n} saved answers",
  scoringNow: "Scoring {done}/{total}…",
  scoreFailed: "Some answers couldn't be scored. Try again.",
  feedbackFailed: "Couldn't load the feedback.",

  saveFailed: "Couldn't save.",

  err_unauthorized: "Please log in.",
  err_invalid: "Invalid data.",
  err_server_error: "Server error, please try again.",
} as const;

type ProgressKey = keyof typeof en;

const vi: Record<ProgressKey, string> = {
  title: "Tiến độ",
  signedOut: "Đăng nhập để theo dõi tiến độ.",
  logIn: "Đăng nhập",
  loading: "Đang tải tiến độ…",
  missingTableTitle: "Cần tạo bảng dữ liệu trước.",
  missingTableBody: "Mở Supabase → SQL Editor, dán nội dung file {file} rồi bấm Run. Sau đó tải lại trang này.",
  loadFailed: "Không tải được tiến độ.",
  retry: "Thử lại",

  reading: "Reading",
  listening: "Listening",
  speaking: "Speaking",
  writing: "Writing",
  partsDone: "{done}/{total} part",
  testsDone: "{n} đề trọn vẹn",
  test: "Test {n}",
  total: "Tổng",

  notDone: "Chưa làm",
  doneNoScore: "Đã làm · chưa ghi điểm",
  scoreLine: "Đúng {correct}/{total}",
  bandLine: "Band {band}",
  totalHint: "Bấm để ghi chú hoặc mở đề",
  partsLeft: "Còn {n} part",
  needScores: "Ghi điểm đủ các part để thấy tổng",

  done: "Đã làm",
  correct: "Số câu đúng",
  outOf: "trên {n}",
  band: "Band",
  noBand: "–",
  note: "Ghi chú",
  notePlaceholder: "VD: hết giờ, câu 12 đoán mò",
  testNote: "Ghi chú cho đề này",
  testNotePlaceholder: "VD: khó, bỏ qua, làm lại sau",
  openTest: "Mở đề",
  openPart: "Làm {part}",
  save: "Lưu",
  cancel: "Huỷ",
  clear: "Bỏ tick",
  saved: "Đã lưu.",

  answerUnscored: "Đã trả lời, chưa chấm",
  answerMissing: "Chưa trả lời",
  answerUnclear: "Không nghe rõ, nói lại câu này nhé",
  yourAnswer: "Bạn nói:",
  betterAnswer: "Nói hay hơn:",
  scoreAnswers: "Chấm {n} câu đã lưu",
  scoringNow: "Đang chấm {done}/{total}…",
  scoreFailed: "Có câu chưa chấm được. Thử lại nhé.",
  feedbackFailed: "Không tải được nhận xét.",

  saveFailed: "Không lưu được.",

  err_unauthorized: "Bạn cần đăng nhập.",
  err_invalid: "Dữ liệu không hợp lệ.",
  err_server_error: "Lỗi máy chủ, thử lại sau.",
};

export function useProgressT() {
  const { locale: appLocale } = useI18n();
  const locale = appLocale === "vi" ? "vi" : "en";
  const t = useCallback(
    (key: ProgressKey, vars?: Record<string, string | number>) => {
      const text = (locale === "vi" ? vi : en)[key] ?? en[key];
      if (!vars) return text;
      return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
    },
    [locale],
  );
  return useMemo(
    () => ({
      locale,
      t,
      skill: (s: ChecklistSkill) => t(s),
      /** Message for an API error code, else `fallback`. */
      errorText: (code: string | undefined, fallback: ProgressKey) => {
        const key = `err_${code ?? ""}` as ProgressKey;
        return code && key in en ? t(key) : t(fallback);
      },
    }),
    [locale, t],
  );
}
