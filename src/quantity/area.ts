import type { Vec2 } from '../geometry/vec';
import type { Entity } from '../model/types';

/** 多角形の符号付き面積（反時計回りが正、mm²）— 座標法（靴ひも公式） */
export const signedPolygonArea = (pts: Vec2[]): number => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};

export const polygonArea = (pts: Vec2[]): number => Math.abs(signedPolygonArea(pts));

export const circleArea = (radius: number): number => Math.PI * radius * radius;

/** 閉じた図形か（面積計算の対象か） */
export const isClosedEntity = (e: Entity): boolean =>
  e.type === 'circle' || e.type === 'hatch' || (e.type === 'polyline' && e.closed && e.points.length >= 3);

/** 図形の面積(mm²)。閉じていない図形は null */
export const entityArea = (e: Entity): number | null => {
  if (e.type === 'circle') return circleArea(e.radius);
  if (e.type === 'polyline' && e.closed && e.points.length >= 3) return polygonArea(e.points);
  if (e.type === 'hatch') return e.boundary.kind === 'circle' ? circleArea(e.boundary.radius) : polygonArea(e.boundary.points);
  return null;
};

/** 複数図形の面積合計(mm²)。閉じた図形のみ合算 */
export const totalArea = (entities: Entity[]): number =>
  entities.reduce((s, e) => s + (entityArea(e) ?? 0), 0);
