import {
  classifyWritingTask1Type,
  type WritingTask1TypeId,
} from "@/lib/writing-hub-metadata";
import type { WritingTask1Guide } from "./types";

function isDynamicTask(prompt: string): boolean {
  const p = prompt.toLowerCase();
  return (
    /\b(from|between)\s+\d{4}/.test(p) ||
    /\d{4}\s+and\s+\d{4}/.test(p) ||
    /over (?:a |the )?\d+/.test(p) ||
    /in \d{4} and in \d{4}/.test(p) ||
    (/two maps|the maps below/i.test(prompt) && /\d{4}/.test(p))
  );
}

function introNoteFor(type: WritingTask1TypeId, dynamic: boolean): WritingTask1Guide["introNote"] {
  if (type === "map") {
    return dynamic
      ? {
          en: "Map comparison — describe what changed between the two years. Group body paragraphs by area or type of change (not sentence-by-sentence for every label).",
          vi: "So sánh bản đồ — mô tả thay đổi giữa hai mốc thời gian. Body chia theo khu vực hoặc loại thay đổi (không liệt kê từng nhãn một câu).",
        }
      : {
          en: "Map task — describe location, access routes, and main features. Overview = biggest / most noticeable areas.",
          vi: "Bản đồ — mô tả vị trí, đường vào và đặc điểm chính. Overview = khu vực nổi bật nhất.",
        };
  }
  if (type === "process") {
    return {
      en: "Process diagram — write in logical order (usually 9 sentences: intro → overview → 2 body paragraphs with 3 steps each). No opinion.",
      vi: "Sơ đồ quy trình — viết theo thứ tự logic (thường 9 câu: intro → overview → 2 body, mỗi body ~3 bước). Không đưa ý kiến.",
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
          en: "Table with time periods — compare figures across years. Check if it is static (one year only) or dynamic (multiple years).",
          vi: "Bảng có mốc thời gian — so sánh số liệu qua các năm. Xác định static (một năm) hay dynamic (nhiều năm).",
        }
      : {
          en: "Static table — one time point only. Compare rows/columns; do not invent trends over time.",
          vi: "Bảng static — chỉ một mốc thời gian. So sánh hàng/cột; không bịa trend theo thời gian.",
        };
  }
  if (dynamic && (type === "line" || type === "bar" || type === "mixed")) {
    return {
      en: "Dynamic chart — describe trends and key changes over the period. Overview = overall trend + notable high/low points.",
      vi: "Biểu đồ dynamic — mô tả xu hướng và thay đổi chính trong giai đoạn. Overview = xu hướng chung + điểm cao/thấp đáng chú ý.",
    };
  }
  return {
    en: "Task 1 — 9-sentence framework: Introduction (1) → Overview (2) → Body 1 (3) → Body 2 (3). Paraphrase the question; select and compare key features.",
    vi: "Task 1 — khung 9 câu: Introduction (1) → Overview (2) → Body 1 (3) → Body 2 (3). Paraphrase đề; chọn và so sánh đặc điểm chính.",
  };
}

function preWriteStepsFor(
  type: WritingTask1TypeId,
  dynamic: boolean,
): WritingTask1Guide["preWriteSteps"] {
  const chartLabel =
    type === "map"
      ? "map(s)"
      : type === "process"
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
      en: `Identify the ${chartLabel}, what is measured, and the time frame. ${dynamic ? "This is a dynamic task — you must describe change over time." : "Check whether numbers are for one year only (static) or several years."}`,
      vi: `Xác định ${chartLabel}, đối tượng được đo và mốc thời gian. ${dynamic ? "Đây là bài dynamic — phải mô tả thay đổi theo thời gian." : "Kiểm tra số liệu là một năm (static) hay nhiều năm."}`,
    },
  };

  const groupingBody =
    type === "map" && dynamic
      ? {
          en: "Group changes — do not describe every label in one sentence each:",
          vi: "Gom thay đổi — không mô tả từng nhãn một câu:",
        }
      : type === "process"
        ? {
            en: "Split the process into two stages for the body paragraphs:",
            vi: "Chia quy trình thành 2 giai đoạn cho 2 body:",
          }
        : {
            en: "Logical Framework — plan two body groups before you write:",
            vi: "Logical Framework — lên kế hoạch 2 nhóm body trước khi viết:",
          };

  const groupingBullets =
    type === "map" && dynamic
      ? [
          {
            en: "Body 1 (3 sentences): Major changes — e.g. new roads, new buildings, relocated facilities.",
            vi: "Body 1 (3 câu): Thay đổi lớn — đường mới, tòa nhà mới, cơ sở được di dời.",
          },
          {
            en: "Body 2 (3 sentences): Other details — parking, access routes, minor additions.",
            vi: "Body 2 (3 câu): Chi tiết khác — bãi xe, lối vào, thay đổi nhỏ.",
          },
        ]
      : type === "process"
        ? [
            {
              en: "Body 1 (3 sentences): First half of the process (early steps).",
              vi: "Body 1 (3 câu): Nửa đầu quy trình (các bước đầu).",
            },
            {
              en: "Body 2 (3 sentences): Second half (later steps → end product).",
              vi: "Body 2 (3 câu): Nửa sau (các bước cuối → sản phẩm).",
            },
          ]
        : dynamic
          ? [
              {
                en: "Body 1 (3 sentences): Main trend or highest figures in the first part of the period.",
                vi: "Body 1 (3 câu): Xu hướng chính hoặc số cao nhất ở phần đầu giai đoạn.",
              },
              {
                en: "Body 2 (3 sentences): Changes later / comparison with other categories.",
                vi: "Body 2 (3 câu): Thay đổi về sau / so sánh với nhóm khác.",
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
      body: groupingBody,
      bullets: groupingBullets,
    },
    {
      title: { en: "Step 3: Sentence plan", vi: "Bước 3: Kế hoạch câu" },
      body: {
        en: "Write 9 sentences total: 1 introduction + 2 overview + 3 body 1 + 3 body 2. One main idea per sentence; include numbers where the visual gives them.",
        vi: "Tổng 9 câu: 1 introduction + 2 overview + 3 body 1 + 3 body 2. Mỗi câu một ý chính; ghi số khi biểu đồ có số liệu.",
      },
    },
  ];
}

