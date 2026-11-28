import type { PlayerColor } from '../../types.js';

export const COLOR_PALETTE: Record<
  PlayerColor,
  {
    main: string;
    dark: string;
    deep: string;
    light: string;
    highlight: string;
    tint: string;
    label: string;
  }
> = {
  red: {
    main: '#ff5c6c',
    dark: '#d42e40',
    deep: '#991b2b',
    light: '#ff8f9b',
    highlight: '#ffd6db',
    tint: '#ffe8eb',
    label: 'Coral Red',
  },
  green: {
    main: '#2ec971',
    dark: '#18964e',
    deep: '#0e6634',
    light: '#6ae69f',
    highlight: '#c9ffe0',
    tint: '#e1faec',
    label: 'Mint Green',
  },
  yellow: {
    main: '#ffc933',
    dark: '#d69700',
    deep: '#996800',
    light: '#ffe27d',
    highlight: '#fff6cc',
    tint: '#fff7d6',
    label: 'Sun Yellow',
  },
  blue: {
    main: '#22a7f2',
    dark: '#0076c7',
    deep: '#004e8a',
    light: '#66c9ff',
    highlight: '#cceeff',
    tint: '#e0f4ff',
    label: 'Sky Blue',
  },
};

// Clockwise 52-cell outer loop starting at Red's start square [6, 1]
export const TRACK_PATH: Array<[number, number]> = [
  ...Array.from({ length: 5 }, (_, i): [number, number] => [6, i + 1]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [5 - i, 6]),
  [0, 7],
  [0, 8],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [i + 1, 8]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [6, i + 9]),
  [7, 14],
  [8, 14],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [8, 13 - i]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [9 + i, 8]),
  [14, 7],
  [14, 6],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [13 - i, 6]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [8, 5 - i]),
  [7, 0],
  [6, 0],
];

export const START_OFFSET: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const SAFE_CELLS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export const HOME_PATHS: Record<PlayerColor, Array<[number, number]>> = {
  red: Array.from({ length: 5 }, (_, i): [number, number] => [7, i + 1]),
  green: Array.from({ length: 5 }, (_, i): [number, number] => [i + 1, 7]),
  yellow: Array.from({ length: 5 }, (_, i): [number, number] => [7, 13 - i]),
  blue: Array.from({ length: 5 }, (_, i): [number, number] => [13 - i, 7]),
};

export const BASE_SLOTS: Record<PlayerColor, Array<[number, number]>> = {
  red: [
    [1.85, 1.85],
    [1.85, 4.15],
    [4.15, 1.85],
    [4.15, 4.15],
  ],
  green: [
    [1.85, 10.85],
    [1.85, 13.15],
    [4.15, 10.85],
    [4.15, 13.15],
  ],
  yellow: [
    [10.85, 10.85],
    [10.85, 13.15],
    [13.15, 10.85],
    [13.15, 13.15],
  ],
  blue: [
    [10.85, 1.85],
    [10.85, 4.15],
    [13.15, 1.85],
    [13.15, 4.15],
  ],
};

export const FINISH_POINTS: Record<PlayerColor, [number, number]> = {
  red: [7, 6.25],
  green: [6.25, 7],
  yellow: [7, 7.75],
  blue: [7.75, 7],
};

// Relative [dx, dy] offsets from board center (300, 300) for top (green) home triangle
// Rotated per player color so 1..4 finished tokens all remain cleanly visible side-by-side
const FINISH_TRIANGLE_OFFSETS: Record<number, Array<[number, number]>> = {
  1: [[0, -40]],
  2: [
    [-14, -42],
    [14, -42],
  ],
  3: [
    [-21, -45],
    [0, -39],
    [21, -45],
  ],
  4: [
    [-27, -47],
    [-9, -41],
    [9, -41],
    [27, -47],
  ],
};

