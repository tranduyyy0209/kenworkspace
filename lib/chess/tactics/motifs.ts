/**
 * Rule-based tactic labels for a puzzle line, in the spirit of Lichess's
 * puzzle tagger (own implementation, no code copied): read the position and
 * the solution moves, and name the patterns that appear (fork, pin, back
 * rank mate, …). Labels can be wrong or missing on unusual lines.
 *
 * Pure module: chess.js only, no I/O.
 */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

export const MOTIF_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

/** Every label this module can produce, in display order. */
export const TACTIC_MOTIFS = [
  "mateIn1",
  "mateIn2",
  "mateIn3",
  "mateIn4",
  "mateIn5",
  "backRankMate",
  "smotheredMate",
  "fork",
  "pin",
  "skewer",
  "discoveredAttack",
  "doubleCheck",
  "hangingPiece",
  "sacrifice",
  "promotion",
  "advancedPawn",
  "quietMove",
] as const;

export const TACTIC_PHASES = ["opening", "middlegame", "endgame"] as const;
export const TACTIC_LENGTHS = ["oneMove", "short", "long", "veryLong"] as const;
export const TACTIC_OUTCOMES = ["mate", "crushing", "advantage"] as const;

type Board = ReturnType<Chess["board"]>;
type Cell = NonNullable<Board[number][number]>;

const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KNIGHT: [number, number][] = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING: [number, number][] = [...DIAG, ...ORTHO];

const toXY = (s: string): [number, number] => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
const toSq = (x: number, y: number): Square =>
  `${String.fromCharCode(97 + x)}${y + 1}` as Square;
const onBoard = (x: number, y: number) => x >= 0 && x < 8 && y >= 0 && y < 8;

function at(board: Board, x: number, y: number): Cell | null {
  // chess.js board(): row 0 is rank 8.
  return board[7 - y]?.[x] ?? null;
}

function rayDirs(type: PieceSymbol): [number, number][] {
  if (type === "b") return DIAG;
  if (type === "r") return ORTHO;
  if (type === "q") return KING;
  return [];
}

const isSlider = (t: PieceSymbol) => t === "b" || t === "r" || t === "q";

/** Squares attacked by the piece standing on `from`. */
export function attackedSquares(board: Board, from: string): Square[] {
  const [x, y] = toXY(from);
  const p = at(board, x, y);
  if (!p) return [];
  const out: Square[] = [];
  if (p.type === "p") {
    const dy = p.color === "w" ? 1 : -1;
    for (const dx of [-1, 1]) if (onBoard(x + dx, y + dy)) out.push(toSq(x + dx, y + dy));
    return out;
  }
  if (p.type === "n" || p.type === "k") {
    for (const [dx, dy] of p.type === "n" ? KNIGHT : KING) {
      if (onBoard(x + dx, y + dy)) out.push(toSq(x + dx, y + dy));
    }
    return out;
  }
  for (const [dx, dy] of rayDirs(p.type)) {
    let cx = x + dx;
    let cy = y + dy;
    while (onBoard(cx, cy)) {
      out.push(toSq(cx, cy));
      if (at(board, cx, cy)) break;
      cx += dx;
      cy += dy;
    }
  }
  return out;
}

/** First two pieces met along a ray from `from` (the start square excluded). */
function firstTwoOnRay(
  board: Board,
  from: string,
  [dx, dy]: [number, number],
): { first: { sq: Square; p: Cell } | null; second: { sq: Square; p: Cell } | null } {
  const [x, y] = toXY(from);
  let cx = x + dx;
  let cy = y + dy;
  let first: { sq: Square; p: Cell } | null = null;
  while (onBoard(cx, cy)) {
    const p = at(board, cx, cy);
    if (p) {
      if (!first) first = { sq: toSq(cx, cy), p };
      else return { first, second: { sq: toSq(cx, cy), p } };
    }
    cx += dx;
    cy += dy;
  }
  return { first, second: null };
}