function sentencesFor(
  type: WritingTask1TypeId,
  dynamic: boolean,
): WritingTask1Guide["sentences"] {
  const visual =
    type === "map"
      ? "map"
      : type === "process"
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

  const overview1 =
    type === "map" && dynamic
      ? {
          en: "Overall, the most noticeable change is … (e.g. new roundabout / relocated car park).",
          vi: "Nhìn chung, thay đổi rõ nhất là … (vd. vòng xoay mới / bãi xe di dời).",
        }
      : {
          en: "Overall, the highest / largest figure is …, while the lowest is …",
          vi: "Nhìn chung, số cao/lớn nhất là …, còn thấp nhất là …",
        };

  const overview2 =
    type === "map" && dynamic
      ? {
          en: "Another key difference is … (access / transport / new facilities).",
          vi: "Khác biệt quan trọng khác là … (lối vào / giao thông / cơ sở mới).",
        }
      : dynamic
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
        en: "Do not copy the question. Use illustrates / shows / compares. Mention years if the task is dynamic.",
        vi: "Không copy đề. Dùng illustrates / shows / compares. Ghi năm nếu bài dynamic.",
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
      theory: {
        en: "Overview must be general — no specific street names unless they are the main message.",
        vi: "Overview mang tính tổng quát — không liệt kê chi tiết nhỏ.",
      },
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
        en: "Start Body 1 with your strongest group / biggest change. Include a figure if shown.",
        vi: "Mở Body 1 bằng nhóm/thay đổi mạnh nhất. Ghi số nếu có trên hình.",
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
        en: "Add a linker: whereas / while / compared to / in contrast.",
        vi: "Thêm linker: whereas / while / compared to / in contrast.",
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
        en: "Finish the first grouping — do not start Body 2 content here.",
        vi: "Kết nhóm đầu — chưa chuyển sang nội dung Body 2.",
      },
    },
    {
      id: 7,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Body 2 — sentence 1: second group or remaining changes",
        vi: "Body 2 — câu 1: nhóm thứ hai hoặc thay đổi còn lại",
      },
      hint: {
        en: "Open Body 2 with the other category / smaller changes / later period.",
        vi: "Mở Body 2 bằng nhóm còn lại / thay đổi nhỏ hơn / giai đoạn sau.",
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
        en: "Use precise language: increased / decreased / remained / was replaced by.",
        vi: "Dùng từ chính xác: increased / decreased / remained / was replaced by.",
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
        en: "End with a clear final point — often the smallest figure or last step in a process.",
        vi: "Kết bằng điểm rõ ràng — thường là số thấp nhất hoặc bước cuối quy trình.",
      },
    },
  ];
}

/** Universal 9-sentence guide for any Task 1 prompt (when no task-specific guide exists). */
export function buildGenericTask1Guide(prompt: string): WritingTask1Guide {
  const type = classifyWritingTask1Type(prompt);
  const dynamic = isDynamicTask(prompt);
  const chartType =
    type === "table" && !dynamic ? "static_table" : type;

  return {
    chartType: chartType as WritingTask1Guide["chartType"],
    introNote: introNoteFor(type, dynamic),
    preWriteSteps: preWriteStepsFor(type, dynamic),
    sentences: sentencesFor(type, dynamic),
  };
}
