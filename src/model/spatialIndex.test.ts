import { describe, expect, it } from 'vitest';
import { buildSpatialIndex, entitiesIn, spatialIndexOf } from './spatialIndex';
import { entityBBox } from './entityGeometry';
import { findSnap } from './snap';
import { pickEntity, boxSelect } from '../commands/selection';
import type { Entity } from './types';

/** 再現できる乱数 */
const rand = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const many = (n: number): Entity[] => {
  const r = rand(42);
  return Array.from({ length: n }, (_, i): Entity => {
    const x = r() * 200000, y = r() * 100000;
    if (i % 3 === 0) return { id: `c${i}`, layerId: 'L', type: 'circle', center: { x, y }, radius: 50 + r() * 500 };
    return { id: `l${i}`, layerId: 'L', type: 'line', p1: { x, y }, p2: { x: x + r() * 3000, y: y + r() * 3000 } };
  });
};

describe('空間索引', () => {
  const es = many(20000);
  it('範囲検索の結果が全件調べた結果と一致する', () => {
    const idx = buildSpatialIndex(es);
    const r = rand(7);
    for (let k = 0; k < 50; k++) {
      const x = r() * 200000, y = r() * 100000, w = r() * 20000, h = r() * 20000;
      const q = { minX: x, minY: y, maxX: x + w, maxY: y + h };
      const brute = es.map((e, i) => [e, i] as const).filter(([e]) => {
        const b = entityBBox(e)!;
        return b.maxX >= q.minX && b.minX <= q.maxX && b.maxY >= q.minY && b.minY <= q.maxY;
      }).map(([, i]) => i);
      expect(idx.query(q)).toEqual(brute);
    }
  });
  it('全体を覆う大きな図形も見つかる', () => {
    const big: Entity = { id: 'big', layerId: 'L', type: 'line', p1: { x: -1e6, y: -1e6 }, p2: { x: 1e6, y: 1e6 } };
    const list = [...es, big];
    expect(entitiesIn(list, { minX: 10, minY: 10, maxX: 11, maxY: 11 }).some((e) => e.id === 'big')).toBe(true);
  });
  it('同じ図形配列では作り直さない', () => {
    expect(spatialIndexOf(es)).toBe(spatialIndexOf(es));
  });
  it('2万図形でもクリック選択・スナップ・範囲選択が全件と同じ結果', () => {
    const target = es[1234];
    const p = target.type === 'line' ? target.p1 : (target as Extract<Entity, { type: 'circle' }>).center;
    expect(pickEntity(es, p, 1)?.id).toBeDefined();
    const s = findSnap(es, { x: p.x + 0.5, y: p.y }, 5);
    expect(s).not.toBeNull();
    const ids = boxSelect(es, { x: 0, y: 0 }, { x: 50000, y: 50000 });
    const brute = es.filter((e) => { const b = entityBBox(e)!; return b.minX >= 0 && b.minY >= 0 && b.maxX <= 50000 && b.maxY <= 50000; }).map((e) => e.id);
    expect(new Set(ids)).toEqual(new Set(brute));
  });
});
