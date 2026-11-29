import type { GamePlayer, GameToken } from '../../types.js';

export interface PieceDomNodes {
  groupEl: SVGGElement;
  scaleEl: SVGGElement;
  bodyEl: SVGGElement;
  shadowEl: SVGGElement;
}

export const getPieceScale = (
  isYard: boolean,
  isFinished: boolean,
  groupSize: number,
  isInteractive: boolean,
): number => {
  if (isYard) return isInteractive ? 1.86 : 1.76;
  if (isFinished) return groupSize >= 3 ? 0.76 : 0.86;
  if (groupSize >= 5) return isInteractive ? 0.84 : 0.74;
  if (groupSize >= 3) return isInteractive ? 0.96 : 0.86;
  if (groupSize === 2) return isInteractive ? 1.12 : 1.02;
  return isInteractive ? 1.44 : 1.35;
};

export interface TokenRenderEntry {
  player: GamePlayer;
  token: GameToken;
  shownProgress: number;
  tokenIndex: number;
  row: number;
  col: number;
  cellKey: string;
  selectable: boolean;
  groupSize: number;
  offset: [number, number];
  finishPixelPos?: [number, number];
}

export interface GamePieceProps {
  entry: TokenRenderEntry;
  finishProgress: number;
  disabled: boolean;
  isMoving: boolean;
  rotation: number;
  onMove: (tokenId: string) => void;
  onRegisterNodes?: (tokenId: string, nodes: PieceDomNodes | null) => void;
}

export interface PieceLayerProps {
  tokens: TokenRenderEntry[];
  finishProgress: number;
  disabled: boolean;
  movingTokenIds: ReadonlySet<string>;
  rotation: number;
  onMove: (tokenId: string) => void;
  onRegisterNodes?: (tokenId: string, nodes: PieceDomNodes | null) => void;
}
