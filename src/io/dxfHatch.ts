import type { Vec2 } from '../geometry/vec';
import { add, distance, fromPolar } from '../geometry/vec';

/**
 * DXF の HATCH（ハッチング・塗りつぶし）の読み取り。dxf-parser は HATCH に対応していないため、
 * 同ライブラリの「図形ハンドラ」の仕組みで追加する。境界は折れ線（円弧・楕円・スプラインは分割）にする。
 */

export interface DxfHatch {
  type: 'HATCH';
  layer?: string;
  colorIndex?: number;
  color?: number;
  patternName: string;
  solid: boolean;
  /** 模様の角度（度）・尺度 */
  angle: number;
  scale: number;
  /** 境界（ブロック座標のまま）。flags: DXF の境界種類（1=外側, 16=最も外側） */
  paths: { points: Vec2[]; flags: number }[];
}

interface Group { code: number; value: string | number }
interface Scanner { next(): Group; isEOF(): boolean; lastReadGroup: Group }

/** ふくらみ（円弧）を折れ線にしたときの中間点（a, b は含まない） */
export const bulgePoints = (a: Vec2, b: Vec2, bulge: number): Vec2[] => {
  const theta = 4 * Math.atan(bulge);
  const chord = distance(a, b);
  if (chord < 1e-12) return [];
  const r = chord / (2 * Math.sin(theta / 2));
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const h = r * Math.cos(theta / 2);
  const dir = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  const c = { x: mid.x - dir.y * h, y: mid.y + dir.x * h };
  const sa = Math.atan2(a.y - c.y, a.x - c.x);
  const n = Math.max(4, Math.ceil(Math.abs(theta) / (Math.PI / 36)));
  const res: Vec2[] = [];
  for (let i = 1; i < n; i++) res.push(add(c, fromPolar(Math.abs(r), sa + (theta * i) / n)));
  return res;
};

const DEG = Math.PI / 180;

/** 円弧・楕円の点列（start→end、ccw=false なら時計回り。角度は度） */
const arcRun = (c: Vec2, major: Vec2, ratio: number, startDeg: number, endDeg: number, ccw: boolean): Vec2[] => {
  let a0: number, a1: number;
  if (ccw) {
    a0 = startDeg * DEG; a1 = endDeg * DEG;
    if (a1 <= a0) a1 += Math.PI * 2;
  } else {
    // 時計回りの辺は角度が反転して記録される
    a0 = -startDeg * DEG; a1 = -endDeg * DEG;
    if (a1 >= a0) a1 -= Math.PI * 2;
  }
  const rx = Math.hypot(major.x, major.y);
  const rot = Math.atan2(major.y, major.x);
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 36)));
  const pts: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    const lx = rx * Math.cos(t), ly = rx * ratio * Math.sin(t);
    pts.push({ x: c.x + lx * Math.cos(rot) - ly * Math.sin(rot), y: c.y + lx * Math.sin(rot) + ly * Math.cos(rot) });
  }
  return pts;
};

/** 読み取った群（コードと値）の列から HATCH を組み立てる（テストしやすいよう分離） */
export const parseHatchGroups = (gs: Group[]): DxfHatch => {
  const h: DxfHatch = { type: 'HATCH', patternName: '', solid: false, angle: 0, scale: 1, paths: [] };
  let i = 0;
  const num = (g: Group | undefined) => Number(g?.value ?? 0);
  const take = (code: number): number => {
    // 次の指定コードまで進めて値を返す（見つからなければ 0）
    while (i < gs.length && gs[i].code !== code) i++;
    return i < gs.length ? num(gs[i++]) : 0;
  };
  const pt = (cx: number): Vec2 => ({ x: take(cx), y: take(cx + 10) });
  // 境界より前の共通項目
  while (i < gs.length && gs[i].code !== 91) {
    const g = gs[i++];
    if (g.code === 8) h.layer = String(g.value);
    else if (g.code === 62) h.colorIndex = num(g);
    else if (g.code === 420) h.color = num(g);
    else if (g.code === 2) h.patternName = String(g.value);
    else if (g.code === 70) h.solid = num(g) === 1;
  }
  if (i >= gs.length) return h;
  const nPaths = num(gs[i++]);
  for (let p = 0; p < nPaths && i < gs.length; p++) {
    const flags = take(92);
    const points: Vec2[] = [];
    if (flags & 2) {
      // 折れ線の境界
      const hasBulge = take(72) === 1;
      take(73);
      const nv = take(93);
      const vs: { p: Vec2; b: number }[] = [];
      for (let v = 0; v < nv; v++) {
        const q = pt(10);
        const b = hasBulge && gs[i]?.code === 42 ? num(gs[i++]) : 0;
        vs.push({ p: q, b });
      }
      vs.forEach((v, k) => {
        points.push(v.p);
        if (v.b) points.push(...bulgePoints(v.p, vs[(k + 1) % vs.length].p, v.b));
      });
    } else {
      // 辺（線分・円弧・楕円・スプライン）の境界
      const ne = take(93);
      for (let e = 0; e < ne && i < gs.length; e++) {
        const type = take(72);
        let run: Vec2[] = [];
        if (type === 1) run = [pt(10), pt(11)];
        else if (type === 2) {
          const c = pt(10); const r = take(40); const s = take(50); const en = take(51); const ccw = take(73) !== 0;
          run = arcRun(c, { x: r, y: 0 }, 1, s, en, ccw);
        } else if (type === 3) {
          const c = pt(10); const m = pt(11); const ratio = take(40); const s = take(50); const en = take(51); const ccw = take(73) !== 0;
          run = arcRun(c, m, ratio, s, en, ccw);
        } else if (type === 4) {
          take(94); const rational = take(73) === 1; take(74);
          const nk = take(95); const nc = take(96);
          for (let k = 0; k < nk; k++) take(40);
          for (let k = 0; k < nc; k++) { run.push(pt(10)); if (rational && gs[i]?.code === 42) i++; }
          // 当てはめ点があればそちらを使う
          if (gs[i]?.code === 97) {
            const nf = take(97);
            if (nf > 1) { run = []; for (let k = 0; k < nf; k++) run.push(pt(11)); }
          }
        }
        for (const q of run) if (points.length === 0 || distance(points[points.length - 1], q) > 1e-9) points.push(q);
      }
    }
    if (points.length > 2 && distance(points[0], points[points.length - 1]) < 1e-9) points.pop();
    if (points.length >= 3) h.paths.push({ points, flags });
    // 元の境界図形への参照（97 件数, 330 ハンドル）は読み飛ばす
    if (gs[i]?.code === 97) { const n = num(gs[i++]); for (let k = 0; k < n && gs[i]?.code === 330; k++) i++; }
  }
  // 境界より後ろ：模様の角度・尺度
  for (; i < gs.length; i++) {
    if (gs[i].code === 52) h.angle = num(gs[i]);
    else if (gs[i].code === 41) h.scale = num(gs[i]) || 1;
    else if (gs[i].code === 78) break; // 以降は模様の線定義
  }
  return h;
};

/** dxf-parser に登録する HATCH ハンドラ */
export class HatchHandler {
  ForEntityName = 'HATCH';
  parseEntity(scanner: Scanner, curr: Group): DxfHatch {
    const gs: Group[] = [];
    let g = scanner.next();
    while (!scanner.isEOF() && g.code !== 0) {
      gs.push(g);
      g = scanner.next();
    }
    void curr;
    return parseHatchGroups(gs);
  }
}
