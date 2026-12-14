import type { Vec2 } from './vec';
import { add, angleOf, distance, dot, fromPolar, normalize, normalizeAngle, scale, sub, EPS } from './vec';
import { intersectPrimitives, type Primitive } from './intersect';

/**
 * トリム・延長用の「曲線」表現。パラメータ s は始点からの長さ(mm)。
 */
export type Curve =
  | { kind: 'poly'; pts: Vec2[]; closed: boolean }
  | { kind: 'arc'; center: Vec2; r: number; start: number; sweep: number; closed: boolean };

const segLens = (c: Extract<Curve, { kind: 'poly' }>): number[] => {
  const n = c.pts.length;
  const res: number[] = [];
  const count = c.closed ? n : n - 1;
  for (let i = 0; i < count; i++) res.push(distance(c.pts[i], c.pts[(i + 1) % n]));
  return res;
};

export const curveLength = (c: Curve): number =>
  c.kind === 'poly' ? segLens(c).reduce((a, b) => a + b, 0) : c.r * c.sweep;

export const curvePointAt = (c: Curve, s: number): Vec2 => {
  if (c.kind === 'arc') return add(c.center, fromPolar(c.r, c.start + s / c.r));
  const lens = segLens(c);
  let acc = 0;
  for (let i = 0; i < lens.length; i++) {
    if (s <= acc + lens[i] + 1e-9 || i === lens.length - 1) {
      const t = lens[i] < EPS ? 0 : Math.min(1, Math.max(0, (s - acc) / lens[i]));
      const a = c.pts[i];
      const b = c.pts[(i + 1) % c.pts.length];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += lens[i];
  }
  return c.pts[c.pts.length - 1];
};

/** 曲線上で点 p に最も近い位置のパラメータ */
export const curveProject = (c: Curve, p: Vec2): number => {
  if (c.kind === 'arc') {
    const rel = normalizeAngle(angleOf(sub(p, c.center)) - c.start);
    if (c.closed || rel <= c.sweep) return rel * c.r;
    // 円弧の外側：近い方の端点
    const toEnd = rel - c.sweep;
    const toStart = Math.PI * 2 - rel;
    return toEnd < toStart ? c.sweep * c.r : 0;
  }
  const lens = segLens(c);
  let best = 0;
  let bestD = Infinity;
  let acc = 0;
  for (let i = 0; i < lens.length; i++) {
    const a = c.pts[i];
    const b = c.pts[(i + 1) % c.pts.length];
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
    const q = { x: a.x + ab.x * t, y: a.y + ab.y * t };
    const d = distance(p, q);
    if (d < bestD) { bestD = d; best = acc + t * lens[i]; }
    acc += lens[i];
  }
  return best;
};

/** s1〜s2 の部分曲線（閉じた曲線で s1 > s2 なら一周回って繋ぐ） */
export const subCurve = (c: Curve, s1: number, s2: number): Curve => {
  const L = curveLength(c);
  let end = s2;
  if (end < s1) end += L;
  if (c.kind === 'arc') return { kind: 'arc', center: c.center, r: c.r, start: c.start + s1 / c.r, sweep: (end - s1) / c.r, closed: false };
  const pts: Vec2[] = [curvePointAt(c, s1)];
  const lens = segLens(c);
  const n = c.pts.length;
  // 頂点の累積位置（閉じた曲線は2周分）
  let acc = 0;
  const laps = c.closed ? 2 : 1;
  for (let lap = 0; lap < laps; lap++) {
    for (let i = 0; i < lens.length; i++) {
      acc += lens[i];
      if (acc > s1 + 1e-9 && acc < end - 1e-9) pts.push(c.pts[(i + 1) % n]);
    }
  }
  const last = end > L ? curvePointAt(c, end - L) : curvePointAt(c, end);
  pts.push(last);
  return { kind: 'poly', pts, closed: false };
};

/** 曲線を交点計算用の基本要素へ */
export const curvePrimitives = (c: Curve): Primitive[] => {
  if (c.kind === 'arc') {
    if (c.closed) return [{ kind: 'circle', center: c.center, radius: c.r }];
    return [{ kind: 'arc', arc: { center: c.center, radius: c.r, startAngle: c.start, endAngle: c.start + c.sweep } }];
  }
  const res: Primitive[] = [];
  const n = c.pts.length;
  const count = c.closed ? n : n - 1;
  for (let i = 0; i < count; i++) res.push({ kind: 'segment', a: c.pts[i], b: c.pts[(i + 1) % n] });
  return res;
};

/** 曲線と他の図形（基本要素）の交点のパラメータ一覧（重複除去・昇順） */
export const cutParams = (c: Curve, cutters: Primitive[]): number[] => {
  const own = curvePrimitives(c);
  const ss: number[] = [];
  for (const p of own) for (const q of cutters) for (const pt of intersectPrimitives(p, q)) ss.push(curveProject(c, pt));
  ss.sort((a, b) => a - b);
  return ss.filter((s, i) => i === 0 || Math.abs(s - ss[i - 1]) > 1e-6);
};

/**
 * トリム：クリック位置 click を含む区間を、最寄りの交点で切り取る。
 * 残る部分の曲線を返す（切り取れない場合は null）。
 */
export const trimCurve = (c: Curve, cutters: Primitive[], click: Vec2): Curve[] | null => {
  const L = curveLength(c);
  const sc = curveProject(c, click);
  const tol = 1e-6;
  const cuts = cutParams(c, cutters).filter((s) => c.closed || (s > tol && s < L - tol));
  if (c.closed) {
    if (cuts.length < 2) return null;
    const after = cuts.find((s) => s > sc) ?? cuts[0];
    const before = [...cuts].reverse().find((s) => s < sc) ?? cuts[cuts.length - 1];
    return [subCurve(c, after, before)];
  }
  const before = [...cuts].reverse().find((s) => s < sc);
  const after = cuts.find((s) => s > sc);
  if (before === undefined && after === undefined) return null;
  const res: Curve[] = [];
  if (before !== undefined && before > tol) res.push(subCurve(c, 0, before));
  if (after !== undefined && after < L - tol) res.push(subCurve(c, after, L));
  return res;
};

const RAY = 1e7;

/**
 * 延長：クリックに近い端を、延長方向で最初に交わる図形まで伸ばす。
 * 伸ばせない場合は null。
 */
export const extendCurve = (c: Curve, boundaries: Primitive[], click: Vec2): Curve | null => {
  if (c.closed) return null;
  const L = curveLength(c);
  const atStart = curveProject(c, click) < L / 2;
  if (c.kind === 'arc') {
    const circle: Primitive = { kind: 'circle', center: c.center, radius: c.r };
    let best: number | null = null;
    for (const b of boundaries) {
      for (const pt of intersectPrimitives(circle, b)) {
        const a = angleOf(sub(pt, c.center));
        // 端から外側へ向かう角度（反時計回り＝終点側、時計回り＝始点側）
        const delta = atStart ? normalizeAngle(c.start - a) : normalizeAngle(a - (c.start + c.sweep));
        if (delta > 1e-9 && delta < Math.PI * 2 - c.sweep - 1e-9 && (best === null || delta < best)) best = delta;
      }
    }
    if (best === null) return null;
    return atStart
      ? { ...c, start: c.start - best, sweep: c.sweep + best }
      : { ...c, sweep: c.sweep + best };
  }
  const pts = [...c.pts];
  const end = atStart ? pts[0] : pts[pts.length - 1];
  const prev = atStart ? pts[1] : pts[pts.length - 2];
  const dir = normalize(sub(end, prev));
  const ray: Primitive = { kind: 'segment', a: end, b: add(end, scale(dir, RAY)) };
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (const b of boundaries) {
    for (const pt of intersectPrimitives(ray, b)) {
      const d = distance(pt, end);
      if (d > 1e-6 && d < bestD) { bestD = d; best = pt; }
    }
  }
  if (!best) return null;
  if (atStart) pts[0] = best; else pts[pts.length - 1] = best;
  return { kind: 'poly', pts, closed: false };
};

