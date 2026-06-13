/** Scope PDF-only rules so they never override the live exam UI. */
const READING_PDF_SCOPE = ".ielts-exam-pdf-source";

function scopeReadingPdfCss(css: string, scope = READING_PDF_SCOPE): string {
    let result = "";
    let i = 0;

    while (i < css.length) {
        const open = css.indexOf("{", i);
        if (open === -1) {
            result += css.slice(i);
            break;
        }

        let selStart = css.lastIndexOf("}", open);
        selStart = selStart === -1 ? 0 : selStart + 1;
        const selector = css.slice(selStart, open).trim();
        const close = css.indexOf("}", open + 1);
        if (close === -1) {
            result += css.slice(i);
            break;
        }

        const body = css.slice(open, close + 1);
        if (selector && !selector.startsWith("@")) {
            const scoped = selector
                .split(",")
                .map((part) => {
                    const s = part.trim().replace(/\s+/g, " ");
                    if (!s) return s;
                    if (s === "*") return `${scope} *`;
                    return `${scope} ${s}`;
                })
                .join(", ");
            result += css.slice(i, selStart) + scoped + body;
        } else {
            result += css.slice(i, close + 1);
        }
        i = close + 1;
    }

    return result;
}

const READING_PDF_CSS_RAW = `
  * { box-sizing: border-box; }

  .ielts-reading-print-sheet {
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 12pt;
    line-height: 1.5;
    color: #18181b;
    background: #fff;
    width: 100%;
  }

  .ielts-reading-print-cover {
    margin-bottom: 1rem;
    padding-bottom: 0.75rem;
    border-bottom: 1px solid #d4d4d8;
  }

  .ielts-reading-print-cover-kicker {
    margin: 0;
    font-size: 11pt;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
  }

  .ielts-reading-print-cover-title {
    margin: 0.25rem 0 0;
    font-size: 18pt;
    font-weight: 700;
    color: #18181b;
  }

  .ielts-reading-print-cover-sub {
    margin: 0.2rem 0 0;
    font-size: 11pt;
    color: #52525b;
  }

  .ielts-reading-print-part {
    margin-top: 1.25rem;
    padding-top: 1rem;
    border-top: 1px solid #e4e4e7;
  }

  .ielts-reading-print-part:first-child {
    margin-top: 0;
    padding-top: 0;
    border-top: none;
  }

  .ielts-reading-print-part-head {
    margin-bottom: 0.75rem;
  }

  .ielts-reading-print-part-head h2 {
    margin: 0;
    font-size: 11pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .ielts-reading-print-part-head p {
    margin: 0.15rem 0 0;
    font-size: 11pt;
    font-weight: 600;
    color: #3f3f46;
  }

  .ielts-reading-print-passage-title {
    margin: 0.35rem 0 0;
    font-size: 11pt;
    font-weight: 600;
    color: #27272a;
  }

  .ielts-reading-print-columns {
    display: block;
  }

  .ielts-reading-print-passage {
    margin-bottom: 1rem;
  }

  .ielts-reading-print-passage h3,
  .ielts-reading-print-questions h3 {
    margin: 0 0 0.4rem;
    font-size: 10.5pt;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #71717a;
  }

  .ielts-reading-print-passage-body p {
    margin: 0 0 0.55rem;
    font-size: 12pt;
    line-height: 1.55;
    text-align: justify;
    color: #27272a;
  }

  .ielts-reading-print-passage-body p:last-child {
    margin-bottom: 0;
  }

  .ielts-reading-print-questions-segment {
    margin-bottom: 0.5rem;
    padding-bottom: 0.15rem;
  }

  .ielts-reading-print-questions-segment:last-child {
    margin-bottom: 0;
    padding-bottom: 0.25rem;
  }

  .ielts-reading-print-qblock {
    margin-bottom: 0;
    padding: 0.55rem 0.65rem 0.7rem;
    border: 1px solid #e4e4e7;
    border-radius: 4px;
    background: #fafafa;
  }

  .ielts-reading-print-qblock:last-child {
    margin-bottom: 0;
  }

  /* Question block intro — match live exam (zinc gray panel) */
  .ielts-qblock-intro {
    margin-bottom: 0.55rem;
  }

  .ielts-qblock-instructions {
    background: #f4f4f5;
    border: 1px solid #e4e4e7;
    padding: 0.45rem 0.55rem;
    color: #27272a;
    font-size: 10.5pt;
    line-height: 1.45;
    border-radius: 4px;
  }

  .ielts-qblock-range {
    margin: 0;
    font-weight: 700;
    font-size: 10.5pt;
  }

  .ielts-qblock-line {
    margin: 0.1rem 0 0;
    font-size: 10.5pt;
  }

  .ielts-qblock-line-emphasis {
    font-weight: 600;
  }

  .ielts-qblock-highlight {
    font-weight: 700;
  }

  .ielts-qblock-title {
    margin: 0.4rem 0 0;
    text-align: center;
    font-weight: 700;
    font-size: 10.5pt;
  }

  /* TFNG / matching rows */
  .ielts-reading-tfng-block,
  .ielts-reading-mc-block,
  .ielts-reading-table-block,
  .ielts-reading-notes-block {
    width: 100%;
  }

  .ielts-reading-tfng-block > * + *,
  .ielts-reading-mc-block > * + *,
  .ielts-reading-table-block > * + *,
  .ielts-reading-notes-block > * + * {
    margin-top: 0.45rem;
  }

  .ielts-reading-tfng-questions {
    margin: 0;
    padding: 0 0 0.15rem;
    list-style: none;
  }

  .ielts-reading-tfng-row,
  .ielts-reading-question-row {
    display: grid;
    grid-template-columns: auto 4.5rem minmax(0, 1fr);
    column-gap: 0.45rem;
    align-items: start;
    width: 100%;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .ielts-reading-question-row--narrow-select {
    grid-template-columns: auto 2.75rem minmax(0, 1fr);
  }

  .ielts-reading-tfng-row + .ielts-reading-tfng-row,
  .ielts-reading-question-row + .ielts-reading-question-row,
  .ielts-reading-tfng-row + .ielts-reading-question-row,
  .ielts-reading-question-row + .ielts-reading-tfng-row {
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid #e4e4e7;
  }

  .ielts-reading-tfng-questions > li:last-child,
  .ielts-reading-tfng-questions > .ielts-reading-question-row:last-child {
    padding-bottom: 0.1rem;
  }

  .ielts-reading-tfng-statement-wrap,
  .ielts-reading-question-text {
    grid-column: 3;
    min-width: 0;
    font-size: 12pt;
    line-height: 1.5;
    color: #27272a;
  }

  .ielts-pdf-letter-blank,
  .ielts-pdf-tfng-blank {
    display: inline-block;
    min-width: 4.25rem;
    padding: 0.1rem 0.35rem;
    border: 1px solid #a1a1aa;
    border-radius: 2px;
    background: #fff;
    font-size: 11pt;
    font-weight: 600;
    text-align: center;
    line-height: 1.3;
    color: #18181b;
  }

  .ielts-pdf-letter-blank {
    min-width: 2rem;
  }

  /* MCQ */
  .ielts-reading-mc-block {
    width: 100%;
  }

  .ielts-reading-mc-item + .ielts-reading-mc-item {
    margin-top: 0.65rem;
    padding-top: 0.65rem;
    border-top: 1px solid #e4e4e7;
  }

  .ielts-reading-mc-stem {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 0.45rem;
    align-items: start;
  }

  .ielts-reading-option-list {
    margin: 0.35rem 0 0 1.75rem;
    padding: 0;
    list-style: none;
  }

  .ielts-pdf-mcq-option {
    display: block !important;
    clear: both;
    margin: 0.28rem 0 0;
    padding: 0;
    line-height: 1.5;
    font-size: 12pt;
    white-space: normal;
  }

  .ielts-reading-print-sheet select,
  .ielts-reading-print-sheet input,
  .ielts-reading-print-sheet textarea {
    display: none !important;
  }

  .ielts-pdf-mcq-radio {
    display: inline-block;
    width: 0.65rem;
    height: 0.65rem;
    margin: 0.15rem 0.35rem 0 0;
    border: 1.5px solid #52525b;
    border-radius: 50%;
    vertical-align: top;
    background: #fff;
  }

  .ielts-pdf-mcq-radio.is-selected {
    background: #18181b;
    box-shadow: inset 0 0 0 1.5px #fff;
  }

  .ielts-pdf-mcq-option-text {
    display: inline;
    font-size: 12pt;
    vertical-align: top;
  }

  /* Blanks */
  .ielts-pdf-fill-blank {
    display: inline-block;
    min-width: 5rem;
    margin: 0 0.15rem;
    padding: 0 0.2rem 0.1rem;
    border-bottom: 1.5px solid #52525b;
    vertical-align: baseline;
    font-size: 12pt;
    line-height: 1.2;
    color: #18181b;
  }

  /* List box */
  .ielts-reading-list-box {
    margin: 0.5rem 0;
    padding: 0.55rem 0.65rem;
    list-style: none;
    border: 1px solid #e4e4e7;
    border-radius: 4px;
    background: #fafafa;
    font-size: 10.5pt;
  }

  .ielts-reading-list-box li {
    margin: 0.15rem 0 0;
    line-height: 1.4;
    color: #3f3f46;
  }

  .ielts-reading-list-box li:first-child {
    margin-top: 0;
  }

  .ielts-reading-example {
    margin: 0 0 0.5rem;
    font-size: 10.5pt;
    line-height: 1.45;
    color: #3f3f46;
    white-space: pre-line;
  }

  /* Notes / summary */
  .ielts-reading-notes-line {
    margin: 0.35rem 0;
    font-size: 12pt;
    line-height: 1.55;
  }

  .reading-notes-structured .ielts-notes-section {
    margin-top: 0.65rem;
  }

  .reading-notes-structured .ielts-notes-section:first-child {
    margin-top: 0.25rem;
  }

  ul.list-disc {
    margin: 0.35rem 0;
    padding-left: 1.25rem;
  }

  ul.list-disc li {
    margin: 0.25rem 0;
    font-size: 12pt;
    line-height: 1.5;
  }

  /* Q badge */
  .ielts-q-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.5rem;
    height: 1.5rem;
    padding: 0 0.3rem;
    border-radius: 3px;
    background: #3f3f46;
    color: #fff;
    font-size: 9.5pt;
    font-weight: 700;
    line-height: 1;
  }

  /* Tables */
  .ielts-reading-table-wrap {
    overflow: visible;
    border: 1px solid #d4d4d8;
    border-radius: 4px;
  }

  .ielts-reading-table-wrap table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5pt;
  }

  .ielts-reading-table-wrap th {
    padding: 0.35rem 0.45rem;
    border: 1px solid #d4d4d8;
    background: #f4f4f5;
    font-weight: 600;
    text-align: left;
  }

  .ielts-reading-table-wrap td {
    padding: 0.35rem 0.45rem;
    border: 1px solid #e4e4e7;
    vertical-align: top;
  }

  .summary-options-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.25rem 0.75rem;
    margin-bottom: 0.5rem;
    font-size: 10.5pt;
  }

  .summary-body p {
    margin: 0 0 0.65rem;
    text-align: justify;
    font-size: 12pt;
    line-height: 1.55;
  }
`;

/** Self-contained PDF styles (hex/rgb only — safe for html-to-image). */
export const IELTS_READING_PDF_CSS = scopeReadingPdfCss(READING_PDF_CSS_RAW);

export { scopeReadingPdfCss };
