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
  if (e.type === 'hatch') {
    const b = e.boundary;
    if (b.kind === 'circle') return circleArea(b.radius);
    return Math.max(0, polygonArea(b.points) - (b.holes ?? []).reduce((s, h) => s + polygonArea(h), 0));
  }
  return null;
};

/** 複数図形の面積合計(mm²)。閉じた図形のみ合算 */
export const totalArea = (entities: Entity[]): number =>
  entities.reduce((s, e) => s + (entityArea(e) ?? 0), 0);

/** 境界の同一判定用キー（点の順序・始点・向きに依存しない、0.5mm 単位） */
const boundaryKey = (e: Entity): string | null => {
  const r = (v: number) => Math.round(v * 2);
  if (e.type === 'circle') return `c:${r(e.center.x)},${r(e.center.y)},${r(e.radius)}`;
  if (e.type === 'hatch' && e.boundary.kind === 'circle') return `c:${r(e.boundary.center.x)},${r(e.boundary.center.y)},${r(e.boundary.radius)}`;
  const pts = e.type === 'hatch' && e.boundary.kind === 'polygon' ? e.boundary.points : e.type === 'polyline' && e.closed ? e.points : null;
  if (!pts) return null;
  return `p:${pts.map((p) => `${r(p.x)},${r(p.y)}`).sort().join(';')}`;
};

/**
 * 面積の重複を除いた図形（ハッチングと、その境界になっている閉じた図形を両方選んだときは1つとして数える）。
 * 数量の二重計上を防ぐ。
 */
export const dedupeAreaEntities = (entities: Entity[]): { entities: Entity[]; skipped: number } => {
  const keys = new Set(entities.filter((e) => e.type !== 'hatch').map(boundaryKey).filter((k): k is string => k !== null));
  const out = entities.filter((e) => e.type !== 'hatch' || !keys.has(boundaryKey(e) ?? ''));
  return { entities: out, skipped: entities.length - out.length };
};
