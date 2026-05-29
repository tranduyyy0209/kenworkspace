/** Static print/PDF controls — no &lt;select&gt;, &lt;input&gt;, or flex MCQ. */

export function PdfFillBlank({ value }: { value?: string }) {
  const text = value?.trim();
  return (
    <span className="ielts-pdf-fill-blank" aria-label="Answer blank">
      {text || "\u00a0"}
    </span>
  );
}

export function PdfLetterBlank({ value }: { value?: string }) {
  const text = value?.trim();
  return (
    <span className="ielts-pdf-letter-blank" aria-label="Answer">
      {text || "—"}
    </span>
  );
}

export function PdfMcqOptions({
  options,
  selected,
}: {
  options: { letter: string; text: string }[];
  selected?: string;
}) {
  return (
    <ul className="ielts-reading-option-list">
      {options.map(({ letter, text }) => (
        <li key={letter} className="ielts-pdf-mcq-option">
          <span
            className={`ielts-pdf-mcq-radio${selected === letter ? " is-selected" : ""}`}
            aria-hidden
          />
          <span className="ielts-pdf-mcq-option-text">
            <strong>{letter}.</strong> {text}
          </span>
        </li>
      ))}
    </ul>
  );
}
