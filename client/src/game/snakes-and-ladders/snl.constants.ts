export const SNL_BOARD_SIZE = 100;
export const SNL_GRID_SIZE = 10;
export const SNL_CELL_PX = 60; // 10 * 60 = 600x600 SVG viewBox

export interface LadderDef {
  from: number;
  to: number;
}

export interface SnakeDef {
  from: number; // head (higher square)
  to: number;   // tail (lower square)
  bodyColor: string;
  bellyColor: string;
  spotColor: string;
  curveSign: 1 | -1;
}

export const SNL_LADDERS_MAP: Readonly<Record<number, number>> = {
  4: 25,
  13: 46,
  33: 49,
  42: 63,
  50: 69,
  62: 81,
  74: 92,
  85: 96,
};

export const SNL_SNAKES_MAP: Readonly<Record<number, number>> = {
  27: 5,
  40: 3,
  43: 18,
  54: 31,
  66: 45,
  76: 58,
  89: 53,
  99: 41,
};

export const SNL_LADDERS: readonly LadderDef[] = Object.entries(SNL_LADDERS_MAP).map(
  ([from, to]) => ({ from: Number(from), to }),
);

export const SNL_SNAKES: readonly SnakeDef[] = [
  { from: 27, to: 5, bodyColor: '#16a34a', bellyColor: '#86efac', spotColor: '#14532d', curveSign: 1 },
  { from: 40, to: 3, bodyColor: '#9333ea', bellyColor: '#d8b4fe', spotColor: '#581c87', curveSign: -1 },
  { from: 43, to: 18, bodyColor: '#ea580c', bellyColor: '#fdba74', spotColor: '#7c2d12', curveSign: 1 },
  { from: 54, to: 31, bodyColor: '#0284c7', bellyColor: '#7dd3fc', spotColor: '#0c4a6e', curveSign: -1 },
  { from: 66, to: 45, bodyColor: '#db2777', bellyColor: '#f9a8d4', spotColor: '#831843', curveSign: 1 },
  { from: 76, to: 58, bodyColor: '#0d9488', bellyColor: '#5eead4', spotColor: '#134e4a', curveSign: -1 },
  { from: 89, to: 53, bodyColor: '#ca8a04', bellyColor: '#fde047', spotColor: '#713f12', curveSign: 1 },
  { from: 99, to: 41, bodyColor: '#dc2626', bellyColor: '#fca5a5', spotColor: '#7f1d1d', curveSign: -1 },
];

export const SNL_SNAKE_BY_HEAD: Readonly<Record<number, SnakeDef>> = Object.fromEntries(
  SNL_SNAKES.map((s) => [s.from, s]),
);
