export const DESIGN_WIDTH = 1624;
export const DESIGN_HEIGHT = 750;

export interface Vector {
  x: number;
  y: number;
}

export interface WorldSize {
  width: number;
  height: number;
}

// The horizontal bearing and downward viewing angle are both 45 degrees.
export const FLOOR_X = Math.SQRT1_2;
export const FLOOR_Y = 0.5;

export function screenToWorld({ x, y }: Vector): Vector {
  const distance = Math.hypot(x, y);
  if (distance === 0) return { x: 0, y: 0 };

  const lateral = x / FLOOR_X;
  const downhill = y / FLOOR_Y;
  const worldX = downhill + lateral;
  const worldY = downhill - lateral;
  const length = Math.hypot(worldX, worldY);
  return { x: worldX / length * distance, y: worldY / length * distance };
}
