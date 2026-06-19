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
      en: "Dynamic chart — describe trends and key changes. Overview = overall trend + notable high/low points.",
      vi: "Biểu đồ dynamic — mô tả xu hướng và thay đổi chính. Overview = xu hướng chung + điểm cao/thấp.",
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

  const step1: WritingTask1Guide["preWriteSteps"][number] = {
    title: { en: "Step 1: Read the question", vi: "Bước 1: Đọc đề" },
    body: {
      en: `Identify the ${chartLabel} and the time frame. ${dynamic ? "Dynamic — describe change over time." : "Static — one time point; compare categories."}`,
      vi: `Xác định ${chartLabel} và mốc thời gian. ${dynamic ? "Dynamic — mô tả thay đổi theo thời gian." : "Static — một mốc; so sánh các nhóm."}`,
    },
  };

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
      : dynamic
        ? [
            {
              en: "Body 1 (3 sentences): Main trend or highest figures in the first part of the period.",
              vi: "Body 1 (3 câu): Xu hướng chính hoặc số cao nhất ở phần đầu.",
            },
            {
              en: "Body 2 (3 sentences): Changes later / comparison with other categories.",
              vi: "Body 2 (3 câu): Thay đổi về sau / so sánh nhóm khác.",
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
      title: { en: "Step 2: Body grouping", vi: "Bước 2: Chia body" },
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
        en: `The ${visual} illustrates how … changed between [years in the question].`,
        vi: `${visual} thể hiện … thay đổi giữa [các năm trong đề].`,
      }
    : {
        en: `The ${visual} shows / compares … [paraphrase the question topic].`,
        vi: `${visual} thể hiện / so sánh … [paraphrase đề].`,
      };

  const overview1 = {
    en: "Overall, the highest / largest figure is …, while the lowest is …",
    vi: "Nhìn chung, số cao/lớn nhất là …, còn thấp nhất là …",
  };

  const overview2 = dynamic
    ? {
        en: "There was also a clear trend of … over the period.",
        vi: "Còn có xu hướng rõ là … trong giai đoạn.",
      }
    : {
        en: "… also stands out when comparing categories / regions.",
        vi: "… cũng nổi bật khi so sánh các nhóm / khu vực.",
      };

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
