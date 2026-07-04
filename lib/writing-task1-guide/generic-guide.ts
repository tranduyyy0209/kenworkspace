import {
  classifyTask1RenderableChartType,
  classifyWritingTask1Type,
} from "@/lib/writing-hub-metadata";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";
import type { WritingTask1Guide } from "./types";

/** Two maps / plans — now vs future or two years (e.g. Islip now vs planned). */
export function isMapComparisonTask(prompt: string): boolean {
  const p = prompt.toLowerCase();
  const isMapOrPlan =
    /\bmaps?\b/.test(p) || (/\bplans?\b/.test(p) && /\bshow(s)?\b/.test(p));
  if (!isMapOrPlan) return false;
  return (
    /\bmaps\b/.test(p) ||
    /\d{4}\s+and\s+(?:in\s+)?\d{4}/.test(p) ||
    /\bin \d{4} and in \d{4}/.test(p) ||
    /\bas it is now\b/.test(p) ||
    /\bplans?\s+for\b/.test(p) ||
    /\bplanned\s+(?:development|changes?)\b/.test(p) ||
    (/\bbefore\b/.test(p) && /\bafter\b/.test(p)) ||
    /\btwo maps\b/.test(p) ||
    /\bshow(s)?\s+.+\s+and\s+/.test(p)
  );
}

function uniqueYearsInPrompt(prompt: string): string[] {
  const years = prompt.match(/\b(19|20)\d{2}\b/g) ?? [];
  const out: string[] = [];
  for (const y of years) {
    if (!out.includes(y)) out.push(y);
    if (out.length >= 2) break;
  }
  return out;
}

function extractMapSubject(prompt: string): string | null {
  const m =
    prompt.match(
      /\bmaps?\b[\s\S]{0,80}?\b(?:show|illustrate|compare|give information about)\b\s+([\s\S]{8,160}?)(?:[.,;:]|\band\b|\bwhich\b|\bwith\b)/i,
    ) ?? [];
  const hit = typeof m[1] === "string" ? m[1].trim() : "";
  if (!hit) return null;
  return hit.replace(/\s+/g, " ");
}

function buildMapIntroHint(prompt: string, comparison: boolean) {
  const years = uniqueYearsInPrompt(prompt);
  const subject = extractMapSubject(prompt);
  const p = prompt.toLowerCase();
  const planned =
    /\bplanned\b/.test(p) ||
    /\bfuture\b/.test(p) ||
    /\bwill be\b/.test(p) ||
    /\bproposal\b/.test(p) ||
    /\bproposed\b/.test(p);

  const timeFrame =
    years.length >= 2
      ? `${years[0]} and ${years[1]}`
      : planned || /\bnow\b/.test(p)
        ? "now and the planned future"
        : "two time points";

  const subjText = subject ?? "[place]";

  return comparison
    ? {
        en: `The maps illustrate how ${subjText} has changed / will change between ${timeFrame}.`,
        vi: `Hai bản đồ cho thấy ${subjText} đã thay đổi / sẽ thay đổi giữa ${timeFrame}.`,
      }
    : {
        en: `The map shows the layout of ${subjText}, including the main features in the diagram.`,
        vi: `Bản đồ cho thấy bố cục của ${subjText}, gồm các đặc điểm chính trong hình.`,
      };
}

function isDynamicChartTask(
  prompt: string,
  type: Task1RenderableChartType,
): boolean {
  if (type === "map") return isMapComparisonTask(prompt);
  const p = prompt.toLowerCase();
  return (
    /\b(from|between)\s+\d{4}/.test(p) ||
    /\d{4}\s+and\s+\d{4}/.test(p) ||
    /over (?:a |the )?\d+/.test(p) ||
    /in \d{4} and in \d{4}/.test(p)
  );
}

function mapIntroNote(comparison: boolean): WritingTask1Guide["introNote"] {
  return comparison
    ? {
        en: "Map comparison — describe what changed (roads, buildings, access). Group body by area or type of change. No numbers unless the map shows them.",
        vi: "So sánh bản đồ — mô tả thay đổi (đường, tòa nhà, lối vào). Body chia theo khu vực hoặc loại thay đổi. Không ghi số trừ khi bản đồ có.",
      }
    : {
        en: "Single map — describe location, main routes, and key facilities. Overview = the most important areas / access points.",
        vi: "Một bản đồ — mô tả vị trí, đường chính và cơ sở quan trọng. Overview = khu vực / lối vào nổi bật nhất.",
      };
}