export const getFinishSlotPixelCoords = (
  color: PlayerColor,
  indexInGroup: number,
  groupSize: number,
): [number, number] => {
  const clampedCount = Math.max(1, Math.min(4, groupSize));
  const slots = FINISH_TRIANGLE_OFFSETS[clampedCount] ?? FINISH_TRIANGLE_OFFSETS[4];
  const [dx, dy] = slots[indexInGroup % slots.length] ?? [0, -40];
  switch (color) {
    case 'green':
      return [300 + dx, 300 + dy];
    case 'yellow':
      return [300 - dy, 300 + dx];
    case 'blue':
      return [300 - dx, 300 - dy];
    case 'red':
      return [300 + dy, 300 - dx];
  }
};

export const BOARD_PERSPECTIVE: Record<
  PlayerColor,
  {
    rotation: number;
    topLeft: PlayerColor;
    topRight: PlayerColor;
    bottomLeft: PlayerColor;
    bottomRight: PlayerColor;
  }
> = {
  blue: { rotation: 0, topLeft: 'red', topRight: 'green', bottomLeft: 'blue', bottomRight: 'yellow' },
  yellow: { rotation: 90, topLeft: 'blue', topRight: 'red', bottomLeft: 'yellow', bottomRight: 'green' },
  green: { rotation: 180, topLeft: 'yellow', topRight: 'blue', bottomLeft: 'green', bottomRight: 'red' },
  red: { rotation: 270, topLeft: 'green', topRight: 'yellow', bottomLeft: 'red', bottomRight: 'blue' },
};

export const CLUSTER_OFFSETS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [
    [-8, 0.5],
    [8, 4.5],
  ],
  3: [
    [0, -2.5],
    [-8.5, 6.5],
    [8.5, 6.5],
  ],
  4: [
    [-8, -2.5],
    [8, -2.5],
    [-8, 7],
    [8, 7],
  ],
  5: [
    [-9, -3],
    [9, -3],
    [0, 2],
    [-9, 8],
    [9, 8],
  ],
  6: [
    [-10, -3],
    [0, -3],
    [10, -3],
    [-10, 7.5],
    [0, 7.5],
    [10, 7.5],
  ],
  7: [
    [0, -4.5],
    [-10, 0],
    [10, 0],
    [0, 4],
    [-10, 8.5],
    [10, 8.5],
    [0, 10.5],
  ],
  8: [
    [-10, -4],
    [0, -4],
    [10, -4],
    [-10, 2.5],
    [10, 2.5],
    [-10, 9],
    [0, 9],
    [10, 9],
  ],
};

/**
 * Computes screen-aligned cluster offset rotated into board space so stacked pawns
 * always fan out cleanly regardless of board perspective rotation (0/90/180/270).
 */
export const getClusterOffset = (
  indexInGroup: number,
  groupSize: number,
  rotation: number,
): [number, number] => {
  if (groupSize <= 1) return [0, 0];
  let sx = 0;
  let sy = 0;
  const preset = CLUSTER_OFFSETS[groupSize];
  if (preset && preset[indexInGroup]) {
    [sx, sy] = preset[indexInGroup];
  } else {
    // Deterministic radial fallback for 9+ tokens on a single safe square
    const angle = (indexInGroup / Math.max(1, groupSize)) * Math.PI * 2 - Math.PI / 2;
    const radius = 11;
    sx = Math.cos(angle) * radius;
    sy = Math.sin(angle) * radius;
  }

  // Rotate screen-space offset by -rotation into board-space coordinates
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return [sy, -sx];
    case 180:
      return [-sx, -sy];
    case 270:
      return [-sy, sx];
    default:
      return [sx, sy];
  }
};

export const BOARD_BASES: Array<{ color: PlayerColor; x: number; y: number }> = [
  { color: 'red', x: 0, y: 0 },
  { color: 'green', x: 360, y: 0 },
  { color: 'blue', x: 0, y: 360 },
  { color: 'yellow', x: 360, y: 360 },
];
