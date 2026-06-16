import type {
  BarChartSpec,
  LineChartSpec,
  MapChartSpec,
  PieChartSpec,
  ProcessChartSpec,
  TableChartSpec,
  Task1ChartSpec,
} from "@/lib/writing-task1-chart/types";

const W = 720;
const H = 420;
const PAD = { top: 48, right: 32, bottom: 56, left: 64 };
const COLORS = [
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#ca8a04",
  "#9333ea",
  "#0891b2",
];

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function svgOpen(title?: string): string {
  const titleEl = title
    ? `<text x="${W / 2}" y="28" text-anchor="middle" font-size="15" font-weight="600" fill="#18181b" font-family="system-ui,sans-serif">${esc(title)}</text>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#ffffff"/>${titleEl}`;
}

function svgClose(): string {
  return "</svg>";
}

function renderLine(spec: LineChartSpec): string {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const allVals = spec.series.flatMap((s) => s.values);
  const maxV = Math.max(...allVals, 1);
  const minV = Math.min(0, ...allVals);
  const range = maxV - minV || 1;
  const n = spec.categories.length;
  const xAt = (i: number) => PAD.left + (i / Math.max(n - 1, 1)) * plotW;
  const yAt = (v: number) => PAD.top + plotH - ((v - minV) / range) * plotH;

  let body = "";
  for (let i = 0; i <= 4; i++) {
    const y = PAD.top + (plotH * i) / 4;
    body += `<line x1="${PAD.left}" y1="${y}" x2="${W - PAD.right}" y2="${y}" stroke="#e4e4e7" stroke-width="1"/>`;
  }
  body += `<line x1="${PAD.left}" y1="${PAD.top}" x2="${PAD.left}" y2="${H - PAD.bottom}" stroke="#52525b" stroke-width="1.5"/>`;
  body += `<line x1="${PAD.left}" y1="${H - PAD.bottom}" x2="${W - PAD.right}" y2="${H - PAD.bottom}" stroke="#52525b" stroke-width="1.5"/>`;

  spec.categories.forEach((cat, i) => {
    body += `<text x="${xAt(i)}" y="${H - PAD.bottom + 22}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(cat)}</text>`;
  });

  body += `<text transform="rotate(-90 ${PAD.left - 42} ${PAD.top + plotH / 2})" x="${PAD.left - 42}" y="${PAD.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(spec.yLabel)}${spec.unit ? ` (${esc(spec.unit)})` : ""}</text>`;
  body += `<text x="${PAD.left + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(spec.xLabel)}</text>`;

  spec.series.forEach((s, si) => {
    const color = COLORS[si % COLORS.length]!;
    const pts = s.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(" ");
    body += `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${pts}"/>`;
    s.values.forEach((v, i) => {
      body += `<circle cx="${xAt(i)}" cy="${yAt(v)}" r="4" fill="${color}"/>`;
    });
    const lx = W - PAD.right - 8 - si * 110;
    body += `<rect x="${lx - 80}" y="${PAD.top + 4}" width="10" height="10" fill="${color}"/><text x="${lx - 64}" y="${PAD.top + 13}" font-size="10" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(s.name)}</text>`;
  });

  return svgOpen(spec.title) + body + svgClose();
}

function renderBar(spec: BarChartSpec): string {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const allVals = spec.series.flatMap((s) => s.values);
  const maxV = Math.max(...allVals, 1);
  const n = spec.categories.length;
  const groupW = plotW / n;
  const barW = Math.min(28, (groupW / spec.series.length) * 0.7);

  let body = "";
  body += `<line x1="${PAD.left}" y1="${PAD.top}" x2="${PAD.left}" y2="${H - PAD.bottom}" stroke="#52525b" stroke-width="1.5"/>`;
  body += `<line x1="${PAD.left}" y1="${H - PAD.bottom}" x2="${W - PAD.right}" y2="${H - PAD.bottom}" stroke="#52525b" stroke-width="1.5"/>`;

  spec.categories.forEach((cat, i) => {
    const gx = PAD.left + i * groupW + groupW / 2;
    body += `<text x="${gx}" y="${H - PAD.bottom + 22}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(cat)}</text>`;
    spec.series.forEach((s, si) => {
      const v = s.values[i] ?? 0;
      const bh = (v / maxV) * plotH;
      const x = gx - (spec.series.length * barW) / 2 + si * barW;
      const y = H - PAD.bottom - bh;
      body += `<rect x="${x}" y="${y}" width="${barW - 4}" height="${bh}" fill="${COLORS[si % COLORS.length]}" rx="2"/>`;
    });
  });

  body += `<text transform="rotate(-90 ${PAD.left - 42} ${PAD.top + plotH / 2})" x="${PAD.left - 42}" y="${PAD.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(spec.yLabel)}</text>`;
  body += `<text x="${PAD.left + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(spec.xLabel)}</text>`;

  spec.series.forEach((s, si) => {
    const lx = PAD.left + 8 + si * 100;
    body += `<rect x="${lx}" y="${PAD.top + 4}" width="10" height="10" fill="${COLORS[si % COLORS.length]}"/><text x="${lx + 14}" y="${PAD.top + 13}" font-size="10" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(s.name)}</text>`;
  });

  return svgOpen(spec.title) + body + svgClose();
}

