import type { Vec2 } from '../geometry/vec';
import { add, distance, midpoint, sub, fromPolar, ccwSweep, angleOf } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import type { Primitive } from '../geometry/intersect';
import {
  arcFrom3Points, arcMidAngle, arcPoint, bboxOfPoints, distancePointToArc, distancePointToSegment, segmentIntersectsBox,
} from '../geometry/measure';
import { computeDimension, computeRadialDimension } from '../geometry/dimension';
import { rotatePoint } from '../geometry/transform';
import type { Curve } from '../geometry/curve';
import type { Entity, EntityDraft, HatchBoundary } from './types';

/** 図形の形状に関する共通処理（描画・スナップ・選択・編集から利用） */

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

/** 交点計算・選択判定に使う基本要素へ分解（寸法・文字・ハッチングは対象外） */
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
    default:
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
    case 'hatch':
      return e.boundary.kind === 'polygon'
        ? e.boundary.points.map((p) => ({ kind: 'endpoint' as const, point: p }))
        : [{ kind: 'center', point: e.boundary.center }];
    default:
      return [];
  }
};

export const pointInPolygon = (p: Vec2, pts: Vec2[]): boolean => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

export const pointInBoundary = (p: Vec2, b: HatchBoundary): boolean =>
  b.kind === 'circle' ? distance(p, b.center) <= b.radius : pointInPolygon(p, b.points) && !(b.holes ?? []).some((h) => pointInPolygon(p, h));

/** 閉じた図形の境界（ハッチング・面積用）。閉じていなければ null */
export const closedBoundaryOf = (e: Entity): HatchBoundary | null => {
  if (e.type === 'circle') return { kind: 'circle', center: e.center, radius: e.radius };
  if (e.type === 'polyline' && e.closed && e.points.length >= 3) return { kind: 'polygon', points: e.points };
  if (e.type === 'hatch') return e.boundary;
  return null;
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
      const g = computeDimension(e.p1, e.p2, e.offset, 0, 0, e.orientation);
      return Math.min(
        distancePointToSegment(p, g.dimStart, g.dimEnd),
        distancePointToSegment(p, g.ext1[0], g.ext1[1]),
        distancePointToSegment(p, g.ext2[0], g.ext2[1]),
      );
    }
    case 'angularDim':
      return Math.min(
        distancePointToArc(p, { center: e.center, radius: e.radius, startAngle: e.startAngle, endAngle: e.endAngle }),
        distancePointToSegment(p, e.center, arcPoint({ center: e.center, radius: e.radius, startAngle: 0, endAngle: 0 }, e.startAngle)),
        distancePointToSegment(p, e.center, arcPoint({ center: e.center, radius: e.radius, startAngle: 0, endAngle: 0 }, e.endAngle)),
      );
    case 'radialDim': {
      const g = computeRadialDimension(e.center, e.radius, e.angle, e.diameter);
      return distancePointToSegment(p, g.tail, g.tip);
    }
    case 'hatch': {
      if (pointInBoundary(p, e.boundary)) return 0;
      if (e.boundary.kind === 'circle') return Math.abs(distance(p, e.boundary.center) - e.boundary.radius);
      return Math.min(...polylineSegments(e.boundary.points, true).map(([a, b]) => distancePointToSegment(p, a, b)));
    }
  }
};

/** 文字の概略幅（全角1.0、半角0.6 × 高さ） */
export const estimateTextWidth = (text: string, height: number): number => {
  let w = 0;
  for (const ch of text) w += /[\u0000-ÿ]/.test(ch) ? 0.6 : 1.0;
  return w * height;
};

