import type { WritingTask1TypeId } from "@/lib/writing-hub-metadata";
import type { WritingTask1GuideSection } from "./types";

type HelperBlock = {
  goal: string;
  examples: string[];
  avoid: string[];
};

export function sentenceHelperFallback(
  family: WritingTask1TypeId,
  section: WritingTask1GuideSection,
  goalText: string,
): HelperBlock {
  const goal = goalText.trim() || defaultGoal(family, section);

  if (family === "maps") {
    if (section === "introduction") {
      return {
        goal,
        examples: [
          "The maps illustrate how an industrial area in Norbiton is expected to change in the future.",
          "The diagrams compare the current layout of the town centre with its planned redevelopment.",
        ],
        avoid: [
          "Do not copy the question word-for-word.",
          "Do not describe small details yet.",
        ],
      };
    }
    if (section === "overview") {
      return {
        goal,
        examples: [
          "Overall, the farm has undergone significant development and is now used for tourism as well as agriculture.",
          "Overall, the site has been transformed from a mainly agricultural layout into a more developed mixed-use area.",
        ],
        avoid: [
          "Do not list every new building or facility in the overview.",
          "Do not include exact positions unless very general.",
        ],
      };
    }
    return {
      goal,
      examples: [
        "Several factories will be removed and replaced by housing.",
        "A new road will be built to connect the roundabout with the northern area.",
      ],
      avoid: [
        "Do not repeat the overview.",
        "Do not describe features without comparing now vs future.",
      ],
    };
  }

  if (family === "process") {
    if (section === "introduction") {
      return {
        goal,
        examples: [
          "The diagram illustrates how electricity is generated in a hydroelectric power station.",
          "The process diagram shows how plastic bottles are recycled.",
        ],
        avoid: ["Do not copy the question.", "Do not jump to later stages yet."],
      };
    }
    if (section === "overview") {
      return {
        goal,
        examples: [
          "Overall, the process consists of four main stages, from intake to final output.",
          "Overall, raw materials pass through several steps before the finished product is produced.",
        ],
        avoid: ["Do not list every tiny sub-step.", "Do not give opinions."],
      };
    }
    return {
      goal,
      examples: [
        "First, water is stored in a high-level reservoir before flowing into the turbine.",
        "After sorting, the waste is heated and converted into ethanol.",
      ],
      avoid: ["Do not skip stages.", "Do not repeat the overview."],
      };
  }

  if (family === "dynamic") {
    if (section === "introduction") {
      return {
        goal,
        examples: [
          "The line graph shows how the percentage of urban population changed in four Asian countries between 1970 and 2040.",
          "The chart illustrates changes in the number of tourists visiting the island from 2010 to 2017.",
        ],
        avoid: ["Do not copy the question.", "Do not describe every year yet."],
      };
    }
    if (section === "overview") {
      return {
        goal,
        examples: [
          "Overall, all countries saw an upward trend in urban population over the period.",
          "Overall, visitor numbers rose sharply before falling slightly at the end.",
        ],
        avoid: ["Do not list year-by-year data.", "Do not include minor fluctuations only."],
      };
    }
    return {
      goal,
      examples: [
        "In 1980, the figure for the Philippines stood at about 30%, compared with roughly 20% in Thailand.",
        "Between 2000 and 2010, consumption increased steadily from 40% to 55%.",
      ],
      avoid: ["Do not repeat the overview.", "Do not invent data not shown on the chart."],
    };
  }

  // comparison (static)
  if (section === "introduction") {
    return {
      goal,
      examples: [
        "The bar chart compares the percentage of water used for different purposes in six regions.",
        "The table shows the number of top-200 universities in five countries across three subjects in 2011.",
      ],
      avoid: ["Do not copy the question.", "Do not describe trends over time on a static chart."],
    };
  }
  if (section === "overview") {
    return {
      goal,
      examples: [
        "Overall, the USA had the highest figures across all categories, while New Zealand recorded the lowest.",
        "Overall, medicine attracted more top universities than psychology in most countries.",
      ],
      avoid: ["Do not list every row.", "Do not invent changes over years if there is only one year."],
    };
  }
  return {
    goal,
    examples: [
      "The USA accounted for 69 universities in biology, compared with only 4 in New Zealand.",
      "In contrast, Australia had a more balanced distribution across the three subjects.",
    ],
    avoid: ["Do not repeat the overview.", "Do not describe time trends on a static chart."],
  };
}

