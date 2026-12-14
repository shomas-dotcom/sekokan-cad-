import type { Vec2 } from './vec';
import type { BBox } from './viewport';

/**
 * 矩形範囲を覆う平行線群（angle 方向、spacing 間隔）。境界での切り抜きは描画側で行う。
 * 線が maxLines を超える場合は間隔を広げる（表示専用）。
 */
export const hatchLines = (box: BBox, angle: number, spacing: number, maxLines = 2000): [Vec2, Vec2][] => {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const half = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 + spacing;
  let sp = spacing;
  if ((half * 2) / sp > maxLines) sp = (half * 2) / maxLines;
  const d = { x: Math.cos(angle), y: Math.sin(angle) };
  const n = { x: -d.y, y: d.x };
  const res: [Vec2, Vec2][] = [];
  for (let t = -half; t <= half; t += sp) {
    const o = { x: cx + n.x * t, y: cy + n.y * t };
    res.push([{ x: o.x - d.x * half, y: o.y - d.y * half }, { x: o.x + d.x * half, y: o.y + d.y * half }]);
  }
  return res;
};

/** 点模様（砂利・砕石）用の格子点 */
export const hatchDots = (box: BBox, spacing: number, maxDots = 6000): Vec2[] => {
  let sp = spacing;
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  if ((w / sp) * (h / sp) > maxDots) sp = Math.sqrt((w * h) / maxDots);
  const res: Vec2[] = [];
  let row = 0;
  for (let y = box.minY + sp / 2; y <= box.maxY; y += sp, row++) {
    for (let x = box.minX + (row % 2 ? sp : sp / 2); x <= box.maxX; x += sp) res.push({ x, y });
  }
  return res;
};

/** 線分を多角形の内側部分だけに切り取る（偶奇規則） */
export const clipSegmentToPolygon = (a: Vec2, b: Vec2, poly: Vec2[]): [Vec2, Vec2][] => clipSegmentToRings(a, b, [poly]);

/** 線分を複数の輪（外周＋中抜き）の内側部分だけに切り取る（偶奇規則） */
export const clipSegmentToRings = (a: Vec2, b: Vec2, rings: Vec2[][]): [Vec2, Vec2][] => {
  const ts: number[] = [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const poly of rings) for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den;
    const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u < 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const res: [Vec2, Vec2][] = [];
  const at = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t });
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 1e-12) res.push([at(ts[i]), at(ts[i + 1])]);
  return res;
};

/** 線分を円の内側部分だけに切り取る */
export const clipSegmentToCircle = (a: Vec2, b: Vec2, c: Vec2, r: number): [Vec2, Vec2][] => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - c.x;
  const fy = a.y - c.y;
  const A = dx * dx + dy * dy;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = B * B - 4 * A * C;
  if (A < 1e-12 || disc <= 0) return [];
  const s = Math.sqrt(disc);
  const t1 = Math.max(0, (-B - s) / (2 * A));
  const t2 = Math.min(1, (-B + s) / (2 * A));
  if (t2 <= t1) return [];
  return [[{ x: a.x + dx * t1, y: a.y + dy * t1 }, { x: a.x + dx * t2, y: a.y + dy * t2 }]];
};
