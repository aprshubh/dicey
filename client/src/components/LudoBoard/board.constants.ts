import type { PlayerColor } from '../../types.js';

export const COLOR_PALETTE: Record<
  PlayerColor,
  {
    main: string;
    dark: string;
    light: string;
    tint: string;
    label: string;
  }
> = {
  red: {
    main: '#ff5c6c',
    dark: '#d93648',
    light: '#ff8a96',
    tint: '#ffe8eb',
    label: 'Coral Red',
  },
  green: {
    main: '#2ec971',
    dark: '#1b9a52',
    light: '#64e39b',
    tint: '#e1faec',
    label: 'Mint Green',
  },
  yellow: {
    main: '#ffc933',
    dark: '#d99e00',
    light: '#ffdf75',
    tint: '#fff7d6',
    label: 'Sun Yellow',
  },
  blue: {
    main: '#22a7f2',
    dark: '#007acc',
    light: '#5cc4ff',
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
    [-7, -4],
    [7, 4],
  ],
  3: [
    [0, -7],
    [-7.5, 5.5],
    [7.5, 5.5],
  ],
  4: [
    [-6.5, -6.5],
    [6.5, -6.5],
    [-6.5, 6.5],
    [6.5, 6.5],
  ],
};

export const BOARD_BASES: Array<{ color: PlayerColor; x: number; y: number }> = [
  { color: 'red', x: 0, y: 0 },
  { color: 'green', x: 360, y: 0 },
  { color: 'blue', x: 0, y: 360 },
  { color: 'yellow', x: 360, y: 360 },
];
