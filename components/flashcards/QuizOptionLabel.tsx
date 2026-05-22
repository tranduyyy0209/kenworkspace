"use client";

export function QuizOptionLabel({
  label,
  highlight,
}: {
  label: string;
  highlight?: string;
}) {
  const h = highlight?.trim();
  if (!h) {
    return <>{label}</>;
  }
  const idx = label.toLowerCase().indexOf(h.toLowerCase());
  if (idx < 0) {
    return <>{label}</>;
  }
  return (
    <>
      {label.slice(0, idx)}
      <span className="rounded-md bg-red-100/90 px-1 py-0.5 font-semibold text-red-950 dark:bg-red-950/45 dark:text-red-100">
        {label.slice(idx, idx + h.length)}
      </span>
      {label.slice(idx + h.length)}
    </>
  );
}