function materialOf(board: Board, color: Color): number {
  let n = 0;
  for (const row of board) for (const c of row) if (c && c.color === color && c.type !== "k") n += MOTIF_VALUE[c.type];
  return n;
}

function nonPawnMaterial(board: Board): number {
  let n = 0;
  for (const row of board) {
    for (const c of row) if (c && c.type !== "k" && c.type !== "p") n += MOTIF_VALUE[c.type];
  }
  return n;
}

function kingSquare(board: Board, color: Color): Square | null {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = at(board, x, y);
      if (p && p.type === "k" && p.color === color) return toSq(x, y);
    }
  }
  return null;
}

const other = (c: Color): Color => (c === "w" ? "b" : "w");

export interface MotifInput {
  /** Position the solver moves from. */
  fen: string;
  /** Solution line (UCI), solver's move first, odd length. */
  line: string[];
  /** Forced mate length for the solver (moves), or null. */
  mateIn: number | null;
  /** Engine evaluation after the line for the solver, centipawns (mate ignored). */
  evalCp: number | null;
  fullmove: number;
}

interface Step {
  move: Move;
  before: Chess;
  after: Chess;
  solver: boolean;
}

function replay(fen: string, line: string[]): Step[] {
  const steps: Step[] = [];
  const board = new Chess(fen);
  for (let i = 0; i < line.length; i++) {
    const uci = line[i]!;
    const before = new Chess(board.fen());
    let move: Move;
    try {
      move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    } catch {
      break;
    }
    steps.push({ move, before, after: new Chess(board.fen()), solver: i % 2 === 0 });
  }
  return steps;
}

/** Squares the solver later captures on (after step index `from`). */
function laterSolverCaptures(steps: Step[], from: number): Set<string> {
  const s = new Set<string>();
  for (let k = from + 1; k < steps.length; k++) {
    if (steps[k]!.solver && steps[k]!.move.captured) s.add(steps[k]!.move.to);
  }
  return s;
}

function endsInMate(steps: Step[]): boolean {
  return steps.length > 0 && steps[steps.length - 1]!.after.isCheckmate();
}

function isBackRankMate(final: Chess, mated: Color): boolean {
  const board = final.board();
  const k = kingSquare(board, mated);
  if (!k) return false;
  const [kx, ky] = toXY(k);
  const backRank = mated === "w" ? 0 : 7;
  if (ky !== backRank) return false;
  const fwd = mated === "w" ? 1 : -1;
  const checkers = final.attackers(k, other(mated));
  // The mating piece works along the back rank itself.
  const alongRank = checkers.some((sq) => {
    const p = final.get(sq);
    return !!p && (p.type === "r" || p.type === "q") && toXY(sq)[1] === backRank;
  });
  if (!alongRank) return false;
  // The king's way forward is shut — by its own men, or covered squares.
  let ownBlockers = 0;
  for (const dx of [-1, 0, 1]) {
    const x = kx + dx;
    const y = ky + fwd;
    if (!onBoard(x, y)) continue;
    const p = at(board, x, y);
    if (p && p.color === mated) {
      ownBlockers++;
      continue;
    }
    if (!final.isAttacked(toSq(x, y), other(mated))) return false;
  }
  return ownBlockers > 0;
}

function isSmotheredMate(final: Chess, last: Move, mated: Color): boolean {
  if (last.piece !== "n") return false;
  const board = final.board();
  const k = kingSquare(board, mated);
  if (!k) return false;
  const [kx, ky] = toXY(k);
  for (const [dx, dy] of KING) {
    if (!onBoard(kx + dx, ky + dy)) continue;
    const p = at(board, kx + dx, ky + dy);
    if (!p || p.color !== mated) return false;
  }
  return true;
}

/** A piece attacked by `color` with nobody of its own side defending it. */
function undefended(pos: Chess, sq: Square, owner: Color): boolean {
  return pos.attackers(sq, owner).length === 0;
}

