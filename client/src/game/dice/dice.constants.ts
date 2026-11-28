export interface CubeAngles {
  x: number;
  y: number;
  z: number;
}

export const PIP_COORDS: Record<number, Array<[number, number]>> = {
  1: [[32, 32]],
  2: [
    [18, 18],
    [46, 46],
  ],
  3: [
    [18, 18],
    [32, 32],
    [46, 46],
  ],
  4: [
    [18, 18],
    [46, 18],
    [18, 46],
    [46, 46],
  ],
  5: [
    [18, 18],
    [46, 18],
    [32, 32],
    [18, 46],
    [46, 46],
  ],
  6: [
    [18, 16],
    [46, 16],
    [18, 32],
    [46, 32],
    [18, 48],
    [46, 48],
  ],
};

/** Exact cube rotations (rotateX, rotateY) that bring each face cleanly upright to the front. */
export const FACE_ANGLES: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

export const FACES = [1, 2, 3, 4, 5, 6] as const;

/**
 * Computes the next cumulative rotation angle that spins `extraTurns` full revolutions
 * in `dir` (+1 or -1) and lands mathematically exact on `targetBase (mod 360)`.
 */
export function nextSpinAngle(
  current: number,
  targetBase: number,
  extraTurns: number,
  dir: 1 | -1 = 1,
): number {
  const currentMod = ((current % 360) + 360) % 360;
  const targetMod = ((targetBase % 360) + 360) % 360;
  let delta = targetMod - currentMod;
  if (dir === 1) {
    if (delta <= 0) delta += 360;
    return current + delta + 360 * extraTurns;
  }
  if (delta >= 0) delta -= 360;
  return current + delta - 360 * extraTurns;
}
