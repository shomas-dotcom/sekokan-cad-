import type { Vec2 } from './vec';
import { add, sub } from './vec';

/** 点 p を center 周りに angle（ラジアン、反時計回り）回転 */
export const rotatePoint = (p: Vec2, center: Vec2, angle: number): Vec2 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = sub(p, center);
  return add(center, { x: d.x * c - d.y * s, y: d.x * s + d.y * c });
};