function defaultGoal(
  family: WritingTask1TypeId,
  section: WritingTask1GuideSection,
): string {
  if (section === "introduction") {
    return "Paraphrase the task statement in your own words.";
  }
  if (section === "overview") {
    return family === "process"
      ? "Summarise the main stages or flow of the process."
      : "Describe the biggest overall feature, not small details.";
  }
  if (family === "maps") {
    return "Describe specific changes clearly and compare the two maps.";
  }
  if (family === "process") {
    return "Describe the next step(s) in logical order.";
  }
  if (family === "dynamic") {
    return "Support the trend with figures and time markers.";
  }
  return "Compare groups with exact figures where shown.";
}

export function thinkAboutFallback(
  family: WritingTask1TypeId,
  section: WritingTask1GuideSection,
): string[] {
  if (family === "maps") {
    if (section === "introduction") {
      return [
        "What do the map(s) show and which time points are compared?",
        "Can you paraphrase the prompt without copying it?",
      ];
    }
    if (section === "overview") {
      return [
        "What is the biggest transformation in one broad phrase?",
        "Agricultural → tourism? More buildings? Better access? (no feature list)",
      ];
    }
    return [
      "What changed between now and the plan?",
      "Can you describe the change + location clearly?",
    ];
  }

  if (family === "process") {
    if (section === "introduction") {
      return [
        "What is being produced or transformed?",
        "What does the diagram show — start to finish?",
      ];
    }
    if (section === "overview") {
      return [
        "How many main stages are there?",
        "What happens at the beginning and at the end?",
      ];
    }
    return [
      "Which stage comes next in the sequence?",
      "Use sequencing: first / then / after that / finally.",
    ];
  }

  if (family === "dynamic") {
    if (section === "introduction") {
      return [
        "What is measured and over which time period?",
        "Line graph, bar chart, or table over years?",
      ];
    }
    if (section === "overview") {
      return [
        "What is the overall trend — up, down, or mixed?",
        "Which category or year stands out most?",
      ];
    }
    return [
      "Which years or periods support this trend?",
      "Can you compare two points in time with figures?",
    ];
  }

  // comparison
  if (section === "introduction") {
    return [
      "What categories or groups are compared?",
      "Is this a single time point (static) — no trend over years?",
    ];
  }
  if (section === "overview") {
    return [
      "Which group has the highest or largest share?",
      "What general pattern stands out across categories?",
    ];
  }
  return [
    "Which figures are highest and lowest?",
    "Can you contrast two groups with numbers?",
  ];
}

export function sentenceDraftPlaceholder(
  family: WritingTask1TypeId,
  section: WritingTask1GuideSection,
): string {
  if (family === "maps") {
    if (section === "overview") return "Start with: Overall, the area will…";
    if (section === "introduction") return "Start with: The maps illustrate how…";
    return "Start with: In the planned development,…";
  }
  if (family === "process") {
    if (section === "overview") return "Start with: Overall, the process involves…";
    if (section === "introduction") return "Start with: The diagram illustrates how…";
    return "Start with: First, … / Then, …";
  }
  if (family === "dynamic") {
    if (section === "overview") return "Start with: Overall, … increased / decreased over the period.";
    if (section === "introduction") return "Start with: The graph shows how … changed between … and …";
    return "Start with: In [year], the figure stood at …";
  }
  if (section === "overview") return "Start with: Overall, … had the highest figure, while …";
  if (section === "introduction") return "Start with: The chart compares …";
  return "Start with: … accounted for …, compared with …";
}
