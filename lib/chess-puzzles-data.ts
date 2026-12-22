export type BuiltInPuzzle = {
  id: string;
  title: string;
  fen: string;
  /** UCI moves: alternating player / opponent / player … ends on player's mating move */
  solutionMoves: string[];
  hint: string;
  level: "beginner" | "intermediate" | "hard";
  theme: string;
};
