import type { BBox } from '../geometry/viewport';
import { entityBBox } from './entityGeometry';
import type { Entity } from './types';

/**
 * 図形の空間索引（一様グリッド）。数万〜数十万図形の図面でも、
 * 表示範囲の描画・クリック選択・スナップで「近くの図形だけ」を素早く取り出すために使う。
 * 図形配列ごとに1回だけ作り（WeakMap にキャッシュ）、配列が変われば作り直す。
 */
export interface SpatialIndex {
  /** entities と同じ順の外接矩形（null = 大きさのない図形） */
  boxes: (BBox | null)[];
  /** 範囲と外接矩形が重なる図形の番号（重複なし・昇順） */
  query: (box: BBox) => number[];
  /** 全体の外接矩形 */
  extents: BBox | null;
}

const cache = new WeakMap<readonly Entity[], SpatialIndex>();

export const buildSpatialIndex = (entities: readonly Entity[]): SpatialIndex => {
  const boxes = entities.map((e) => entityBBox(e));
  let ext: BBox | null = null;
  for (const b of boxes) {
    if (!b) continue;
    if (!ext) ext = { ...b };
    else { ext.minX = Math.min(ext.minX, b.minX); ext.minY = Math.min(ext.minY, b.minY); ext.maxX = Math.max(ext.maxX, b.maxX); ext.maxY = Math.max(ext.maxY, b.maxY); }
  }
  if (!ext || entities.length < 2000) {
    // 図形が少なければ全件を調べるほうが速い
    return {
      boxes,
      extents: ext,
      query: (q) => {
        const out: number[] = [];
        boxes.forEach((b, i) => { if (b && b.maxX >= q.minX && b.minX <= q.maxX && b.maxY >= q.minY && b.minY <= q.maxY) out.push(i); });
        return out;
      },
    };
  }
  const n = Math.max(1, Math.round(Math.sqrt(entities.length / 4)));
  const w = Math.max(ext.maxX - ext.minX, 1e-9), h = Math.max(ext.maxY - ext.minY, 1e-9);
  const cw = w / n, ch = h / n;
  const cells: number[][] = Array.from({ length: n * n }, () => []);
  /** セルをまたぐ大きな図形（全体の1/4超）は別に持つ */
  const large: number[] = [];
  const cx = (x: number) => Math.min(n - 1, Math.max(0, Math.floor((x - ext!.minX) / cw)));
  const cy = (y: number) => Math.min(n - 1, Math.max(0, Math.floor((y - ext!.minY) / ch)));
  boxes.forEach((b, i) => {
    if (!b) return;
    const x0 = cx(b.minX), x1 = cx(b.maxX), y0 = cy(b.minY), y1 = cy(b.maxY);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > (n * n) / 4) { large.push(i); return; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * n + x].push(i);
  });
  const mark = new Uint32Array(entities.length);
  let stamp = 0;
  return {
    boxes,
    extents: ext,
    query: (q) => {
      stamp++;
      if (stamp === 0xffffffff) { mark.fill(0); stamp = 1; }
      const out: number[] = [];
      const hit = (i: number) => {
        if (mark[i] === stamp) return;
        mark[i] = stamp;
        const b = boxes[i]!;
        if (b.maxX >= q.minX && b.minX <= q.maxX && b.maxY >= q.minY && b.minY <= q.maxY) out.push(i);
      };
      if (q.maxX >= ext.minX && q.minX <= ext.maxX && q.maxY >= ext.minY && q.minY <= ext.maxY) {
        const x0 = cx(q.minX), x1 = cx(q.maxX), y0 = cy(q.minY), y1 = cy(q.maxY);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (const i of cells[y * n + x]) hit(i);
      }
      for (const i of large) hit(i);
      return out.sort((a, b) => a - b);
    },
  };
};

export const spatialIndexOf = (entities: readonly Entity[]): SpatialIndex => {
  let idx = cache.get(entities);
  if (!idx) { idx = buildSpatialIndex(entities); cache.set(entities, idx); }
  return idx;
};

/** 範囲と重なる図形 */
export const entitiesIn = (entities: readonly Entity[], box: BBox): Entity[] =>
  spatialIndexOf(entities).query(box).map((i) => entities[i]);
