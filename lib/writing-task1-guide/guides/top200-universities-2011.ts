import type { WritingTask1Guide } from "../types";

/** V1 sample guide — Top 200 universities table (2011), YouPass Logical Framework. */
export const top200Universities2011Guide: WritingTask1Guide = {
  family: "comparison",
  chartType: "static_table",
  introNote: {
    en: "This is a static chart (table only — data for 2011 only, no time axis). Group body paragraphs by country size (top vs rest), not by trend.",
    vi: "Bài này là static chart (bảng tĩnh — số liệu chỉ ở năm 2011, không có trục thời gian). Body chia theo nhóm quốc gia (top so với còn lại), không chia theo trend.",
  },
  tableCaption: "Number of universities ranked top 200 in the world (2011)",
  tableHeaders: ["Country", "Biology", "Medicine", "Psychology"],
  tableRows: [
    ["USA", "69", "54", "58"],
    ["UK", "30", "24", "29"],
    ["Australia", "9", "11", "12"],
    ["New Zealand", "4", "2", "3"],
    ["Canada", "9", "12", "14"],
  ],
  preWriteSteps: [
    {
      title: {
        en: "Step 1: Read the question",
        vi: "Bước 1: Đọc đề",
      },
      body: {
        en: "This is a static table with data for 2011 only (no time axis). There are 5 countries and 3 subjects. Because it is static, compare countries and subjects — do not describe trends over time.",
        vi: "Đây là bảng static với số liệu chỉ ở năm 2011 (không có trục thời gian). Có 5 quốc gia và 3 môn học. Vì là static chart nên mình tả so sánh giữa các quốc gia và giữa các môn, không tả trend.",
      },
    },
    {
      title: {
        en: "Step 2: Body grouping",
        vi: "Bước 2: Cách chia body",
      },
      body: {
        en: "Using the Logical Framework, group countries by size (how big the numbers are):",
        vi: "Theo Logical Framework của YouPass, gom quốc gia theo nhóm size (kích cỡ số liệu):",
      },
      bullets: [
        {
          en: "Body 1 (3 sentences): Top 2 group (USA and UK) — clearly ahead.",
          vi: "Body 1 (3 câu): Nhóm top 2 (Mỹ và Anh) — dẫn đầu rõ rệt.",
        },
        {
          en: "Body 2 (3 sentences): Remaining group (Australia, Canada, New Zealand) — much smaller figures.",
          vi: "Body 2 (3 câu): Nhóm còn lại (Australia, Canada, New Zealand) — số liệu nhỏ hơn nhiều.",
        },
      ],
    },
    {
      title: {
        en: "Step 3: Sentence structure",
        vi: "Bước 3: Cấu trúc các câu",
      },
      body: {
        en: "Body 1 (3 sentences, USA and UK):",
        vi: "Body 1 (3 câu, Mỹ và Anh):",
      },
      bullets: [
        {
          en: "Sentence 1: USA — two highest subjects (Biology 69 and Psychology 58, gap of 11).",
          vi: "Câu 1: Mỹ — tả 2 môn cao nhất (Biology 69 và Psychology 58, chênh 11).",
        },
        {
          en: "Sentence 2: USA — Medicine (54, slightly lower).",
          vi: "Câu 2: Mỹ — tả Medicine (54 — thấp hơn 1 chút).",
        },
        {
          en: "Sentence 3: UK — second place in all three subjects (Biology 30, Psychology 29, Medicine 24).",
          vi: "Câu 3: Anh — đứng thứ 2 ở cả 3 môn (Biology 30, Psychology 29, Medicine 24).",
        },
      ],
    },
    {
      body: {
        en: "Body 2 (3 sentences):",
        vi: "Body 2 (3 câu):",
      },
      bullets: [
        {
          en: "Sentence 1: Australia and Canada equal in Biology (both 9).",
          vi: "Câu 1: Australia và Canada bằng nhau ở Biology (cả 2 cùng 9).",
        },
        {
          en: "Sentence 2: Australia slightly ahead of Canada in Medicine and Psychology.",
          vi: "Câu 2: Australia nhỉnh hơn Canada ở Medicine và Psychology.",
        },
        {
          en: "Sentence 3: New Zealand lowest — Medicine only 2 (bottom of the table).",
          vi: "Câu 3: New Zealand thấp nhất, Medicine chỉ 2 — đáy cả bảng.",
        },
      ],
    },
  ],
  sentences: [
    {
      id: 1,
      section: "introduction",
      sectionLabel: "INTRODUCTION",
      goal: {
        en: "Opening sentence: paraphrase the question",
        vi: "Câu mở bài: paraphrase đề",
      },
      hint: {
        en: "The table shows how many universities from five countries ranked in the world's top 200 in 2011 for Biology, Medicine, and Psychology.",
        vi: "Bảng thể hiện số trường đại học của 5 quốc gia nằm trong top 200 thế giới năm 2011 ở 3 môn Biology, Medicine và Psychology.",
      },
      theory: {
        en: "Static chart — do not use from…to. Use in 2011. Paraphrase: the table illustrates / shows / compares…",
        vi: "Static chart — không dùng from…to. Dùng in 2011. Paraphrase: the table illustrates / shows / compares…",
      },
    },
    {
      id: 2,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview sentence 1: highest vs lowest country",
        vi: "Câu 1 overview: quốc gia dẫn đầu vs thấp nhất",
      },
      hint: {
        en: "Overall, the USA leads in all three subjects, while New Zealand has the fewest universities.",
        vi: "Nhìn chung, Mỹ dẫn đầu ở cả 3 môn, trong khi New Zealand có số lượng trường thấp nhất.",
      },
      theory: {
        en: "Overview 1: state the overall picture — highest vs lowest country (across all subjects).",
        vi: "Overview câu 1: nêu overall — country cao nhất vs thấp nhất (across all subjects).",
      },
    },
    {
      id: 3,
      section: "overview",
      sectionLabel: "OVERVIEW",
      goal: {
        en: "Overview sentence 2: subject with most vs fewest universities",
        vi: "Câu 2 overview: môn nhiều vs ít trường nhất",
      },
      hint: {
        en: "Biology has the most top-200 universities; Medicine has the fewest (across all five countries).",
        vi: "Biology có nhiều trường top 200 nhất, còn Medicine có ít nhất (so tổng 5 quốc gia).",
      },
      theory: {
        en: "Overview 2: subject with the most vs fewest universities (total across countries).",
        vi: "Overview câu 2: subject có nhiều vs ít universities (tổng cộng các nước).",
      },
    },
    {
      id: 4,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "USA — two highest subjects (Biology 69, Psychology 58)",
        vi: "Mỹ — 2 môn cao nhất (Biology 69, Psychology 58)",
      },
      hint: {
        en: "In the USA, Biology has 69 universities and Psychology has 58 — the two highest figures in the table.",
        vi: "Ở Mỹ, Biology có 69 trường và Psychology có 58 trường — hai con số cao nhất trong bảng.",
      },
    },
    {
      id: 5,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "USA — Medicine (54, slightly lower)",
        vi: "Mỹ — Medicine (54, thấp hơn một chút)",
      },
      hint: {
        en: "Medicine in the USA has 54 universities — lower than Biology and Psychology but still far above other countries.",
        vi: "Medicine ở Mỹ có 54 trường — thấp hơn Biology và Psychology nhưng vẫn cao hơn hẳn các nước khác.",
      },
    },
    {
      id: 6,
      section: "body1",
      sectionLabel: "BODY 1",
      goal: {
        en: "UK — second in all three subjects (30, 29, 24)",
        vi: "Anh — đứng thứ 2 ở cả 3 môn (30, 29, 24)",
      },
      hint: {
        en: "The UK ranks second after the USA with 30 (Biology), 29 (Psychology), and 24 (Medicine).",
        vi: "Anh đứng thứ hai sau Mỹ với 30 (Biology), 29 (Psychology) và 24 (Medicine).",
      },
    },
    {
      id: 7,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Australia and Canada equal in Biology (9)",
        vi: "Australia và Canada bằng nhau ở Biology (9)",
      },
      hint: {
        en: "Australia and Canada each have 9 Biology universities in the top 200.",
        vi: "Australia và Canada có cùng 9 trường Biology trong top 200.",
      },
    },
    {
      id: 8,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "Compare Australia and Canada in Medicine and Psychology",
        vi: "So sánh Australia và Canada ở Medicine và Psychology",
      },
      hint: {
        en: "Canada has more universities than Australia in Medicine (12 vs 11) and Psychology (14 vs 12).",
        vi: "Canada có nhiều trường hơn Australia ở Medicine (12 so với 11) và Psychology (14 so với 12).",
      },
    },
    {
      id: 9,
      section: "body2",
      sectionLabel: "BODY 2",
      goal: {
        en: "New Zealand lowest — Medicine only 2",
        vi: "New Zealand thấp nhất — Medicine chỉ 2",
      },
      hint: {
        en: "New Zealand has the lowest figures, especially Medicine with only 2 universities — the lowest in the table.",
        vi: "New Zealand có số liệu thấp nhất, đặc biệt Medicine chỉ 2 trường — thấp nhất toàn bảng.",
      },
    },
  ],
};
