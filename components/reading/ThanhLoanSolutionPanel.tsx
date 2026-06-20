"use client";

import { ExternalLink } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "@/components/i18n-provider";

type Props = {
  html: string;
  sourceUrl?: string;
  title?: string;
  part: 1 | 2 | 3;
  view: "translate" | "analysis";
  onJumpToQuestionNumber?: (n: number) => void;
};

export function splitThanhLoanHtml(html: string): {
  translateHtml: string;
  analysisHtml: string;
} {
  const doc = new DOMParser().parseFromString(
    `<div id="tl-split-root">${html}</div>`,
    "text/html",
  );
  const root = doc.getElementById("tl-split-root");
  if (!root) return { translateHtml: html, analysisHtml: html };

  const children = Array.from(root.childNodes);
  const isAnalysisMarker = (n: ChildNode) => {
    if (!(n instanceof Element)) return false;
    const txt = (n.textContent ?? "").replace(/\s+/g, " ").trim();
    return /PHẦN\s*2\s*:\s*PHÂN\s*TÍCH\s*ĐÁP\s*ÁN/i.test(txt);
  };

  const markerIdx = children.findIndex(isAnalysisMarker);
  if (markerIdx < 0) return { translateHtml: html, analysisHtml: html };

  const mkDiv = (nodes: ChildNode[]) => {
    const wrap = doc.createElement("div");
    for (const n of nodes) wrap.appendChild(n.cloneNode(true));
    return wrap.innerHTML.trim();
  };

  return {
    translateHtml: mkDiv(children.slice(0, markerIdx)),
    analysisHtml: mkDiv(children.slice(markerIdx)),
  };
}

export function ThanhLoanSolutionPanel({
  html,
  sourceUrl,
  title,
  part,
  view,
  onJumpToQuestionNumber,
}: Props) {
  const { t } = useI18n();
  const { translateHtml, analysisHtml } = useMemo(() => splitThanhLoanHtml(html), [html]);
  const renderHtml = view === "analysis" ? analysisHtml : translateHtml;

  const renderHtmlWithLinks = useMemo(() => {
    const doc = new DOMParser().parseFromString(
      `<div id="tl-link-root">${renderHtml}</div>`,
      "text/html",
    );
    const root = doc.getElementById("tl-link-root");
    if (!root) return renderHtml;

    const patterns: Array<{ re: RegExp; make: (n: string) => string }> = [
      {
        re: /\bCâu\s*(\d{1,2})\b/g,
        make: (n) => `Câu ${n}`,
      },
      {
        re: /\(Q(\d{1,2})\)/g,
        make: (n) => `(Q${n})`,
      },
    ];

    const walk = (node: Node) => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const text = node.textContent ?? "";
      if (!text) return;
      if (!/(Câu\s*\d{1,2}|\(Q\d{1,2}\))/.test(text)) return;

      const span = doc.createElement("span");
      const tryReplace = (src: string) => {
        let out = src;
        for (const p of patterns) {
          out = out.replace(p.re, (m, n) => {
            const num = Number(n);
            if (!Number.isFinite(num) || num <= 0) return m;
            const label = p.make(String(num));
            return `<button type="button" data-tl-q="${num}" class="tl-qref">${label}</button>`;
          });
        }
        return out;
      };

      span.innerHTML = tryReplace(text);
      node.parentNode?.replaceChild(span, node);
    };

    const tree = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    while (tree.nextNode()) nodes.push(tree.currentNode);
    for (const n of nodes) walk(n);

    return root.innerHTML.trim();
  }, [renderHtml]);

  return (
    <div className="thanh-loan-reading-solution -mx-1 min-w-0">
      {sourceUrl ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 dark:border-sky-900/50 dark:bg-sky-950/40">
          <p className="text-xs font-medium text-sky-900 dark:text-sky-100">
            Part {part}
          </p>
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-800 hover:underline dark:text-sky-300"
          >
            {t("thanhLoanSolutionOpenSource")}
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>
      ) : null}
      <div
        className="prose prose-sm max-w-none prose-zinc dark:prose-invert prose-headings:text-zinc-900 dark:prose-headings:text-zinc-100 prose-table:text-sm prose-th:bg-zinc-100 prose-th:px-2 prose-th:py-1 prose-td:px-2 prose-td:py-1 dark:prose-th:bg-zinc-800 [&_.tl-youtube-embed]:not-prose [&_.tl-qref]:not-prose [&_.tl-qref]:cursor-pointer [&_.tl-qref]:rounded [&_.tl-qref]:px-1 [&_.tl-qref]:text-sky-700 [&_.tl-qref]:underline [&_.tl-qref]:decoration-dotted [&_.tl-qref]:underline-offset-2 dark:[&_.tl-qref]:text-sky-300"
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          const btn = target?.closest?.("button[data-tl-q]") as HTMLElement | null;
          const raw = btn?.getAttribute?.("data-tl-q");
          const n = raw ? Number(raw) : NaN;
          if (!onJumpToQuestionNumber || !Number.isFinite(n)) return;
          onJumpToQuestionNumber(n);
        }}
        dangerouslySetInnerHTML={{ __html: renderHtmlWithLinks }}
        aria-label={title ?? t("thanhLoanSolutionPanelAria")}
      />
    </div>
  );
}