function renderPie(spec: PieChartSpec): string {
  const cx = W * 0.38;
  const cy = H * 0.52;
  const r = 120;
  const total = spec.segments.reduce((a, s) => a + s.value, 0);
  let angle = -Math.PI / 2;
  let body = "";

  spec.segments.forEach((seg, i) => {
    const slice = (seg.value / total) * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    angle += slice;
    const x2 = cx + r * Math.cos(angle);
    const y2 = cy + r * Math.sin(angle);
    const large = slice > Math.PI ? 1 : 0;
    const color = COLORS[i % COLORS.length]!;
    body += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${color}" stroke="#fff" stroke-width="2"/>`;
    const pct = Math.round((seg.value / total) * 100);
    const lx = W * 0.62;
    const ly = PAD.top + 24 + i * 22;
    body += `<rect x="${lx}" y="${ly - 10}" width="12" height="12" fill="${color}"/><text x="${lx + 18}" y="${ly}" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(seg.label)} (${pct}%)</text>`;
  });

  return svgOpen(spec.title) + body + svgClose();
}

function renderTable(spec: TableChartSpec): string {
  const cols = spec.headers.length;
  const cellW = (W - 80) / cols;
  const cellH = 32;
  let body = "";
  let y = PAD.top + 8;

  spec.headers.forEach((h, i) => {
    const x = 40 + i * cellW;
    body += `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" fill="#f4f4f5" stroke="#d4d4d8"/><text x="${x + cellW / 2}" y="${y + 21}" text-anchor="middle" font-size="11" font-weight="600" fill="#18181b" font-family="system-ui,sans-serif">${esc(h)}</text>`;
  });
  y += cellH;

  spec.rows.forEach((row) => {
    row.forEach((cell, i) => {
      const x = 40 + i * cellW;
      body += `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" fill="#fff" stroke="#d4d4d8"/><text x="${x + cellW / 2}" y="${y + 21}" text-anchor="middle" font-size="11" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(cell)}</text>`;
    });
    y += cellH;
  });

  return svgOpen(spec.title) + body + svgClose();
}

function renderMap(spec: MapChartSpec): string {
  const panelW = (W - 100) / 2;
  const panelH = H - PAD.top - PAD.bottom - 20;
  let body = "";

  const drawPanel = (x0: number, year: string, key: "before" | "after") => {
    body += `<text x="${x0 + panelW / 2}" y="${PAD.top + 8}" text-anchor="middle" font-size="13" font-weight="600" fill="#18181b" font-family="system-ui,sans-serif">${esc(year)}</text>`;
    body += `<rect x="${x0}" y="${PAD.top + 16}" width="${panelW}" height="${panelH}" fill="#fafafa" stroke="#a1a1aa" stroke-width="1.5" rx="4"/>`;
    spec.areas.forEach((area, i) => {
      const ay = PAD.top + 36 + i * 36;
      const color = spec.legend[i % spec.legend.length]?.color ?? "#94a3b8";
      body += `<rect x="${x0 + 12}" y="${ay}" width="${panelW - 24}" height="24" fill="${color}" opacity="0.35" rx="3"/>`;
      body += `<text x="${x0 + 18}" y="${ay + 16}" font-size="10" fill="#27272a" font-family="system-ui,sans-serif">${esc(area.name)}: ${esc(area[key])}</text>`;
    });
  };

  drawPanel(40, spec.yearBefore, "before");
  drawPanel(60 + panelW, spec.yearAfter, "after");

  spec.legend.forEach((item, i) => {
    const lx = 40 + i * 110;
    const ly = H - 28;
    body += `<rect x="${lx}" y="${ly}" width="12" height="12" fill="${item.color}"/><text x="${lx + 16}" y="${ly + 10}" font-size="10" fill="#3f3f46" font-family="system-ui,sans-serif">${esc(item.label)}</text>`;
  });

  return svgOpen(spec.title) + body + svgClose();
}

function renderProcess(spec: ProcessChartSpec): string {
  const n = spec.steps.length;
  const boxW = Math.min(140, (W - 80) / n - 16);
  const gap = (W - 80 - boxW * n) / Math.max(n - 1, 1);
  let body = "";
  const y = H / 2 - 30;

  spec.steps.forEach((step, i) => {
    const x = 40 + i * (boxW + gap);
    body += `<rect x="${x}" y="${y}" width="${boxW}" height="60" fill="#f8fafc" stroke="#64748b" stroke-width="1.5" rx="6"/>`;
    body += `<text x="${x + boxW / 2}" y="${y + 26}" text-anchor="middle" font-size="11" font-weight="600" fill="#18181b" font-family="system-ui,sans-serif">${esc(step.label)}</text>`;
    if (step.detail) {
      body += `<text x="${x + boxW / 2}" y="${y + 44}" text-anchor="middle" font-size="9" fill="#52525b" font-family="system-ui,sans-serif">${esc(step.detail)}</text>`;
    }
    if (i < n - 1) {
      const ax = x + boxW + 4;
      body += `<line x1="${ax}" y1="${y + 30}" x2="${ax + gap - 8}" y2="${y + 30}" stroke="#64748b" stroke-width="2" marker-end="url(#arrow)"/>`;
    }
  });

  body =
    `<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#64748b"/></marker></defs>` +
    body;

  return svgOpen(spec.title) + body + svgClose();
}

export function renderTask1ChartSvg(spec: Task1ChartSpec): string {
  switch (spec.type) {
    case "line":
      return renderLine(spec);
    case "bar":
      return renderBar(spec);
    case "pie":
      return renderPie(spec);
    case "table":
      return renderTable(spec);
    case "map":
      return renderMap(spec);
    case "process":
      return renderProcess(spec);
    default:
      return svgOpen() + svgClose();
  }
}