const arcBBoxPoints = (center: Vec2, radius: number, startAngle: number, endAngle: number): Vec2[] => {
  const pts = [add(center, fromPolar(radius, startAngle)), add(center, fromPolar(radius, endAngle))];
  const sweep = ccwSweep(startAngle, endAngle);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const rel = (((a - startAngle) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (rel <= sweep) pts.push(add(center, fromPolar(radius, a)));
  }
  return pts;
};

export const entityBBox = (e: Entity | EntityDraft): BBox | null => {
  switch (e.type) {
    case 'line':
      return bboxOfPoints([e.p1, e.p2]);
    case 'polyline':
      return bboxOfPoints(e.points);
    case 'circle':
      return { minX: e.center.x - e.radius, minY: e.center.y - e.radius, maxX: e.center.x + e.radius, maxY: e.center.y + e.radius };
    case 'arc':
      return bboxOfPoints(arcBBoxPoints(e.center, e.radius, e.startAngle, e.endAngle));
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
      const g = computeDimension(e.p1, e.p2, e.offset, 0, 0, e.orientation);
      return bboxOfPoints([e.p1, e.p2, g.dimStart, g.dimEnd]);
    }
    case 'angularDim':
      return bboxOfPoints([e.center, ...arcBBoxPoints(e.center, e.radius, e.startAngle, e.endAngle)]);
    case 'radialDim': {
      const g = computeRadialDimension(e.center, e.radius, e.angle, e.diameter);
      return bboxOfPoints([g.tail, g.tip]);
    }
    case 'hatch':
      return e.boundary.kind === 'circle'
        ? { minX: e.boundary.center.x - e.boundary.radius, minY: e.boundary.center.y - e.boundary.radius, maxX: e.boundary.center.x + e.boundary.radius, maxY: e.boundary.center.y + e.boundary.radius }
        : bboxOfPoints(e.boundary.points);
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
      const sweep = p.kind === 'circle' ? 2 * Math.PI : ccwSweep(s, p.arc.endAngle);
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

/** 点の座標変換を全ての図形に適用する共通関数 */
const mapPoints = <E extends Entity | EntityDraft>(e: E, f: (p: Vec2) => Vec2, angleDelta: number): E => {
  const x = e as Entity;
  switch (x.type) {
    case 'line':
      return { ...e, p1: f(x.p1), p2: f(x.p2) };
    case 'polyline':
      return { ...e, points: x.points.map(f) };
    case 'circle':
      return { ...e, center: f(x.center) };
    case 'arc':
      return { ...e, center: f(x.center), startAngle: x.startAngle + angleDelta, endAngle: x.endAngle + angleDelta };
    case 'text':
      return { ...e, position: f(x.position), rotation: x.rotation + angleDelta };
    case 'dimension': {
      // 水平・垂直寸法を回転すると方向の意味が変わるため、回転時は平行寸法に変換する
      if (angleDelta !== 0 && x.orientation && x.orientation !== 'aligned') {
        const g = computeDimension(x.p1, x.p2, x.offset, 0, 0, x.orientation);
        const p1 = f(g.dimStart);
        const p2 = f(g.dimEnd);
        return { ...e, p1, p2, offset: 0, orientation: 'aligned' };
      }
      return { ...e, p1: f(x.p1), p2: f(x.p2) };
    }
    case 'angularDim':
      return { ...e, center: f(x.center), startAngle: x.startAngle + angleDelta, endAngle: x.endAngle + angleDelta };
    case 'radialDim':
      return { ...e, center: f(x.center), angle: x.angle + angleDelta };
    case 'hatch':
      return {
        ...e,
        angle: x.angle + angleDelta,
        boundary: x.boundary.kind === 'circle'
          ? { ...x.boundary, center: f(x.boundary.center) }
          : { kind: 'polygon', points: x.boundary.points.map(f) },
      };
  }
};

/** 図形を平行移動した新しい図形を返す */
export const translateEntity = <E extends Entity | EntityDraft>(e: E, d: Vec2): E => mapPoints(e, (p) => add(p, d), 0);

/** 図形を center 周りに angle 回転した新しい図形を返す */
export const rotateEntity = <E extends Entity | EntityDraft>(e: E, center: Vec2, angle: number): E =>
  mapPoints(e, (p) => rotatePoint(p, center, angle), angle);

export const vectorBetween = (from: Vec2, to: Vec2): Vec2 => sub(to, from);

/** トリム・延長の対象にできる曲線へ変換 */
export const entityToCurve = (e: Entity): Curve | null => {
  switch (e.type) {
    case 'line':
      return { kind: 'poly', pts: [e.p1, e.p2], closed: false };
    case 'polyline':
      return { kind: 'poly', pts: e.points, closed: e.closed };
    case 'circle':
      return { kind: 'arc', center: e.center, r: e.radius, start: 0, sweep: Math.PI * 2, closed: true };
    case 'arc':
      return { kind: 'arc', center: e.center, r: e.radius, start: e.startAngle, sweep: ccwSweep(e.startAngle, e.endAngle), closed: false };
    default:
      return null;
  }
};

/** 曲線を図形へ戻す（元が直線なら直線、それ以外は連続線・円弧） */
export const curveToDraft = (c: Curve, original: Entity): EntityDraft => {
  if (c.kind === 'arc') {
    if (c.closed) return { type: 'circle', center: c.center, radius: c.r };
    return { type: 'arc', center: c.center, radius: c.r, startAngle: c.start, endAngle: c.start + c.sweep };
  }
  if (original.type === 'line' && c.pts.length === 2) return { type: 'line', p1: c.pts[0], p2: c.pts[1] };
  return { type: 'polyline', points: c.pts, closed: c.closed, shape: 'polyline' };
};

/** グリップ（選択時に表示される編集点） */
export const gripPoints = (e: Entity): Vec2[] => {
  switch (e.type) {
    case 'line':
      return [e.p1, e.p2, midpoint(e.p1, e.p2)];
    case 'polyline':
      return [...e.points, ...polylineSegments(e.points, e.closed).map(([a, b]) => midpoint(a, b))];
    case 'circle':
      return [e.center, ...[0, 1, 2, 3].map((k) => add(e.center, fromPolar(e.radius, (k * Math.PI) / 2)))];
    case 'arc':
      return [arcPoint(e, e.startAngle), arcPoint(e, e.endAngle), arcPoint(e, arcMidAngle(e)), e.center];
    case 'text':
      return [e.position];
    case 'dimension': {
      const g = computeDimension(e.p1, e.p2, e.offset, 0, 0, e.orientation);
      return [e.p1, e.p2, midpoint(g.dimStart, g.dimEnd)];
    }
    case 'angularDim':
      return [e.center, add(e.center, fromPolar(e.radius, e.startAngle + ccwSweep(e.startAngle, e.endAngle) / 2))];
    case 'radialDim':
      return [e.center, computeRadialDimension(e.center, e.radius, e.angle, e.diameter).tip];
    case 'hatch':
      return e.boundary.kind === 'polygon' ? e.boundary.points : [e.boundary.center];
  }
};

/** グリップ index を点 to へ動かした図形（動かせない場合は元の図形） */
export const moveGrip = (e: Entity, index: number, to: Vec2): Entity => {
  const grips = gripPoints(e);
  const from = grips[index];
  if (!from) return e;
  const d = sub(to, from);
  switch (e.type) {
    case 'line':
      if (index === 0) return { ...e, p1: to };
      if (index === 1) return { ...e, p2: to };
      return translateEntity(e, d);
    case 'polyline': {
      const n = e.points.length;
      if (index < n) return { ...e, points: e.points.map((p, i) => (i === index ? to : p)) };
      // 辺の中点：その辺の両端を一緒に動かす
      const k = index - n;
      return { ...e, points: e.points.map((p, i) => (i === k || i === (k + 1) % n ? add(p, d) : p)) };
    }
    case 'circle':
      if (index === 0) return translateEntity(e, d);
      return { ...e, radius: Math.max(distance(e.center, to), 1e-6) };
    case 'arc': {
      if (index === 3) return translateEntity(e, d);
      const pts = [arcPoint(e, e.startAngle), arcPoint(e, e.endAngle), arcPoint(e, arcMidAngle(e))];
      pts[index] = to;
      const a = arcFrom3Points(pts[0], pts[2], pts[1]);
      return a ? { ...e, ...a } : e;
    }
    case 'text':
      return { ...e, position: to };
    case 'dimension': {
      if (index === 0) return { ...e, p1: to };
      if (index === 1) return { ...e, p2: to };
      const o = e.orientation ?? 'aligned';
      if (o === 'horizontal') return { ...e, offset: to.y - e.p1.y };
      if (o === 'vertical') return { ...e, offset: to.x - e.p1.x };
      const dir = sub(e.p2, e.p1);
      const len = Math.hypot(dir.x, dir.y) || 1;
      return { ...e, offset: (dir.x * (to.y - e.p1.y) - dir.y * (to.x - e.p1.x)) / len };
    }
    case 'angularDim':
      if (index === 0) return translateEntity(e, d);
      return { ...e, radius: Math.max(distance(e.center, to), 1e-6) };
    case 'radialDim':
      if (index === 0) return translateEntity(e, d);
      return { ...e, angle: angleOf(sub(to, e.center)) };
    case 'hatch':
      if (e.boundary.kind === 'circle') return translateEntity(e, d);
      return { ...e, boundary: { kind: 'polygon', points: e.boundary.points.map((p, i) => (i === index ? to : p)) } };
  }
};

/** 図形を base を中心に f 倍した新しい図形を返す（長さを持つ値もすべて f 倍） */
export const scaleEntity = <E extends Entity | EntityDraft>(e: E, base: Vec2, f: number): E => {
  const sp = (p: Vec2): Vec2 => ({ x: base.x + (p.x - base.x) * f, y: base.y + (p.y - base.y) * f });
  const m = mapPoints(e, sp, 0) as Entity;
  switch (m.type) {
    case 'circle':
    case 'arc':
      return { ...m, radius: m.radius * f } as E;
    case 'text':
      return { ...m, height: m.height * f } as E;
    case 'dimension':
      return { ...m, offset: m.offset * f, ...(m.textHeight ? { textHeight: m.textHeight * f } : {}) } as E;
    case 'angularDim':
      return { ...m, radius: m.radius * f } as E;
    case 'radialDim':
      return { ...m, radius: m.radius * f } as E;
    case 'hatch':
      return (m.boundary.kind === 'circle' ? { ...m, boundary: { ...m.boundary, radius: m.boundary.radius * f } } : m) as E;
    default:
      return m as E;
  }
};
