import type { Vec2 } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import { bboxInside } from '../geometry/measure';
import { distanceToEntity, entityBBox, entityCrossesBox } from '../model/entityGeometry';
import type { Entity, EntityId } from '../model/types';
import { entitiesIn } from '../model/spatialIndex';

/** クリック位置に最も近い図形（tolerance mm 以内） */
export const pickEntity = (entities: Entity[], p: Vec2, tolerance: number): Entity | null => {
  let best: Entity | null = null;
  let bestD = tolerance;
  for (const e of entitiesIn(entities, { minX: p.x - tolerance, minY: p.y - tolerance, maxX: p.x + tolerance, maxY: p.y + tolerance })) {
    const d = distanceToEntity(e, p);
    if (d <= bestD) { bestD = d; best = e; }
  }
  return best;
};

/**
 * 範囲選択。
 * - 左→右（窓選択）：範囲内に完全に含まれる図形
 * - 右→左（交差選択）：範囲に一部でも掛かる図形
 */
export const boxSelect = (entities: Entity[], a: Vec2, b: Vec2): EntityId[] => {
  const crossing = b.x < a.x;
  const box: BBox = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
  return entitiesIn(entities, box)
    .filter((e) => {
      const bb = entityBBox(e);
      if (!bb) return false;
      return crossing ? bboxInside(bb, box) || entityCrossesBox(e, box) : bboxInside(bb, box);
    })
    .map((e) => e.id);
};
