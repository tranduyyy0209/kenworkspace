/** Cỡ chữ chuẩn cho nội dung đề Listening/Reading. */
export const ieltsExamBodyClass = "text-base leading-normal";
export const inputClass = (correct: boolean | null, width = "w-28") => `h-8 ${width} rounded-md border px-3 text-base text-zinc-900 outline-none transition-colors focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed dark:bg-zinc-950 dark:text-zinc-100 ${correct === true
    ? "border-emerald-500 bg-emerald-50/80 focus:ring-emerald-300 dark:border-emerald-600 dark:bg-emerald-950/40 dark:focus:ring-emerald-800"
    : correct === false
        ? "border-rose-400 bg-rose-50/80 focus:ring-rose-300 dark:border-rose-600 dark:bg-rose-950/40 dark:focus:ring-rose-900"
        : "border-zinc-300 focus:border-zinc-900 focus:ring-zinc-300 dark:border-zinc-600 dark:focus:border-zinc-400 dark:focus:ring-zinc-700"}`;
export const selectClass = (correct: boolean | null) => `h-10 min-w-[3.5rem] rounded-md border px-3 text-base text-zinc-900 outline-none transition-colors focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed dark:bg-zinc-950 dark:text-zinc-100 ${correct === true
    ? "border-emerald-500 bg-emerald-50/80 focus:ring-emerald-300 dark:border-emerald-600 dark:bg-emerald-950/40 dark:focus:ring-emerald-800"
    : correct === false
        ? "border-rose-400 bg-rose-50/80 focus:ring-rose-300 dark:border-rose-600 dark:bg-rose-950/40 dark:focus:ring-rose-900"
        : "border-zinc-300 focus:border-zinc-900 dark:border-zinc-600 dark:focus:border-zinc-400"}`;
/** Matching box — gọn hơn selectClass mặc định. */
export const matchingSelectClass = (correct: boolean | null) =>
    selectClass(correct)
        .replace("h-10", "h-8")
        .replace("min-w-[3.5rem]", "min-w-[2.75rem]")
        .replace("px-3 text-base", "px-2 text-base");
export const tickClass = (correct: boolean | null) => correct === true
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-rose-600 dark:text-rose-400";
export const ieltsCorrectAnswerArrowClass =
    "shrink-0 text-base font-medium text-zinc-500 dark:text-zinc-400";
export const ieltsCorrectAnswerHintClass =
    "text-base font-medium text-zinc-600 dark:text-zinc-400";
export const notesContentClass =
    "text-base leading-8 text-zinc-900 dark:text-zinc-50 [&_input]:h-8 [&_input]:min-w-[6.5rem] [&_input]:border-zinc-300 [&_input]:bg-white [&>span]:align-baseline dark:[&_input]:border-zinc-600 dark:[&_input]:bg-zinc-950 [&_.whitespace-pre-line]:leading-8 [&>*:first-child]:mt-0 [&>*:first-child]:pt-0 [&>*+*]:mt-2.5";
/** NotesStructuredRenderer — gọn hơn notesContentClass (bullet lists, Part 4). */
export const notesStructuredContentClass =
    "text-base leading-normal text-zinc-900 dark:text-zinc-50 space-y-1 [&_input]:h-7 [&_input]:min-w-[4.5rem] [&_input]:max-w-[6rem] [&_input]:px-2 [&_input]:text-base [&_input]:border-zinc-300 [&_input]:bg-white dark:[&_input]:border-zinc-600 dark:[&_input]:bg-zinc-950 [&>*:first-child]:mt-0";
export const notesSectionGapClass = "mt-4";
export const notesTitleCenteredClass =
    "mb-1 text-center text-base font-bold text-zinc-900 dark:text-zinc-100";
export const notesSubsectionTitleClass =
    "mb-1 text-left text-base font-semibold text-zinc-800 dark:text-zinc-200";
export const notesIntroLineClass =
    "mb-1 text-left text-base font-medium text-zinc-700 dark:text-zinc-300";
export const notesSubtitleClass = "text-center text-base italic text-zinc-700 dark:text-zinc-300 mt-0.5";
export const ieltsTitleClass = "font-semibold text-zinc-800 dark:text-zinc-200";
export const ieltsQuestionTextClass = "font-normal text-zinc-600 dark:text-zinc-300";
export const ieltsOptionClass = "font-normal text-zinc-600 dark:text-zinc-300";
export const ieltsRadioClass = "mt-1 h-4 w-4 shrink-0 rounded-full border-zinc-300 text-zinc-900 focus:ring-zinc-400 disabled:cursor-not-allowed dark:border-zinc-600 dark:bg-zinc-800";
export const ieltsSectionCardClass = "rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/80 dark:shadow-none";
/** Panel chứa danh sách A/B/C hoặc box matching. */
export const ieltsOptionsPanelClass =
    "rounded-lg border border-zinc-200/90 bg-zinc-50/60 px-3 py-2.5 dark:border-zinc-700/80 dark:bg-zinc-800/40";
/** Instruction header — không khung xám (Listening/Reading MCQ). */
export const ieltsPlainInstructionsClass = "ielts-reading-qblock-instructions-plain";
export const ieltsQuestionStemClass =
    "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 text-base leading-normal";
export const listeningTitleClass = ieltsTitleClass;
export const listeningQuestionTextClass = ieltsQuestionTextClass;
export const listeningOptionClass = ieltsOptionClass;
export const listeningRadioClass = ieltsRadioClass;
export const listeningSectionCardClass = ieltsSectionCardClass;

/** Question nav / board — answered vs unanswered (Reading + Listening). */
export const questionNavAnsweredClass =
    "border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200";
export const questionNavUnansweredClass =
    "border-zinc-200 bg-white text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";
export const questionBoardUnansweredClass =
    "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";
