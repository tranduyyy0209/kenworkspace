type SlateNode = {
  type?: string;
  text?: string;
  bold?: boolean;
  children?: SlateNode[];
};

export function parseSlateExplanationJson(raw: string | undefined): SlateNode[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SlateNode[]) : [];
  } catch {
    return [];
  }
}

function walkText(nodes: SlateNode[], out: string[]): void {
  for (const node of nodes) {
    if (typeof node.text === "string" && node.text.trim()) {
      out.push(node.text);
    }
    if (node.children?.length) walkText(node.children, out);
  }
}

export function slateToPlainText(raw: string | undefined): string {
  const nodes = parseSlateExplanationJson(raw);
  const parts: string[] = [];
  walkText(nodes, parts);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Extract paraphrase pairs and trap words from Dol Slate explanation. */
export function extractKeywordsAndTraps(raw: string | undefined): {
  keyword: string[];
  trap: string[];
} {
  const plain = slateToPlainText(raw);
  const keyword: string[] = [];
  const trap: string[] = [];

  const paraphrasePatterns = [
    /[“"]([^”"]+)[”"]\s*(?:trong đề bài|trong đề)\s*=\s*[“"]([^”"]+)[”"]/gi,
    /[“"]([^”"]+)[”"]\s*=\s*[“"]([^”"]+)[”"]\s*trong bài nghe/gi,
    /từ\s+[“"]([^”"]+)[”"]\s*=\s*[“"]([^”"]+)[”"]/gi,
    /[“"]([^”"]+)[”"]\s*↔\s*[“"]([^”"]+)[”"]/gi,
  ];
  for (const re of paraphrasePatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(plain)) !== null) {
      keyword.push(`${m[1]!.trim()} = ${m[2]!.trim()}`);
    }
  }

  const trapPatterns = [
    /DOLBIE lưu ý[^:]*:\s*([^.]+)/gi,
    /❌\s*\**([A-D])[^*]*\**\s*[^(]*\(([^)]+)\)/gi,
    /[“"]([^”"]+)[”"]\s*:\s*([^.]+\.)/gi,
  ];
  for (const re of trapPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(plain)) !== null) {
      const snippet = m[2]?.trim() ?? m[1]?.trim();
      if (snippet && snippet.length < 120) trap.push(snippet);
    }
  }

  return {
    keyword: Array.from(new Set(keyword)).slice(0, 6),
    trap: Array.from(new Set(trap)).slice(0, 4),
  };
}
