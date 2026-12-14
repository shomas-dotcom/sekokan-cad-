import type { Vec2 } from '../geometry/vec';
import type { CadDocument, Entity, Layer } from '../model/types';
import { polygonArea } from '../quantity/area';

/**
 * 2D図面 → 3Dモデルの変換（描画ライブラリに依存しない純粋な計算）。
 * - レイヤーの「高さ(height3d)」と「下端(base3d)」で立ち上げる。
 *   閉じた図形（長方形・多角形・円）→ 角柱 / 線・開いた連続線・円弧 → 壁（厚さ WALL_THICKNESS）
 * - 高さ 0 のレイヤーは平面（線・ハッチングの塗り）として表示。
 * - 文字・寸法は 3D には出さない。
 * 単位は mm。
 */

export const WALL_THICKNESS = 150;

export type Solid3d =
  | { kind: 'prism'; entityId: string; outline: Vec2[]; base: number; height: number; color: string }
  | { kind: 'wall'; entityId: string; path: Vec2[]; base: number; height: number; thickness: number; color: string }
  | { kind: 'flatLine'; entityId: string; path: Vec2[]; z: number; color: string }
  | { kind: 'flatFill'; entityId: string; outline: Vec2[]; z: number; color: string };

/** レイヤー名から立ち上げ高さの初期値(mm)。利用者が 3D 画面で変更できる */
export const DEFAULT_HEIGHTS: Record<string, number> = {
  ブロック塀: 1200, フェンス: 800, 建物: 3000, 縁石: 150, 側溝: 300, 植栽: 1500,
};

export const layerHeight = (l: Layer): number => l.height3d ?? DEFAULT_HEIGHTS[l.name] ?? 0;
export const layerBase = (l: Layer): number => l.base3d ?? 0;

const ARC_SEGMENTS = 48;
const arcPoints = (c: Vec2, r: number, a0: number, sweep: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (sweep * i) / n), y: c.y + r * Math.sin(a0 + (sweep * i) / n) }));

/** 図形の外形（閉じていれば closed） */
const entityPath = (e: Entity): { pts: Vec2[]; closed: boolean } | null => {
  switch (e.type) {
    case 'line': return { pts: [e.p1, e.p2], closed: false };
    case 'polyline': return e.points.length >= 2 ? { pts: e.points, closed: e.closed && e.points.length >= 3 } : null;
    case 'circle': return { pts: arcPoints(e.center, e.radius, 0, Math.PI * 2, ARC_SEGMENTS).slice(0, -1), closed: true };
    case 'arc': {
      let sweep = e.endAngle - e.startAngle;
      while (sweep <= 0) sweep += Math.PI * 2;
      return { pts: arcPoints(e.center, e.radius, e.startAngle, sweep, Math.max(4, Math.ceil((ARC_SEGMENTS * sweep) / (Math.PI * 2)))), closed: false };
    }
    default: return null;
  }
};

export const buildSolids = (doc: CadDocument): Solid3d[] => {
  const layers = new Map(doc.layers.map((l) => [l.id, l]));
  const out: Solid3d[] = [];
  for (const e of doc.entities) {
    const l = layers.get(e.layerId);
    if (!l || !l.visible) continue;
    const h = layerHeight(l);
    const base = layerBase(l);
    if (e.type === 'hatch') {
      const outline = e.boundary.kind === 'polygon' ? e.boundary.points : arcPoints(e.boundary.center, e.boundary.radius, 0, Math.PI * 2, ARC_SEGMENTS).slice(0, -1);
      // 立ち上げるレイヤーのハッチングは境界図形が角柱になるので、塗りは平面のときだけ
      if (h <= 0) out.push({ kind: 'flatFill', entityId: e.id, outline, z: base, color: e.color ?? l.color });
      continue;
    }
    const p = entityPath(e);
    if (!p) continue;
    if (h > 0 && p.closed) out.push({ kind: 'prism', entityId: e.id, outline: p.pts, base, height: h, color: l.color });
    else if (h > 0) out.push({ kind: 'wall', entityId: e.id, path: p.pts, base, height: h, thickness: WALL_THICKNESS, color: l.color });
    else out.push({ kind: 'flatLine', entityId: e.id, path: p.closed ? [...p.pts, p.pts[0]] : p.pts, z: base, color: l.color });
  }
  return out;
};

const len = (pts: Vec2[]) => pts.slice(1).reduce((s, b, i) => s + Math.hypot(b.x - pts[i].x, b.y - pts[i].y), 0);

/** 3Dモデルの体積(mm³)：角柱 = 底面積 × 高さ、壁 = 延長 × 厚さ × 高さ（数量計算と同じ式） */
export const solidVolume = (s: Solid3d): number => {
  if (s.kind === 'prism') return polygonArea(s.outline) * s.height;
  if (s.kind === 'wall') return len(s.path) * s.thickness * s.height;
  return 0;
};

/** モデル全体の範囲(mm) */
export const solidsExtents = (solids: Solid3d[]) => {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of solids) {
    const pts = s.kind === 'prism' || s.kind === 'flatFill' ? s.outline : s.path;
    const z0 = s.kind === 'prism' || s.kind === 'wall' ? s.base : s.z;
    const z1 = s.kind === 'prism' || s.kind === 'wall' ? s.base + s.height : s.z;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    minZ = Math.min(minZ, z0); maxZ = Math.max(maxZ, z1);
  }
  return Number.isFinite(minX) ? { minX, minY, minZ, maxX, maxY, maxZ } : null;
};
