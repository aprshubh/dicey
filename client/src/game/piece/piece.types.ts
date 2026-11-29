import type { GamePlayer, GameToken } from '../../types.js';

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
  slidePixelPos?: [number, number];
}

export interface GamePieceProps {
  entry: TokenRenderEntry;
  finishProgress: number;
  disabled: boolean;
  isHopping: boolean;
  hoppingStep: number;
  isCaptured: boolean;
  rotation: number;
  onMove: (tokenId: string) => void;
}

export interface PieceLayerProps {
  tokens: TokenRenderEntry[];
  finishProgress: number;
  disabled: boolean;
  hoppingTokenId: string | null;
  hoppingStep: number;
  capturedTokenIds: Set<string>;
  rotation: number;
  onMove: (tokenId: string) => void;
}
