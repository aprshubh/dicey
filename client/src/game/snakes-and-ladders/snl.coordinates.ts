import { SNL_BOARD_SIZE, SNL_CELL_PX, SNL_GRID_SIZE } from './snl.constants.js';

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Converts a board square (1..100) into 0-based (row, col) in classic zig-zag order:
 * Row 9 (bottom): 1..10 left-to-right
 * Row 8: 11..20 right-to-left
 * ...
 * Row 0 (top): 91..100 right-to-left (100 is top-left)
 */
export const squareToGrid = (square: number): [number, number] => {
  const clamped = Math.max(1, Math.min(SNL_BOARD_SIZE, Math.floor(square)));
  const zeroBased = clamped - 1;
  const rowFromBottom = Math.floor(zeroBased / SNL_GRID_SIZE);
  const colInRow = zeroBased % SNL_GRID_SIZE;
  const row = SNL_GRID_SIZE - 1 - rowFromBottom;
  const col = rowFromBottom % 2 === 0 ? colInRow : SNL_GRID_SIZE - 1 - colInRow;
  return [row, col];
};

/**
 * Center pixel coordinate of square (1..100) in the 600x600 SVG viewBox.
 */
export const squareToPixel = (square: number): Point2D => {
  if (square <= 0) {
    // Off-board entry dock just below-left of Square 1
    return { x: 24, y: 582 };
  }
  const [row, col] = squareToGrid(square);
  return {
    x: col * SNL_CELL_PX + SNL_CELL_PX / 2,
    y: row * SNL_CELL_PX + SNL_CELL_PX / 2,
  };
};

/**
 * Clean offset for multiple pawns sharing a single 60x60 square (or start dock).
 */
export const getSnlClusterOffset = (index: number, count: number): Point2D => {
  if (count <= 1) return { x: 0, y: 0 };
  if (count === 2) {
    return index === 0 ? { x: -12, y: 4 } : { x: 12, y: -4 };
  }
  if (count === 3) {
    const pts: Point2D[] = [
      { x: 0, y: -11 },
      { x: -13, y: 9 },
      { x: 13, y: 9 },
    ];
    return pts[index % 3];
  }
  const pts: Point2D[] = [
    { x: -12, y: -10 },
    { x: 12, y: -10 },
    { x: -12, y: 10 },
    { x: 12, y: 10 },
  ];
  return pts[index % 4];
};

/**
 * Generates cubic Bezier control points for an S-curved snake between head and tail squares.
 */
export const getSnakeCurve = (
  headSq: number,
  tailSq: number,
  curveSign: 1 | -1 = 1,
): { p0: Point2D; c1: Point2D; c2: Point2D; p3: Point2D } => {
  const p0 = squareToPixel(headSq);
  const p3 = squareToPixel(tailSq);
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular unit vector
  const nx = -dy / len;
  const ny = dx / len;
  const amp = Math.min(54, Math.max(28, len * 0.22)) * curveSign;

  const c1: Point2D = {
    x: p0.x + dx * 0.32 + nx * amp,
    y: p0.y + dy * 0.32 + ny * amp,
  };
  const c2: Point2D = {
    x: p0.x + dx * 0.68 - nx * amp,
    y: p0.y + dy * 0.68 - ny * amp,
  };
  return { p0, c1, c2, p3 };
};

/**
 * Evaluates a cubic Bezier curve at t in [0, 1].
 */
export const evalCubicBezier = (
  p0: Point2D,
  c1: Point2D,
  c2: Point2D,
  p3: Point2D,
  t: number,
): Point2D => {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * c1.x + 3 * u * tt * c2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * c1.y + 3 * u * tt * c2.y + ttt * p3.y,
  };
};