function mapPreWriteSteps(comparison: boolean): WritingTask1Guide["preWriteSteps"] {
  const step1Body = comparison
    ? {
        en: "You have two maps (e.g. now vs planned / 2007 vs 2010). List what was added, removed, or moved — not every label in one sentence.",
        vi: "Có hai bản đồ (vd. hiện tại vs kế hoạch / 2007 vs 2010). Liệt kê phần được thêm, bỏ, hoặc di dời — không mô tả từng nhãn một câu.",
      }
    : {
        en: "One map — identify zones (north/south/centre), main roads, and facilities shown.",
        vi: "Một bản đồ — xác định các khu (bắc/nam/trung tâm), đường chính và cơ sở trên hình.",
      };

  const groupingBullets = comparison
    ? [
        {
          en: "Body 1 (3 sentences): Major changes — new roads, roundabout, housing, relocated hospital/park.",
          vi: "Body 1 (3 câu): Thay đổi lớn — đường mới, vòng xoay, nhà ở, bệnh viện/công viên di dời.",
        },
        {
          en: "Body 2 (3 sentences): Other details — parking, pedestrian paths, smaller additions or removals.",
          vi: "Body 2 (3 câu): Chi tiết khác — bãi xe, lối đi bộ, thay đổi nhỏ hoặc bị bỏ.",
        },
      ]
    : [
        {
          en: "Body 1 (3 sentences): One area or route cluster (e.g. north / main road east of river).",
          vi: "Body 1 (3 câu): Một khu hoặc cụm đường (vd. phía bắc / đường chính phía đông).",
        },
        {
          en: "Body 2 (3 sentences): Another area — contrast location or access.",
          vi: "Body 2 (3 câu): Khu khác — tương phản vị trí hoặc lối vào.",
        },
      ];

  return [
    {
      title: { en: "Step 1: Read the maps", vi: "Bước 1: Đọc bản đồ" },
      body: step1Body,
    },
    {
      title: { en: "Step 2: Body grouping", vi: "Bước 2: Chia body" },
      body: {
        en: "Group by place or type of change — not by chart-style “highest figures”:",
        vi: "Chia theo địa điểm hoặc loại thay đổi — không theo kiểu “số cao nhất” của biểu đồ:",
      },
      bullets: groupingBullets,
    },
    {
      title: { en: "Step 3: Sentence plan", vi: "Bước 3: Kế hoạch câu" },
      body: {
        en: "9 sentences: 1 intro + 2 overview + 3 body 1 + 3 body 2. Use was built / was replaced by / to the north of / located east of.",
        vi: "9 câu: 1 intro + 2 overview + 3 body 1 + 3 body 2. Dùng was built / was replaced by / to the north of / located east of.",
      },
    },
  ];
}

function mapSentences(prompt: string, comparison: boolean): WritingTask1Guide["sentences"] {
  const introHint = buildMapIntroHint(prompt, comparison);

  return [
    {
      id: 1,
      section: "introduction",
      sectionLabel: "INTRODUCTION",
      goal: {
        en: "Opening: paraphrase what the map(s) show",
        vi: "Mở bài: paraphrase bản đồ thể hiện gì",
      },
      hint: introHint,
      theory: {
        en: "Use illustrates / shows / compares. For two maps, mention both time points (now vs planned, or both years).",
        vi: "Dùng illustrates / shows / compares. Hai bản đồ thì nêu cả hai mốc (hiện tại vs kế hoạch, hoặc hai năm).",
      },
    },
    {
      id: 2,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview 1: one general summary of the main change (no feature list)",
        vi: "Overview 1: tóm tắt chung thay đổi chính (không liệt kê chi tiết)",
      },
      hint: comparison
        ? {
            en: "Overall, the site has undergone major development / been transformed from … to … (broad only — save details for body).",
            vi: "Nhìn chung, khu vực đã phát triển mạnh / chuyển từ … sang … (chung chung — chi tiết để ở body).",
          }
        : {
            en: "Overall, [place] is centred around … with … to the north/south.",
            vi: "Nhìn chung, [địa điểm] tập trung quanh … với … ở phía bắc/nam.",
          },
    },
    {
      id: 3,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview 2: second general point (access, land use, scale — still broad)",
        vi: "Overview 2: điểm tổng quát thứ hai (giao thông, cách dùng đất — vẫn chung)",
      },
      hint: comparison
        ? {
            en: "It is also noticeable that … (e.g. more visitor facilities / better road access — one broad idea, not a list).",
            vi: "Cũng đáng chú ý là … (vd. thêm cơ sở phục vụ khách / giao thông tốt hơn — một ý chung, không liệt kê).",
          }
        : {
            en: "There is also … (a river / park / main road) running … through the area.",
            vi: "Còn có … (sông / công viên / đường chính) chạy … qua khu vực.",
          },
    },
    {
      id: 4,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 1: first major change or area",
        vi: "Body 1 — câu 1: thay đổi lớn đầu tiên hoặc khu vực đầu",
      },
      hint: {
        en: "Describe one clear change with location: A new road was built … / The school to the west was replaced by …",
        vi: "Mô tả một thay đổi rõ với vị trí: Đường mới được xây … / Trường phía tây được thay bằng …",
      },
    },
    {
      id: 5,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 2: linked detail in the same zone",
        vi: "Body 1 — câu 2: chi tiết liên quan cùng khu",
      },
      hint: {
        en: "Add a linker: whereas / while / in contrast, the … area …",
        vi: "Thêm linker: whereas / while / in contrast, khu …",
      },
    },
    {
      id: 6,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 3: finish the first group of changes",
        vi: "Body 1 — câu 3: kết nhóm thay đổi đầu",
      },
      hint: {
        en: "Complete Body 1 — stay in the same part of the map.",
        vi: "Hoàn thiện Body 1 — vẫn trong cùng phần bản đồ.",
      },
    },
    {
      id: 7,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 1: other area or smaller changes",
        vi: "Body 2 — câu 1: khu khác hoặc thay đổi nhỏ hơn",
      },
      hint: {
        en: "Turn to the other part: To the south-east, … / The northern section …",
        vi: "Chuyển sang phần khác: Phía đông nam, … / Khu phía bắc …",
      },
    },
    {
      id: 8,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 2: another specific feature or removal",
        vi: "Body 2 — câu 2: đặc điểm cụ thể hoặc phần bị bỏ",
      },
      hint: {
        en: "Use map verbs: was demolished / was converted into / remained unchanged.",
        vi: "Động từ bản đồ: was demolished / was converted into / remained unchanged.",
      },
    },
    {
      id: 9,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 3: final detail to close the description",
        vi: "Body 2 — câu 3: chi tiết cuối để kết bài mô tả",
      },
      hint: {
        en: "End with one last contrast or minor change — no conclusion opinion.",
        vi: "Kết bằng một tương phản hoặc thay đổi nhỏ cuối — không đưa ý kiến.",
      },
    },
  ];
}

