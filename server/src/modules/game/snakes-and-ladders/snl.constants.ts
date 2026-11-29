export const SNL_BOARD_SIZE = 100;
export const SNL_GRID_SIZE = 10;

export const SNL_LADDERS: Readonly<Record<number, number>> = {
  4: 25,
  13: 46,
  33: 49,
  42: 63,
  50: 69,
  62: 81,
  74: 92,
  85: 96,
};

export const SNL_SNAKES: Readonly<Record<number, number>> = {
  27: 5,
  40: 3,
  43: 18,
  54: 31,
  66: 45,
  76: 58,
  89: 53,
  99: 41,
};

export interface SnlConfig {
  boardSize: number;
  ladders: Readonly<Record<number, number>>;
  snakes: Readonly<Record<number, number>>;
  extraTurnOnSix: boolean;
  threeSixesForfeit: boolean;
  turnTimeoutSeconds: number;
  maxConsecutiveTimeouts: number;
}

export const DEFAULT_SNL_CONFIG: SnlConfig = {
  boardSize: SNL_BOARD_SIZE,
  ladders: SNL_LADDERS,
  snakes: SNL_SNAKES,
  extraTurnOnSix: true,
  threeSixesForfeit: true,
  turnTimeoutSeconds: 30,
  maxConsecutiveTimeouts: 3,
};
