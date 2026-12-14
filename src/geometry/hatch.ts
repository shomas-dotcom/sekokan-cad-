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
