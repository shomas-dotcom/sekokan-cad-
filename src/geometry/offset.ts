import type { Vec2 } from './vec';
import { add, cross, normalize, perp, scale, sub, EPS } from './vec';

/** 直線（無限）同士の交点 */
const lineLine = (a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null => {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < EPS) return null;
  const t = cross(sub(c, a), s) / den;
  return add(a, scale(r, t));
};

/**
 * 折れ線のオフセット（左側が正）。角は延長して交わらせる（マイター）。
 */
export const offsetPolyline = (pts: Vec2[], closed: boolean, dist: number): Vec2[] => {
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  const segs: [Vec2, Vec2][] = [];
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const nrm = scale(perp(normalize(sub(b, a))), dist);
    segs.push([add(a, nrm), add(b, nrm)]);
  }
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = closed ? segs[(i - 1 + segCount) % segCount] : segs[i - 1];
    const next = closed ? segs[i % segCount] : segs[i];
    if (!prev) { out.push(next[0]); continue; }
    if (!next) { out.push(prev[1]); continue; }
    out.push(lineLine(prev[0], prev[1], next[0], next[1]) ?? next[0]);
  }
  return out;
};
