import type { Vec2 } from '../geometry/vec';
import { add, distance, midpoint, sub, fromPolar } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import type { Primitive } from '../geometry/intersect';
import {
  arcMidAngle, arcPoint, bboxOfPoints, distancePointToArc, distancePointToSegment, segmentIntersectsBox,
} from '../geometry/measure';
import { computeDimension } from '../geometry/dimension';
import type { Entity } from './types';

/** 図形の形状に関する共通処理（描画・スナップ・選択から利用） */

export type SnapKind = 'endpoint' | 'midpoint' | 'center' | 'intersection';

export interface SnapCandidate {
  kind: SnapKind;
  point: Vec2;
}

/** 連続線の線分列 */
export const polylineSegments = (points: Vec2[], closed: boolean): [Vec2, Vec2][] => {
  const segs: [Vec2, Vec2][] = [];
  for (let i = 0; i + 1 < points.length; i++) segs.push([points[i], points[i + 1]]);
  if (closed && points.length > 2) segs.push([points[points.length - 1], points[0]]);
  return segs;
};

/** 交点計算・選択判定に使う基本要素へ分解 */
export const toPrimitives = (e: Entity): Primitive[] => {
  switch (e.type) {
    case 'line':
      return [{ kind: 'segment', a: e.p1, b: e.p2 }];
    case 'polyline':
      return polylineSegments(e.points, e.closed).map(([a, b]) => ({ kind: 'segment', a, b }));
    case 'circle':
      return [{ kind: 'circle', center: e.center, radius: e.radius }];
    case 'arc':
      return [{ kind: 'arc', arc: e }];
    case 'text':
    case 'dimension':
      return [];
  }
};

/** スナップ候補点（交点を除く） */
export const snapCandidates = (e: Entity): SnapCandidate[] => {
  switch (e.type) {
    case 'line':
      return [
        { kind: 'endpoint', point: e.p1 },
        { kind: 'endpoint', point: e.p2 },
        { kind: 'midpoint', point: midpoint(e.p1, e.p2) },
      ];
    case 'polyline': {
      const res: SnapCandidate[] = e.points.map((p) => ({ kind: 'endpoint' as const, point: p }));
      for (const [a, b] of polylineSegments(e.points, e.closed)) res.push({ kind: 'midpoint', point: midpoint(a, b) });
      return res;
    }
    case 'circle':
      return [{ kind: 'center', point: e.center }];
    case 'arc':
      return [
        { kind: 'endpoint', point: arcPoint(e, e.startAngle) },
        { kind: 'endpoint', point: arcPoint(e, e.endAngle) },
        { kind: 'midpoint', point: arcPoint(e, arcMidAngle(e)) },
        { kind: 'center', point: e.center },
      ];
    case 'text':
      return [{ kind: 'endpoint', point: e.position }];
    case 'dimension':
      return [];
  }
};

/** 点から図形までの距離（選択判定用、mm） */
export const distanceToEntity = (e: Entity, p: Vec2): number => {
  switch (e.type) {
    case 'line':
      return distancePointToSegment(p, e.p1, e.p2);
    case 'polyline':
      return Math.min(...polylineSegments(e.points, e.closed).map(([a, b]) => distancePointToSegment(p, a, b)), Infinity);
    case 'circle':
      return Math.abs(distance(p, e.center) - e.radius);
    case 'arc':
      return distancePointToArc(p, e);
    case 'text': {
      const b = entityBBox(e);
      if (!b) return Infinity;
      const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
      const dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
      return Math.hypot(dx, dy);
    }
    case 'dimension': {
      const g = computeDimension(e.p1, e.p2, e.offset);
      return Math.min(
        distancePointToSegment(p, g.dimStart, g.dimEnd),
        distancePointToSegment(p, g.ext1[0], g.ext1[1]),
        distancePointToSegment(p, g.ext2[0], g.ext2[1]),
      );
    }
  }
};

/** 文字の概略幅（全角1.0、半角0.6 × 高さ） */
export const estimateTextWidth = (text: string, height: number): number => {
  let w = 0;
  for (const ch of text) w += /[\u0000-ÿ]/.test(ch) ? 0.6 : 1.0;
  return w * height;
};

export const entityBBox = (e: Entity): BBox | null => {
  switch (e.type) {
    case 'line':
      return bboxOfPoints([e.p1, e.p2]);
    case 'polyline':
      return bboxOfPoints(e.points);
    case 'circle':
      return { minX: e.center.x - e.radius, minY: e.center.y - e.radius, maxX: e.center.x + e.radius, maxY: e.center.y + e.radius };
    case 'arc': {
      const pts = [arcPoint(e, e.startAngle), arcPoint(e, e.endAngle)];
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const rel = (((a - e.startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const sweep = ((((e.endAngle - e.startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) || 2 * Math.PI;
        if (rel <= sweep) pts.push(add(e.center, fromPolar(e.radius, a)));
      }
      return bboxOfPoints(pts);
    }
    case 'text': {
      const w = estimateTextWidth(e.text, e.height);
      const corners = [
        { x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: e.height }, { x: 0, y: e.height },
      ].map((c) => ({
        x: e.position.x + c.x * Math.cos(e.rotation) - c.y * Math.sin(e.rotation),
        y: e.position.y + c.x * Math.sin(e.rotation) + c.y * Math.cos(e.rotation),
      }));
      return bboxOfPoints(corners);
    }
    case 'dimension': {
      const g = computeDimension(e.p1, e.p2, e.offset);
      return bboxOfPoints([e.p1, e.p2, g.dimStart, g.dimEnd]);
    }
  }
};

/** 交差選択（右→左の窓）用：図形が矩形と交わるか */
export const entityCrossesBox = (e: Entity, box: BBox): boolean => {
  const prims = toPrimitives(e);
  if (prims.length === 0) {
    const b = entityBBox(e);
    return !!b && b.minX <= box.maxX && b.maxX >= box.minX && b.minY <= box.maxY && b.maxY >= box.minY;
  }
  for (const p of prims) {
    if (p.kind === 'segment' && segmentIntersectsBox(p.a, p.b, box)) return true;
    if (p.kind !== 'segment') {
      // 円・円弧は折れ線近似で判定
      const c = p.kind === 'circle' ? p.center : p.arc.center;
      const r = p.kind === 'circle' ? p.radius : p.arc.radius;
      const s = p.kind === 'circle' ? 0 : p.arc.startAngle;
      const sweep = p.kind === 'circle' ? 2 * Math.PI : ((((p.arc.endAngle - s) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) || 2 * Math.PI;
      const n = 64;
      for (let i = 0; i < n; i++) {
        const a = add(c, fromPolar(r, s + (sweep * i) / n));
        const b = add(c, fromPolar(r, s + (sweep * (i + 1)) / n));
        if (segmentIntersectsBox(a, b, box)) return true;
      }
    }
  }
  return false;
};

/** 図形を平行移動した新しい図形を返す */
export const translateEntity = <E extends Entity>(e: E, d: Vec2): E => {
  const m = (p: Vec2) => add(p, d);
  switch (e.type) {
    case 'line':
      return { ...e, p1: m(e.p1), p2: m(e.p2) };
    case 'polyline':
      return { ...e, points: e.points.map(m) };
    case 'circle':
    case 'arc':
      return { ...e, center: m(e.center) };
    case 'text':
      return { ...e, position: m(e.position) };
    case 'dimension':
      return { ...e, p1: m(e.p1), p2: m(e.p2) };
  }
  return e;
};

export const vectorBetween = (from: Vec2, to: Vec2): Vec2 => sub(to, from);
