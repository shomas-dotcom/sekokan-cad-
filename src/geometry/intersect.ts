import type { Vec2 } from './vec';
import { EPS, add, angleOf, angleInArc, cross, dot, scale, sub, distance } from './vec';
import type { ArcDef } from './measure';

/** 交点計算に使う基本要素 */
export type Primitive =
  | { kind: 'segment'; a: Vec2; b: Vec2 }
  | { kind: 'circle'; center: Vec2; radius: number }
  | { kind: 'arc'; arc: ArcDef };

/** 線分同士の交点（平行・重なりは null） */
export const segmentSegment = (a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null => {
  const r = sub(b, a);
  const s = sub(d, c);
  const denom = cross(r, s);
  if (Math.abs(denom) < EPS) return null;
  const qp = sub(c, a);
  const t = cross(qp, s) / denom;
  const u = cross(qp, r) / denom;
  const tol = 1e-9;
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return add(a, scale(r, t));
};

/** 線分と円の交点 */
export const segmentCircle = (a: Vec2, b: Vec2, center: Vec2, radius: number): Vec2[] => {
  const d = sub(b, a);
  const f = sub(a, center);
  const A = dot(d, d);
  if (A < EPS) return [];
  const B = 2 * dot(f, d);
  const C = dot(f, f) - radius * radius;
  const disc = B * B - 4 * A * C;
  if (disc < -EPS) return [];
  const sq = Math.sqrt(Math.max(0, disc));
  const ts = disc < EPS ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
  return ts.filter((t) => t >= -1e-9 && t <= 1 + 1e-9).map((t) => add(a, scale(d, t)));
};

/** 円同士の交点 */
export const circleCircle = (c1: Vec2, r1: number, c2: Vec2, r2: number): Vec2[] => {
  const d = distance(c1, c2);
  if (d < EPS || d > r1 + r2 + EPS || d < Math.abs(r1 - r2) - EPS) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const p = add(c1, scale(sub(c2, c1), a / d));
  if (h < EPS) return [p];
  const off = { x: (-(c2.y - c1.y) * h) / d, y: ((c2.x - c1.x) * h) / d };
  return [add(p, off), sub(p, off)];
};

const onArc = (arc: ArcDef, p: Vec2) => angleInArc(angleOf(sub(p, arc.center)), arc.startAngle, arc.endAngle);

const asCircle = (p: Primitive): { center: Vec2; radius: number; arc?: ArcDef } | null => {
  if (p.kind === 'circle') return { center: p.center, radius: p.radius };
  if (p.kind === 'arc') return { center: p.arc.center, radius: p.arc.radius, arc: p.arc };
  return null;
};

/** 任意の基本要素同士の交点 */
export const intersectPrimitives = (p: Primitive, q: Primitive): Vec2[] => {
  if (p.kind === 'segment' && q.kind === 'segment') {
    const r = segmentSegment(p.a, p.b, q.a, q.b);
    return r ? [r] : [];
  }
  if (p.kind === 'segment' || q.kind === 'segment') {
    const seg = (p.kind === 'segment' ? p : q) as Extract<Primitive, { kind: 'segment' }>;
    const circ = asCircle(p.kind === 'segment' ? q : p)!;
    const pts = segmentCircle(seg.a, seg.b, circ.center, circ.radius);
    return circ.arc ? pts.filter((pt) => onArc(circ.arc!, pt)) : pts;
  }
  const c1 = asCircle(p)!;
  const c2 = asCircle(q)!;
  return circleCircle(c1.center, c1.radius, c2.center, c2.radius).filter(
    (pt) => (!c1.arc || onArc(c1.arc, pt)) && (!c2.arc || onArc(c2.arc, pt)),
  );
};
