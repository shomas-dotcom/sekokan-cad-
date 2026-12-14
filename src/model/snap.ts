import type { Vec2 } from '../geometry/vec';
import { distance } from '../geometry/vec';
import { intersectPrimitives } from '../geometry/intersect';
import type { Entity } from './types';
import type { SnapCandidate, SnapKind } from './entityGeometry';
import { distanceToEntity, snapCandidates, toPrimitives } from './entityGeometry';
import { entitiesIn } from './spatialIndex';

export type SnapSettings = Record<SnapKind, boolean>;

export const DEFAULT_SNAP: SnapSettings = { endpoint: true, midpoint: true, center: true, intersection: true };

export const SNAP_LABELS: Record<SnapKind, string> = {
  endpoint: '端点',
  midpoint: '中点',
  center: '中心',
  intersection: '交点',
};

/** 同距離のときの優先度（小さいほど優先） */
const PRIORITY: Record<SnapKind, number> = { endpoint: 0, intersection: 1, center: 2, midpoint: 3 };

/**
 * カーソル付近のスナップ点を探す。
 * @param tolerance 吸着距離(mm)。画面上のピクセル数を図面距離に換算して渡す
 */
export const findSnap = (
  entities: Entity[],
  cursor: Vec2,
  tolerance: number,
  settings: SnapSettings = DEFAULT_SNAP,
): SnapCandidate | null => {
  // 外接矩形がカーソル±吸着距離と重なる図形だけを調べる（空間索引。円の中心も外接矩形の内側にある）
  const near = entitiesIn(entities, { minX: cursor.x - tolerance, minY: cursor.y - tolerance, maxX: cursor.x + tolerance, maxY: cursor.y + tolerance });
  const cands: SnapCandidate[] = [];
  for (const e of near) for (const c of snapCandidates(e)) if (settings[c.kind]) cands.push(c);
  if (settings.intersection) {
    // 吸着距離内の交点は、カーソルから吸着距離内を通る2図形の交点に限られる
    const onCursor = near.filter((e) => distanceToEntity(e, cursor) <= tolerance).slice(0, 200);
    const prims = onCursor.map(toPrimitives);
    for (let i = 0; i < onCursor.length; i++) {
      // 同一図形内（連続線の隣接しない辺同士など）
      const pi = prims[i];
      for (let a = 0; a < pi.length; a++) for (let b = a + 2; b < pi.length; b++) {
        for (const pt of intersectPrimitives(pi[a], pi[b])) cands.push({ kind: 'intersection', point: pt });
      }
      for (let j = i + 1; j < onCursor.length; j++) {
        for (const p of pi) for (const q of prims[j]) {
          for (const pt of intersectPrimitives(p, q)) cands.push({ kind: 'intersection', point: pt });
        }
      }
    }
  }
  let best: SnapCandidate | null = null;
  let bestD = Infinity;
  for (const c of cands) {
    const d = distance(c.point, cursor);
    if (d > tolerance) continue;
    const score = d + PRIORITY[c.kind] * tolerance * 0.05;
    if (score < bestD) { bestD = score; best = c; }
  }
  return best;
};

/** 水平・垂直固定（直交モード）：base からの方向を水平または垂直に限定 */
export const applyOrtho = (base: Vec2, p: Vec2): Vec2 =>
  Math.abs(p.x - base.x) >= Math.abs(p.y - base.y) ? { x: p.x, y: base.y } : { x: base.x, y: p.y };