function detectFork(steps: Step[], i: number, mate: boolean): boolean {
  const { move, after } = steps[i]!;
  const me = move.color;
  const mover = (move.promotion ?? move.piece) as PieceSymbol;
  if (mover === "k") return false;
  const board = after.board();
  const targets: Square[] = [];
  for (const sq of attackedSquares(board, move.to)) {
    const p = after.get(sq);
    if (!p || p.color === me) continue;
    if (p.type === "k" || MOTIF_VALUE[p.type] > MOTIF_VALUE[mover] ||
        (MOTIF_VALUE[p.type] >= 3 && undefended(after, sq, p.color))) {
      targets.push(sq);
    }
  }
  if (targets.length < 2) return false;
  const caps = laterSolverCaptures(steps, i);
  return mate || targets.some((t) => caps.has(t));
}

/** Opponent piece pinned by one of `me`'s sliders: returns pinned squares. */
function pinnedBy(pos: Chess, me: Color): Square[] {
  const board = pos.board();
  const out: Square[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const p = at(board, x, y);
      if (!p || p.color !== me || !isSlider(p.type)) continue;
      for (const dir of rayDirs(p.type)) {
        const { first, second } = firstTwoOnRay(board, toSq(x, y), dir);
        if (!first || !second) continue;
        if (first.p.color === me || second.p.color === me) continue;
        if (first.p.type === "k") continue;
        if (second.p.type === "k" || MOTIF_VALUE[second.p.type] > MOTIF_VALUE[first.p.type]) {
          if (MOTIF_VALUE[first.p.type] <= MOTIF_VALUE[p.type] || second.p.type === "k" ||
              undefended(pos, first.sq, first.p.color)) {
            out.push(first.sq);
          }
        }
      }
    }
  }
  return out;
}

function detectPin(steps: Step[]): boolean {
  if (steps.length === 0) return false;
  const me = steps[0]!.move.color;
  // A pin already on the board before the first move, or one a solver move creates.
  const positions: { pos: Chess; idx: number }[] = [{ pos: steps[0]!.before, idx: -1 }];
  steps.forEach((s, i) => { if (s.solver) positions.push({ pos: s.after, idx: i }); });
  for (const { pos, idx } of positions) {
    const pinned = pinnedBy(pos, me);
    if (pinned.length === 0) continue;
    const caps = laterSolverCaptures(steps, idx);
    if (pinned.some((sq) => caps.has(sq))) return true;
  }
  return false;
}

function detectSkewer(steps: Step[], i: number): boolean {
  const { move, after } = steps[i]!;
  const me = move.color;
  const mover = (move.promotion ?? move.piece) as PieceSymbol;
  if (!isSlider(mover)) return false;
  const reply = steps[i + 1];
  const follow = steps[i + 2];
  if (!reply || !follow || !follow.move.captured || follow.move.from !== move.to) return false;
  const board = after.board();
  for (const dir of rayDirs(mover)) {
    const { first, second } = firstTwoOnRay(board, move.to, dir);
    if (!first || !second || first.p.color === me || second.p.color === me) continue;
    const frontWorthMore =
      first.p.type === "k" || MOTIF_VALUE[first.p.type] > MOTIF_VALUE[second.p.type];
    if (frontWorthMore && reply.move.from === first.sq && follow.move.to === second.sq) return true;
  }
  return false;
}

function detectDiscovered(steps: Step[], i: number): boolean {
  const { move, before, after } = steps[i]!;
  const me = move.color;
  const board = after.board();
  const beforeBoard = before.board();
  const caps = laterSolverCaptures(steps, i);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const sq = toSq(x, y);
      const p = at(board, x, y);
      if (!p || p.color !== me || !isSlider(p.type) || sq === move.to) continue;
      const nowHits = new Set(attackedSquares(board, sq));
      const hitBefore = new Set(attackedSquares(beforeBoard, sq));
      for (const t of nowHits) {
        if (hitBefore.has(t)) continue;
        const target = after.get(t);
        if (!target || target.color === me) continue;
        if (target.type === "k") return true; // discovered check
        if (MOTIF_VALUE[target.type] >= 3 && caps.has(t)) return true;
      }
    }
  }
  return false;
}