function introNoteFor(
  type: Task1RenderableChartType,
  dynamic: boolean,
  mapComparison: boolean,
): WritingTask1Guide["introNote"] {
  if (type === "map") return mapIntroNote(mapComparison);
  if (type === "process") {
    return {
      en: "Process diagram — write in logical order (9 sentences: intro → overview → 2 body paragraphs with 3 steps each). No opinion.",
      vi: "Sơ đồ quy trình — viết theo thứ tự logic (9 câu: intro → overview → 2 body, mỗi body ~3 bước). Không đưa ý kiến.",
    };
  }
  if (type === "pie") {
    return {
      en: "Pie chart(s) — compare proportions (%). Overview = largest vs smallest slice; body = group similar slices.",
      vi: "Biểu đồ tròn — so sánh tỷ lệ (%). Overview = phần lớn nhất vs nhỏ nhất; body = gom các phần tương tự.",
    };
  }
  if (type === "table") {
    return dynamic
      ? {
          en: "Table with time periods — compare figures across years. Check static (one year) vs dynamic (several years).",
          vi: "Bảng có mốc thời gian — so sánh số liệu qua các năm. Xác định static (một năm) hay dynamic (nhiều năm).",
        }
      : {
          en: "Static table — one time point only. Compare rows/columns; do not invent trends over time.",
          vi: "Bảng static — chỉ một mốc thời gian. So sánh hàng/cột; không bịa trend theo thời gian.",
        };
  }
  if (dynamic && (type === "line" || type === "bar")) {
    return {
      en: "Dynamic chart → describe changes over time. Overview = overall trends + key highs/lows.",
      vi: "Biểu đồ dynamic → mô tả thay đổi theo thời gian. Overview = xu hướng chung + điểm cao/thấp nổi bật.",
    };
  }
  return {
    en: "Task 1 — 9 sentences: Introduction (1) → Overview (2) → Body 1 (3) → Body 2 (3). Paraphrase; select key features.",
    vi: "Task 1 — 9 câu: Introduction (1) → Overview (2) → Body 1 (3) → Body 2 (3). Paraphrase; chọn đặc điểm chính.",
  };
}

