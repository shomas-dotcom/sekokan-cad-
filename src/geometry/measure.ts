import type { Vec2 } from './vec';
import { EPS, angleOf, angleInArc, ccwSweep, cross, distance, dot, fromPolar, add, sub } from './vec';
import type { BBox } from './viewport';

/** 点 p と線分 ab の最短距離 */
export const distancePointToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  if (len2 < EPS) return distance(p, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2));
  return distance(p, { x: a.x + ab.x * t, y: a.y + ab.y * t });
};

/** 3点を通る円。3点が一直線上なら null */
export const circleFrom3Points = (a: Vec2, b: Vec2, c: Vec2): { center: Vec2; radius: number } | null => {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < EPS) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const center = {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
  return { center, radius: distance(center, a) };
};

export interface ArcDef {
  center: Vec2;
  radius: number;
  /** 開始角（ラジアン、反時計回り） */
  startAngle: number;
  /** 終了角（ラジアン、反時計回り） */
  endAngle: number;
}

/** 始点・通過点・終点の3点から円弧（常に反時計回りで表現） */
export const arcFrom3Points = (start: Vec2, through: Vec2, end: Vec2): ArcDef | null => {
  const c = circleFrom3Points(start, through, end);
  if (!c) return null;
  const s = angleOf(sub(start, c.center));
  const m = angleOf(sub(through, c.center));
  const e = angleOf(sub(end, c.center));
  // 通過点が start→end の反時計回り範囲にあれば反時計回り、無ければ逆向き
  if (angleInArc(m, s, e)) return { center: c.center, radius: c.radius, startAngle: s, endAngle: e };
  return { center: c.center, radius: c.radius, startAngle: e, endAngle: s };
};

export const arcPoint = (arc: ArcDef, angle: number): Vec2 => add(arc.center, fromPolar(arc.radius, angle));
export const arcSweep = (arc: ArcDef): number => ccwSweep(arc.startAngle, arc.endAngle);
export const arcMidAngle = (arc: ArcDef): number => arc.startAngle + arcSweep(arc) / 2;

/** 点と円弧の最短距離 */
export const distancePointToArc = (p: Vec2, arc: ArcDef): number => {
  const a = angleOf(sub(p, arc.center));
  if (angleInArc(a, arc.startAngle, arc.endAngle)) return Math.abs(distance(p, arc.center) - arc.radius);
  return Math.min(distance(p, arcPoint(arc, arc.startAngle)), distance(p, arcPoint(arc, arc.endAngle)));
};

/** 点 p が直線 ab のどちら側か、符号付き距離（左が正） */
export const signedDistanceToLine = (p: Vec2, a: Vec2, b: Vec2): number => {
  const ab = sub(b, a);
  const l = Math.hypot(ab.x, ab.y);
  if (l < EPS) return 0;
  return cross(ab, sub(p, a)) / l;
};

export const bboxOfPoints = (pts: Vec2[]): BBox | null => {
  if (pts.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
};

export const mergeBBox = (a: BBox | null, b: BBox | null): BBox | null => {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY),
  };
};

export const bboxInside = (inner: BBox, outer: BBox): boolean =>
  inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;

export const bboxIntersects = (a: BBox, b: BBox): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

/** 線分 ab が矩形 box と交差（または内包）するか */
export const segmentIntersectsBox = (a: Vec2, b: Vec2, box: BBox): boolean => {
  const inside = (p: Vec2) => p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY;
  if (inside(a) || inside(b)) return true;
  const c = [
    { x: box.minX, y: box.minY }, { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY }, { x: box.minX, y: box.maxY },
  ];
  for (let i = 0; i < 4; i++) if (segmentsIntersect(a, b, c[i], c[(i + 1) % 4])) return true;
  return false;
};

export const segmentsIntersect = (a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean => {
  const d1 = cross(sub(b, a), sub(c, a));
  const d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c));
  const d4 = cross(sub(d, c), sub(b, c));
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const onSeg = (p: Vec2, q: Vec2, r: Vec2) =>
    Math.min(p.x, q.x) - EPS <= r.x && r.x <= Math.max(p.x, q.x) + EPS &&
    Math.min(p.y, q.y) - EPS <= r.y && r.y <= Math.max(p.y, q.y) + EPS;
  if (Math.abs(d1) < EPS && onSeg(a, b, c)) return true;
  if (Math.abs(d2) < EPS && onSeg(a, b, d)) return true;
  if (Math.abs(d3) < EPS && onSeg(c, d, a)) return true;
  if (Math.abs(d4) < EPS && onSeg(c, d, b)) return true;
  return false;
};
