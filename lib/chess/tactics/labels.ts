/** Display names for Tactics-from-my-games labels (see ./motifs). */
export const TACTIC_LABELS: Record<string, { en: string; vi: string }> = {
  mateIn1: { en: "Mate in 1", vi: "Chiếu hết 1 nước" },
  mateIn2: { en: "Mate in 2", vi: "Chiếu hết 2 nước" },
  mateIn3: { en: "Mate in 3", vi: "Chiếu hết 3 nước" },
  mateIn4: { en: "Mate in 4", vi: "Chiếu hết 4 nước" },
  mateIn5: { en: "Mate in 5", vi: "Chiếu hết 5 nước" },
  backRankMate: { en: "Back rank mate", vi: "Chiếu hết hàng cuối" },
  smotheredMate: { en: "Smothered mate", vi: "Chiếu hết ngộp" },
  fork: { en: "Fork", vi: "Đòn đôi" },
  pin: { en: "Pin", vi: "Ghim" },
  skewer: { en: "Skewer", vi: "Xiên" },
  discoveredAttack: { en: "Discovered attack", vi: "Tấn công mở" },
  doubleCheck: { en: "Double check", vi: "Chiếu đôi" },
  hangingPiece: { en: "Hanging piece", vi: "Quân treo" },
  sacrifice: { en: "Sacrifice", vi: "Thí quân" },
  promotion: { en: "Promotion", vi: "Phong cấp" },
  advancedPawn: { en: "Advanced pawn", vi: "Tốt tiến sâu" },
  quietMove: { en: "Quiet move", vi: "Nước im lặng" },
  opening: { en: "Opening", vi: "Khai cuộc" },
  middlegame: { en: "Middlegame", vi: "Trung cuộc" },
  endgame: { en: "Endgame", vi: "Tàn cuộc" },
  oneMove: { en: "One move", vi: "1 nước" },
  short: { en: "Short", vi: "Ngắn" },
  long: { en: "Long", vi: "Dài" },
  veryLong: { en: "Very long", vi: "Rất dài" },
  mate: { en: "Checkmate", vi: "Chiếu hết" },
  crushing: { en: "Crushing", vi: "Thắng áp đảo" },
  advantage: { en: "Advantage", vi: "Giành ưu thế" },
};

export function tacticLabel(key: string, locale: string): string {
  const l = TACTIC_LABELS[key];
  if (!l) return key;
  return locale.startsWith("vi") ? l.vi : l.en;
}

/** Filter sidebar groups, in display order. */
export const TACTIC_LABEL_GROUPS: { id: "motif" | "mate" | "phase" | "length"; keys: string[] }[] = [
  {
    id: "motif",
    keys: [
      "fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "hangingPiece",
      "sacrifice", "promotion", "advancedPawn", "quietMove",
    ],
  },
  { id: "mate", keys: ["mate", "mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5", "backRankMate", "smotheredMate"] },
  { id: "phase", keys: ["opening", "middlegame", "endgame"] },
  { id: "length", keys: ["oneMove", "short", "long", "veryLong"] },
];

/** Labels worth showing on a card (pattern first, then mate length). */
export const CARD_LABEL_ORDER = [
  "backRankMate", "smotheredMate", "fork", "pin", "skewer", "discoveredAttack",
  "doubleCheck", "hangingPiece", "sacrifice", "promotion", "advancedPawn", "quietMove",
  "mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5",
];