function preWriteStepsFor(
  type: Task1RenderableChartType,
  dynamic: boolean,
  mapComparison: boolean,
): WritingTask1Guide["preWriteSteps"] {
  if (type === "map") return mapPreWriteSteps(mapComparison);

  const chartLabel =
    type === "process"
      ? "process diagram"
      : type === "table"
        ? "table"
        : type === "pie"
          ? "pie chart(s)"
          : type === "bar"
            ? "bar chart(s)"
            : type === "line"
              ? "line graph"
              : "chart(s)";

  const step1: WritingTask1Guide["preWriteSteps"][number] = dynamic
    ? {
        title: { en: "Step 1: Read the question", vi: "Bước 1: Đọc đề" },
        body: {
          en: "Identify 3 things before you start writing:",
          vi: "Xác định 3 điều trước khi viết:",
        },
        bullets: [
          {
            en: "The chart type (line graph, bar chart…)",
            vi: "Loại biểu đồ (line graph, bar chart…)",
          },
          { en: "What is being measured", vi: "Đại lượng được đo" },
          { en: "The time period covered", vi: "Khoảng thời gian" },
        ],
      }
    : {
        title: { en: "Step 1: Read the question", vi: "Bước 1: Đọc đề" },
        body: {
          en: `Identify the ${chartLabel} and the time frame. Static — one time point; compare categories.`,
          vi: `Xác định ${chartLabel} và mốc thời gian. Static — một mốc; so sánh các nhóm.`,
        },
      };

  if (dynamic) {
    return [
      step1,
      {
        title: { en: "Step 2: Group the body", vi: "Bước 2: Chia body" },
        body: {
          en: "There are 2 common ways to group items.",
          vi: "Có 2 cách chia nhóm phổ biến.",
        },
      },
      {
        title: { en: "Option 1 — Opposite trends", vi: "Cách 1 — Xu hướng đối lập" },
        body: {
          en: "Use when some lines rise while others fall.",
          vi: "Dùng khi có đường tăng, có đường giảm.",
        },
        bullets: [
          { en: "Example: China ↑ · Japan ↓", vi: "Ví dụ: China ↑ · Japan ↓" },
          { en: "Body 1: China + Japan", vi: "Body 1: China + Japan" },
          { en: "Body 2: the rest (US, India)", vi: "Body 2: còn lại (US, India)" },
        ],
      },
      {
        title: { en: "Option 2 — Similar trends", vi: "Cách 2 — Xu hướng tương đồng" },
        body: {
          en: "Use when several items move the same way.",
          vi: "Dùng khi nhiều đối tượng cùng hướng.",
        },
        bullets: [
          { en: "Example: China ↑ · India ↑", vi: "Ví dụ: China ↑ · India ↑" },
          { en: "Body 1: China + India", vi: "Body 1: China + India" },
          { en: "Body 2: the rest (Japan, US)", vi: "Body 2: còn lại (Japan, US)" },
        ],
      },
      {
        title: { en: "Sentence plan", vi: "Kế hoạch câu" },
        body: { en: "9 sentences total:", vi: "Tổng 9 câu:" },
        bullets: [
          { en: "✓ Introduction × 1", vi: "✓ Introduction × 1" },
          { en: "✓ Overview × 2", vi: "✓ Overview × 2" },
          { en: "✓ Body 1 × 3", vi: "✓ Body 1 × 3" },
          { en: "✓ Body 2 × 3", vi: "✓ Body 2 × 3" },
        ],
      },
    ];
  }

  const groupingBullets =
    type === "process"
      ? [
          {
            en: "Body 1 (3 sentences): First half of the process (early steps).",
            vi: "Body 1 (3 câu): Nửa đầu quy trình.",
          },
          {
            en: "Body 2 (3 sentences): Second half (later steps → end product).",
            vi: "Body 2 (3 câu): Nửa sau (bước cuối → sản phẩm).",
          },
        ]
      : [
          {
            en: "Body 1 (3 sentences): Highest / largest group — give exact figures.",
            vi: "Body 1 (3 câu): Nhóm cao/lớn nhất — ghi số cụ thể.",
          },
          {
            en: "Body 2 (3 sentences): Remaining groups — compare and contrast.",
            vi: "Body 2 (3 câu): Nhóm còn lại — so sánh tương phản.",
          },
        ];

  return [
    step1,
    {
      title: { en: "Step 2: Group the body", vi: "Bước 2: Chia body" },
      body: {
        en: "Logical Framework — plan two body groups before you write:",
        vi: "Logical Framework — lên kế hoạch 2 nhóm body trước khi viết:",
      },
      bullets: groupingBullets,
    },
    {
      title: { en: "Step 3: Sentence plan", vi: "Bước 3: Kế hoạch câu" },
      body: {
        en: "9 sentences total: 1 introduction + 2 overview + 3 body 1 + 3 body 2. Include numbers where the visual gives them.",
        vi: "Tổng 9 câu: 1 introduction + 2 overview + 3 body 1 + 3 body 2. Ghi số khi biểu đồ có số liệu.",
      },
    },
  ];
}

