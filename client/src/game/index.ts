// Shared across Ludo & Snakes & Ladders
export { Dice3D, type Dice3DProps } from './dice/index.js';
export {
  GamePiece,
  PawnDefs,
  PawnSvg,
  PieceLayer,
  type GamePieceProps,
  type PawnSvgProps,
  type PieceLayerProps,
  type TokenRenderEntry,
} from './piece/index.js';

// Ludo-specific
export {
  BOARD_PERSPECTIVE,
  LudoBoard,
  legalMovesForOnline,
  type LudoBoardProps,
} from './board/index.js';

// Snakes & Ladders-specific
export {
  SNL_BOARD_SIZE,
  SNL_LADDERS_MAP,
  SNL_SNAKES_MAP,
  SnlBoard,
  createOfflineSnlGame,
  rollOfflineSnlDice,
  type OfflineSnlConfig,
  type OfflineSnlRollOutcome,
  type SnlBoardProps,
} from './snakes-and-ladders/index.js';
