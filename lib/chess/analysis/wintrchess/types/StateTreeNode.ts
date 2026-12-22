// Adapted from WintrChess (GPL-3.0). Personal use only. See ../LICENSE.md.


import { Classification } from "../constants/Classification";
import PieceColour from "../constants/PieceColour";
import type { EngineLine } from "./EngineLine";

export interface BoardState {
  fen: string;
  move?: { san: string; uci: string };
  moveColour?: PieceColour;
  engineLines: EngineLine[];
  classification?: Classification;
  accuracy?: number;
  opening?: string;
}

export interface StateTreeNode {
  id: string;
  mainline: boolean;
  state: BoardState;
  parent?: StateTreeNode;
  children: StateTreeNode[];
}

/**
 * Returns root node + chain of priority children. With `expand`, walks
 * every child (variations included). MVP only uses mainline.
 */
export function getNodeChain(rootNode: StateTreeNode, expand?: boolean) {
  const chain: StateTreeNode[] = [];
  const frontier: StateTreeNode[] = [rootNode];

  while (frontier.length > 0) {
    const current = frontier.pop();
    if (!current) break;

    chain.push(current);

    for (const child of current.children) {
      frontier.push(child);
      if (!expand) break;
    }
  }

  return chain;
}