function sentencesFor(
  prompt: string,
  type: Task1RenderableChartType,
  dynamic: boolean,
  mapComparison: boolean,
): WritingTask1Guide["sentences"] {
  if (type === "map") return mapSentences(prompt, mapComparison);

  const visual =
    type === "process"
      ? "diagram"
      : type === "table"
        ? "table"
        : type === "pie"
          ? "pie chart"
          : type === "bar"
            ? "bar chart"
            : type === "line"
              ? "line graph"
              : "chart";

  const introHint = dynamic
    ? {
        en: `The ${visual} illustrates information about [topic] over the period from [year] to [year].`,
        vi: `The ${visual} illustrates information about [chủ đề] over the period from [năm] to [năm].`,
      }
    : {
        en: `The ${visual} shows / compares … [paraphrase the question topic].`,
        vi: `${visual} thể hiện / so sánh … [paraphrase đề].`,
      };

  const overview1 = dynamic
    ? {
        en: "State which object has the largest / smallest figure — throughout the period or at the end. No exact numbers, no peak/low here.",
        vi: "Chỉ ra đối tượng có số liệu lớn/nhỏ nhất — xuyên suốt hoặc ở cuối giai đoạn. Không ghi số cụ thể, không ghi peak/low ở đây.",
      }
    : {
        en: "Overall, the highest / largest figure is …, while the lowest is …",
        vi: "Nhìn chung, số cao/lớn nhất là …, còn thấp nhất là …",
      };

  const overview2 = dynamic
    ? {
        en: "Compare the general direction (up/down, start to end) of 1–2 standout objects. Use while / whereas / the opposite was true for.",
        vi: "So sánh xu hướng chung (tăng/giảm từ đầu đến cuối) của 1–2 đối tượng nổi bật. Dùng while / whereas / the opposite was true for.",
      }
    : {
        en: "… also stands out when comparing categories / regions.",
        vi: "… cũng nổi bật khi so sánh các nhóm / khu vực.",
      };

  if (dynamic) {
    return [
      {
        id: 1,
        section: "introduction",
        sectionLabel: "INTRODUCTION",
        goal: {
          en: "Intro: paraphrase using the formula",
          vi: "Mở bài: paraphrase theo công thức",
        },
        hint: introHint,
        theory: {
          en: "Formula: The [chart type] illustrates information about [topic] over the period from [year] to [year]. Use illustrates / shows / depicts instead of copying the question word-for-word.",
          vi: "Công thức: The [chart type] illustrates information about [topic] over the period from [year] to [year]. Dùng illustrates / shows / depicts, không copy nguyên câu hỏi.",
        },
        examples: [
          "The line graph illustrates information about the average monthly salary and television prices in Japan over the period from 1970 to 2000.",
          "The chart illustrates information about the percentage of urban population in four Asian countries over the period from 1970 to 2040.",
        ],
        avoid: [
          "Do not copy the question word-for-word.",
          "Do not add specific numbers in the introduction.",
        ],
      },
      {
        id: 2,
        section: "overview",
        sectionLabel: "OVERVIEW",
        goal: {
          en: "Overview 1: point out the biggest figure",
          vi: "Overview 1: nhận xét độ lớn số liệu",
        },
        hint: overview1,
        theory: {
          en: "Rule: only mention which object stands out in size (largest/smallest), not every object. Save exact figures, peaks and lows for the body paragraphs.",
          vi: "Quy tắc: chỉ nêu đối tượng nổi bật về độ lớn (lớn/nhỏ nhất), không nêu hết các đối tượng. Số liệu cụ thể, peak/low để dành cho body.",
        },
        examples: [
          "Overall, Australian exports to China became the largest share at the end of the period.",
          "Overall, the figure for coal remained the largest throughout the period.",
        ],
        avoid: [
          "Do not describe every category here.",
          "Do not write exact percentages or peak/low points.",
        ],
      },
      {
        id: 3,
        section: "overview",
        sectionLabel: "OVERVIEW",
        goal: {
          en: "Overview 2: general trend + comparison",
          vi: "Overview 2: xu hướng chung + so sánh",
        },
        hint: overview2,
        theory: {
          en: 'Model sentence: "In addition, Japan and the US experienced decreases across almost all stages, whereas the opposite was true for India and China." Use comparison connectors, not a list of every object.',
          vi: 'Câu mẫu: "In addition, Japan and the US experienced decreases across almost all stages, whereas the opposite was true for India and China." Dùng từ nối so sánh, không liệt kê hết đối tượng.',
        },
        examples: [
          "In addition, Japan and the US experienced decreases across almost all stages, whereas the opposite was true for India and China.",
          "The salary rose consistently over the period, while the price of both types of TV followed the opposite pattern.",
        ],
        avoid: [
          "Do not repeat overview 1's point.",
          "Do not list minor fluctuations.",
        ],
      },
      {
        id: 4,
        section: "body1",
        sectionLabel: "BODY 1",
        goal: {
          en: "Body 1 — sentence 1: open the first group",
          vi: "Body 1 — câu 1: mở nhóm đầu tiên",
        },
        hint: {
          en: 'Start with a single point in time: stood at / began at / accounted for. E.g. "The average salary stood at around 20,000 Yen in 1970."',
          vi: 'Mở bằng số liệu tại 1 thời điểm: stood at / began at / accounted for. VD: "The average salary stood at around 20,000 Yen in 1970."',
        },
        theory: {
          en: "Point-in-time structures: begin/start at — The figure began at 10%. | end at — The rate ended at 30%. | stand/stood at — Sales stood at 20% in 2010. | account for (with %) — Coal accounted for 40% of total energy production.",
          vi: "Cấu trúc mô tả số liệu tại 1 thời điểm: begin/start at — The figure began at 10%. | end at — The rate ended at 30%. | stand/stood at — Sales stood at 20% in 2010. | account for (dùng với %) — Coal accounted for 40% of total energy production.",
        },
        examples: [
          "The average salary stood at around 20,000 Yen in 1970.",
          "The price of black-and-white TVs began at 110,000 Yen at the start of the period.",
        ],
        avoid: [
          "Do not start Body 1 with the overview idea again.",
          "Do not forget the year/time marker.",
        ],
      },
      {
        id: 5,
        section: "body1",
        sectionLabel: "BODY 1",
        goal: {
          en: "Body 1 — sentence 2: describe the sequence over time",
          vi: "Body 1 — câu 2: mô tả diễn biến theo thời gian",
        },
        hint: {
          en: 'Link two stages in time: After/Before + V-ing, then + clause, or followed by + noun phrase. E.g. "It then fell sharply, followed by a slow decline to 21,000 Yen."',
          vi: 'Nối 2 giai đoạn: After/Before + V-ing, then + clause, hoặc followed by + noun phrase. VD: "It then fell sharply, followed by a slow decline to 21,000 Yen."',
        },
        theory: {
          en: "Chronological structures: After + V-ing — After increasing steadily, the figure fell slightly. | Before + V-ing — Before declining, sales peaked at 20%. | then + clause — The rate rose sharply, then remained stable. | followed by + noun phrase — Sales increased gradually, followed by a sharp decline to 10%. | while + clause — While China increased significantly, Japan declined. | before + clause — Before the figure rose rapidly, it remained stable for several years.",
          vi: "Cấu trúc trình tự thời gian: After + V-ing — After increasing steadily, the figure fell slightly. | Before + V-ing — Before declining, sales peaked at 20%. | then + clause — The rate rose sharply, then remained stable. | followed by + noun phrase — Sales increased gradually, followed by a sharp decline to 10%. | while + clause — While China increased significantly, Japan declined. | before + clause — Before the figure rose rapidly, it remained stable for several years.",
        },
        examples: [
          "After falling steadily for a decade, the price of colour TVs dropped sharply, then levelled off at around 47,000 Yen.",
          "Before rising again in the late 1990s, salaries remained almost flat for several years.",
        ],
        avoid: [
          "Do not just list years without linking them.",
          "Do not switch to Body 2's group yet.",
        ],
      },
      {
        id: 6,
        section: "body1",
        sectionLabel: "BODY 1",
        goal: {
          en: "Body 1 — sentence 3: close the group with a trend structure",
          vi: "Body 1 — câu 3: kết nhóm đầu bằng cấu trúc xu hướng",
        },
        hint: {
          en: 'Use a verb or noun trend structure with by/to/of: "increased by 10%", "rose to 20%", "an increase of 5%". Remember: to = final number, of = with noun structure.',
          vi: 'Dùng cấu trúc động từ/danh từ với by/to/of: "increased by 10%", "rose to 20%", "an increase of 5%". Ghi nhớ: to = số cuối, of = đi với noun structure.',
        },
        theory: {
          en: 'Verb structure: increase/decrease/rise/fall + adv + by + amount (The figure increased significantly by 10%) / + to + final number (The rate rose gradually to 20%). Noun structure: experience/record/see/witness + a/an + adj + noun (The graph recorded a significant increase in sales) / an increase/decrease of + amount (The company saw a decrease of 5%). Prepositions: FROM A TO B = from 20% to 40%; "to" = số cuối cùng; "of" chỉ dùng với noun structure.',
          vi: 'Verb structure: increase/decrease/rise/fall + adv + by + amount (The figure increased significantly by 10%) / + to + final number (The rate rose gradually to 20%). Noun structure: experience/record/see/witness + a/an + adj + noun (The graph recorded a significant increase in sales) / an increase/decrease of + amount (The company saw a decrease of 5%). Giới từ: FROM A TO B = from 20% to 40%; "to" = số cuối cùng; "of" chỉ dùng với noun structure.',
        },
        examples: [
          "By the end of the period, the price of colour TVs had fallen to around 47,000 Yen, a decrease of over 50%.",
          "Salaries rose gradually from 20,000 to 65,000 Yen over the same 30 years.",
        ],
        avoid: [
          "Do not repeat the exact wording of the overview.",
          "Do not add a new object that belongs to Body 2.",
        ],
      },
      {
        id: 7,
        section: "body2",
        sectionLabel: "BODY 2",
        goal: {
          en: "Body 2 — sentence 1: open the second group",
          vi: "Body 2 — câu 1: mở nhóm thứ hai",
        },
        hint: {
          en: 'Turn to the other group and name its overall trend: upward / downward / stable / fluctuating. E.g. "Turning to television prices, both types followed a clear downward trend."',
          vi: 'Chuyển sang nhóm còn lại, nêu xu hướng chung: upward / downward / stable / fluctuating. VD: "Turning to television prices, both types followed a clear downward trend."',
        },
        theory: {
          en: "Trend vocabulary — Upward: increase / rise-rose-risen / grow-grew-grown (verb), increase / upward trend / growth (noun). Downward: decrease / drop-dropped-dropped / fall-fell-fallen / decline (verb), decrease / downward trend / decline (noun). Stable: remain stable / remain (almost) unchanged (verb), an unchanged figure/trend/rate / stable pattern (noun). Fluctuating: fluctuate [around N / between N1 and N2] (verb), fluctuation (noun). Peak-Low: hit a peak/low of, peak at, bottom out at + number (verb), a peak/low / the highest/lowest point (noun).",
          vi: "Từ vựng xu hướng — Upward: increase / rise-rose-risen / grow-grew-grown (verb), increase / upward trend / growth (noun). Downward: decrease / drop-dropped-dropped / fall-fell-fallen / decline (verb), decrease / downward trend / decline (noun). Stable: remain stable / remain (almost) unchanged (verb), an unchanged figure/trend/rate / stable pattern (noun). Fluctuating: fluctuate [around N / between N1 and N2] (verb), fluctuation (noun). Peak-Low: hit a peak/low of, peak at, bottom out at + number (verb), a peak/low / the highest/lowest point (noun).",
        },
        examples: [
          "Turning to television prices, both black-and-white and colour TVs followed a clear downward trend throughout the period.",
          "By contrast, the price of black-and-white TVs remained almost unchanged after 1990.",
        ],
        avoid: [
          "Do not forget to signal the switch to Body 2 (turning to / by contrast / meanwhile).",
          "Do not reuse Body 1's exact sentence pattern.",
        ],
      },
      {
        id: 8,
        section: "body2",
        sectionLabel: "BODY 2",
        goal: {
          en: "Body 2 — sentence 2: add a supporting figure",
          vi: "Body 2 — câu 2: bổ sung số liệu cụ thể",
        },
        hint: {
          en: "Add a modifier + approximate figure: slightly, significantly, considerably, gradually/steadily; roughly = around = about = approximately.",
          vi: "Thêm trạng từ mức độ + số liệu ước lượng: slightly, significantly, considerably, gradually/steadily; roughly = around = about = approximately.",
        },
        theory: {
          en: "Modifiers (adverb): slightly, marginally (small) | relatively | significantly, considerably (large) | gradually = steadily (steady change, use when the figure spans 3+ years). Approximation: roughly = around = about = approximately.",
          vi: "Trạng từ mức độ: slightly, marginally (nhỏ) | relatively | significantly, considerably (lớn) | gradually = steadily (đều đặn, dùng khi số liệu trải dài từ 3 năm trở lên). Từ ước lượng: roughly = around = about = approximately.",
        },
        examples: [
          "The price of colour TVs fell considerably, from roughly 100,000 Yen to about 47,000 Yen.",
          "Meanwhile, salaries increased only marginally between 1970 and 1978.",
        ],
        avoid: [
          "Do not use exact-sounding numbers if the chart only gives approximate values.",
          "Do not overload one sentence with more than one modifier.",
        ],
      },
      {
        id: 9,
        section: "body2",
        sectionLabel: "BODY 2",
        goal: {
          en: "Body 2 — sentence 3: final detail to close the essay",
          vi: "Body 2 — câu 3: chi tiết cuối, kết thân bài",
        },
        hint: {
          en: "Close with a linking word: similarly / however / at the beginning / in the end / in contrast / meanwhile / until [year]. No new data, no opinion.",
          vi: "Kết bằng từ nối: similarly / however / at the beginning / in the end / in contrast / meanwhile / until [năm]. Không thêm số liệu mới, không nêu ý kiến.",
        },
        theory: {
          en: 'Linking words: similarly >< however | At the beginning / initially (not "at first") | At the end of the period / in the end / for the rest of the period (time, phase, stage) | in contrast = by contrast = meanwhile | until [year]. Also: the figure for X = the share of X; share = percentage = proportion = portion.',
          vi: 'Từ nối: similarly >< however | At the beginning/initially (không dùng "at first") | At the end of the period/in the end/for the rest of the period (time, phase, stage) | in contrast = by contrast = meanwhile | until [năm]. Ngoài ra: the figure for X = the share of X; share = percentage = proportion = portion.',
        },
        examples: [
          "By the end of the period, salaries had overtaken the price of both types of television.",
          "In contrast, the price of colour TVs continued to fall until the year 2000.",
        ],
        avoid: [
          "Do not introduce a brand-new object here.",
          "Do not give a personal opinion — Task 1 is descriptive only.",
        ],
      },
    ];
  }

  return [
    {
      id: 1,
      section: "introduction",
      sectionLabel: "INTRODUCTION",
      goal: {
        en: "Opening sentence: paraphrase the question",
        vi: "Câu mở bài: paraphrase đề",
      },
      hint: introHint,
      theory: {
        en: "Do not copy the question. Use illustrates / shows / compares.",
        vi: "Không copy đề. Dùng illustrates / shows / compares.",
      },
    },
    {
      id: 2,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview 1: main overall feature",
        vi: "Overview 1: đặc điểm tổng thể chính",
      },
      hint: overview1,
    },
    {
      id: 3,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview 2: second key comparison or trend",
        vi: "Overview 2: so sánh hoặc xu hướng thứ hai",
      },
      hint: overview2,
    },
    {
      id: 4,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 1: first key detail with data",
        vi: "Body 1 — câu 1: chi tiết chính đầu tiên (có số nếu có)",
      },
      hint: {
        en: "Start Body 1 with your strongest group. Include a figure if shown.",
        vi: "Mở Body 1 bằng nhóm mạnh nhất. Ghi số nếu có.",
      },
    },
    {
      id: 5,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 2: develop or compare within the same group",
        vi: "Body 1 — câu 2: phát triển hoặc so sánh trong cùng nhóm",
      },
      hint: {
        en: "Linker: whereas / while / compared to / in contrast.",
        vi: "Linker: whereas / while / compared to / in contrast.",
      },
    },
    {
      id: 6,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "Body 1 — sentence 3: complete the first group",
        vi: "Body 1 — câu 3: hoàn thiện nhóm đầu",
      },
      hint: {
        en: "Finish the first grouping — do not start Body 2 here.",
        vi: "Kết nhóm đầu — chưa chuyển sang Body 2.",
      },
    },
    {
      id: 7,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 1: second group or remaining changes",
        vi: "Body 2 — câu 1: nhóm thứ hai hoặc phần còn lại",
      },
      hint: {
        en: "Open Body 2 with the other category or later period.",
        vi: "Mở Body 2 bằng nhóm khác hoặc giai đoạn sau.",
      },
    },
    {
      id: 8,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 2: compare or give another figure",
        vi: "Body 2 — câu 2: so sánh hoặc thêm số liệu",
      },
      hint: {
        en: "Use: increased / decreased / remained / was replaced by.",
        vi: "Dùng: increased / decreased / remained / was replaced by.",
      },
    },
    {
      id: 9,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 3: final detail or lowest figure",
        vi: "Body 2 — câu 3: chi tiết cuối hoặc số thấp nhất",
      },
      hint: {
        en: "End with a clear final point.",
        vi: "Kết bằng điểm rõ ràng.",
      },
    },
  ];
}

/** Universal 9-sentence guide for any Task 1 prompt (when no task-specific guide exists). */
export function buildGenericTask1Guide(prompt: string): WritingTask1Guide {
  const family = classifyWritingTask1Type(prompt);
  let type = classifyTask1RenderableChartType(prompt);
  if (family === "process") type = "process";
  if (family === "maps") type = "map";
  const mapComparison = type === "map" && isMapComparisonTask(prompt);
  const dynamic = family === "dynamic" || isDynamicChartTask(prompt, type);
  const chartType =
    type === "table" && !dynamic ? "static_table" : type;

  return {
    family,
    chartType: chartType as WritingTask1Guide["chartType"],
    introNote: introNoteFor(type, dynamic, mapComparison),
    preWriteSteps: preWriteStepsFor(type, dynamic, mapComparison),
    sentences: sentencesFor(prompt, type, dynamic, mapComparison),
  };
}
