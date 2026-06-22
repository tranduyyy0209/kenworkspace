import type { FeaturedLichessStudy, StudyCatalogItem, StudyCatalogSection } from "./types";

/** Curated catalog sections — fixed order, no alphabetical shuffle. */
export const STUDY_CATALOG_SECTIONS: {
  id: "pieces" | "strategy" | "tactics" | "endgame" | "openings";
  studies: FeaturedLichessStudy[];
}[] = [
  {
    id: "pieces",
    studies: [
      {
        studyId: "U7tTRtdj",
        title: "Rooks | Infiltrate for activity!",
        author: "NoseKnowsAll",
        description:
          "Rook infiltration, the 7th rank, and stopping your opponent's rooks.",
        tags: ["rook", "middlegame"],
        lichessUrl: "https://lichess.org/study/U7tTRtdj",
      },
      {
        studyId: "kI8ikTU4",
        title: "Knights | How to dominate your opponents!",
        author: "NoseKnowsAll",
        description: "Outposts, forks, and knight domination in the middlegame.",
        tags: ["knight", "middlegame"],
        lichessUrl: "https://lichess.org/study/kI8ikTU4",
      },
      {
        studyId: "kNn68T8l",
        title: "Bishops | Slice through the opposition!",
        author: "NoseKnowsAll",
        description: "Good vs bad bishops, diagonals, and slicing through the position.",
        tags: ["bishop", "middlegame"],
        lichessUrl: "https://lichess.org/study/kNn68T8l",
      },
      {
        studyId: "h3ccaYFE",
        title: "Always sacrifice the exchange!",
        author: "NoseKnowsAll",
        description: "When rook-for-minor sacrifices work — and how to spot them.",
        tags: ["sacrifice", "middlegame"],
        lichessUrl: "https://lichess.org/study/h3ccaYFE",
      },
    ],
  },
  {
    id: "strategy",
    studies: [
      {
        studyId: "kjBSgqoA",
        title: "Talk to your pieces! Developing plans I",
        author: "NoseKnowsAll",
        description: "How to read the position and form a plan from your pieces.",
        tags: ["planning", "middlegame"],
        lichessUrl: "https://lichess.org/study/kjBSgqoA",
      },
      {
        studyId: "dYFcDtRq",
        title: "Pawns aren't people! Developing plans II",
        author: "NoseKnowsAll",
        description: "Pawn structure, breaks, and long-term plans.",
        tags: ["pawn", "middlegame"],
        lichessUrl: "https://lichess.org/study/dYFcDtRq",
      },
      {
        studyId: "T3ixjwmg",
        title: "Light and Dark Squares | Master color complex strategy!",
        author: "NoseKnowsAll",
        description: "Control light vs dark squares and build a lasting advantage.",
        tags: ["strategy", "middlegame"],
        lichessUrl: "https://lichess.org/study/T3ixjwmg",
      },
      {
        studyId: "AHBuArA8",
        title: "Winning Chess Middlegames — Sokolov",
        author: "NoseKnowsAll",
        description: "Practical middlegame themes from Ivan Sokolov's classic book.",
        tags: ["middlegame"],
        lichessUrl: "https://lichess.org/study/AHBuArA8",
      },
    ],
  },
  {
    id: "tactics",
    studies: [
      {
        studyId: "YtBYXc3m",
        title: "Beautiful Checkmates",
        author: "NoseKnowsAll",
        description: "Patterns and finishes — learn to spot mating nets.",
        tags: ["tactics", "checkmate"],
        lichessUrl: "https://lichess.org/study/YtBYXc3m",
      },
      {
        studyId: "yPnQHJzM",
        title: "Winning Chess Tactics — Great Tacticians and Their Games",
        author: "NoseKnowsAll",
        description: "Tactical motifs from famous players and their games.",
        tags: ["tactics"],
        lichessUrl: "https://lichess.org/study/yPnQHJzM",
      },
    ],
  },
  {
    id: "endgame",
    studies: [
      {
        studyId: "wukLYIXj",
        title: "Beginner Endgames You Must Know!",
        author: "NoseKnowsAll",
        description: "Essential winning techniques for new players.",
        tags: ["endgame", "beginner"],
        lichessUrl: "https://lichess.org/study/wukLYIXj",
      },
      {
        studyId: "UsqmCsgC",
        title: "Intermediate Endgames You Must Know!",
        author: "NoseKnowsAll",
        description: "Key positions every club player should drill.",
        tags: ["endgame", "intermediate"],
        lichessUrl: "https://lichess.org/study/UsqmCsgC",
      },
      {
        studyId: "UO2zqigQ",
        title: "Advanced Endgames You Must Know!",
        author: "NoseKnowsAll",
        description: "Harder endgames for strong intermediate players.",
        tags: ["endgame", "advanced"],
        lichessUrl: "https://lichess.org/study/UO2zqigQ",
      },
      {
        studyId: "xtDSXkyi",
        title: "More Endgames You Must Know!",
        author: "NoseKnowsAll",
        description: "Extra must-know endgame patterns and techniques.",
        tags: ["endgame"],
        lichessUrl: "https://lichess.org/study/xtDSXkyi",
      },
      {
        studyId: "bnboDhFM",
        title: "Rook Endgames You Must Know!",
        author: "NoseKnowsAll",
        description: "Lucena, Philidor, and practical rook endings.",
        tags: ["endgame", "rook"],
        lichessUrl: "https://lichess.org/study/bnboDhFM",
      },
      {
        studyId: "ZK8N1jbB",
        title: "100 Endgames You Must Know",
        author: "de la Villa",
        description: "Classic endgame positions every improving player should drill.",
        tags: ["endgame"],
        lichessUrl: "https://lichess.org/study/ZK8N1jbB",
      },
      {
        studyId: "fF2zjR3W",
        title: "Silman's Endgame Course (1400–1599)",
        author: "Silman",
        description: "Practical endgame rules and positions for club-level players.",
        tags: ["endgame"],
        lichessUrl: "https://lichess.org/study/fF2zjR3W",
      },
    ],
  },
  {
    id: "openings",
    studies: [
      {
        studyId: "8isfzJc8",
        title: "Learn the Caro-Kann like a BOSS",
        author: "NoseKnowsAll",
        description: "Caro-Kann structures, plans, and typical middlegame ideas.",
        tags: ["opening", "caro-kann"],
        lichessUrl: "https://lichess.org/study/8isfzJc8",
      },
    ],
  },
];

/** Flat list for backwards compatibility. */
export const FEATURED_LICHESS_STUDIES: FeaturedLichessStudy[] =
  STUDY_CATALOG_SECTIONS.flatMap((s) => s.studies);

export function buildStudyCatalogSections(): StudyCatalogSection[] {
  return STUDY_CATALOG_SECTIONS.map((section) => ({
    id: section.id,
    title: section.id,
    studies: section.studies.map(
      (f): StudyCatalogItem => ({
        id: f.studyId,
        name: f.title,
        author: f.author,
        description: f.description,
        tags: f.tags,
      }),
    ),
  }));
}