function detectDoubleCheck(step: Step): boolean {
  if (!step.after.inCheck()) return false;
  const k = kingSquare(step.after.board(), other(step.move.color));
  return !!k && step.after.attackers(k, step.move.color).length >= 2;
}

function detectHanging(steps: Step[]): boolean {
  const first = steps[0];
  if (!first || !first.move.captured) return false;
  if (MOTIF_VALUE[first.move.captured] < 3) return false;
  if (steps.filter((s) => s.solver).length > 2) return false;
  return undefended(first.before, first.move.to as Square, other(first.move.color));
}

function detectSacrifice(steps: Step[]): boolean {
  if (steps.length < 2) return false;
  const me = steps[0]!.move.color;
  const diff = (pos: Chess) => {
    const b = pos.board();
    return materialOf(b, me) - materialOf(b, other(me));
  };
  const start = diff(steps[0]!.before);
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i]!;
    if (s.solver || steps.slice(0, i + 1).some((x) => x.move.promotion)) continue;
    if (diff(s.after) <= start - 2) return true;
  }
  return false;
}

export interface MotifResult {
  motifs: string[];
  phase: (typeof TACTIC_PHASES)[number];
  length: (typeof TACTIC_LENGTHS)[number];
  outcome: (typeof TACTIC_OUTCOMES)[number];
}

/** Opening / middlegame / endgame of a position (also used by game stats). */
export function gamePhase(fen: string, fullmove: number): (typeof TACTIC_PHASES)[number] {
  const npm = nonPawnMaterial(new Chess(fen).board());
  return npm <= 26 ? "endgame" : fullmove <= 10 ? "opening" : "middlegame";
}

export function tagTactic(input: MotifInput): MotifResult {
  const steps = replay(input.fen, input.line);
  const motifs = new Set<string>();
  const mate = endsInMate(steps);

  if (input.mateIn != null && input.mateIn >= 1 && input.mateIn <= 5) {
    motifs.add(`mateIn${input.mateIn}`);
  }
  if (mate) {
    const last = steps[steps.length - 1]!;
    const mated = other(last.move.color);
    if (isBackRankMate(last.after, mated)) motifs.add("backRankMate");
    if (isSmotheredMate(last.after, last.move, mated)) motifs.add("smotheredMate");
  }

  steps.forEach((s, i) => {
    if (!s.solver) return;
    if (s.move.promotion) motifs.add("promotion");
    if (s.move.piece === "p" && !s.move.captured) {
      const rank = Number(s.move.to[1]);
      if ((s.move.color === "w" ? rank : 9 - rank) >= 6 && !s.move.promotion) motifs.add("advancedPawn");
    }
    if (detectFork(steps, i, mate)) motifs.add("fork");
    if (detectSkewer(steps, i)) motifs.add("skewer");
    if (detectDoubleCheck(s)) motifs.add("doubleCheck");
    else if (detectDiscovered(steps, i)) motifs.add("discoveredAttack");
  });
  if (detectPin(steps)) motifs.add("pin");
  if (detectHanging(steps)) motifs.add("hangingPiece");
  if (detectSacrifice(steps)) motifs.add("sacrifice");

  const first = steps[0]?.move;
  if (first && !first.captured && !first.promotion && !/[+#]/.test(first.san) && !mate) {
    motifs.add("quietMove");
  }

  const phase = gamePhase(input.fen, input.fullmove);

  const solverMoves = steps.filter((s) => s.solver).length;
  const length: MotifResult["length"] =
    solverMoves <= 1 ? "oneMove" : solverMoves === 2 ? "short" : solverMoves === 3 ? "long" : "veryLong";

  const outcome: MotifResult["outcome"] =
    mate || input.mateIn != null ? "mate" : (input.evalCp ?? 0) >= 500 ? "crushing" : "advantage";

  return {
    motifs: TACTIC_MOTIFS.filter((m) => motifs.has(m)),
    phase,
    length,
    outcome,
  };
}
