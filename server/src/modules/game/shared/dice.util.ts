import { randomInt } from 'node:crypto';

export const rollSecureDice = (): number => randomInt(1, 7);
