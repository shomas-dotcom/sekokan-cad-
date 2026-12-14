import { describe, expect, it } from 'vitest';
import { entityArea, polygonArea, signedPolygonArea, totalArea } from './area';
import { entityLength, totalLength } from './length';
import { volumeFromArea } from './volume';
import { mm2ToM2, mm3ToM3, mmToM, roundTo } from './units';
import type { Entity } from '../model/types';

const L = 'layer_0';

describe('面積計算（mm²）', () => {
  it('長方形 5m×3m = 15m²', () => {
    const rect: Entity = { id: 'r', layerId: L, type: 'polyline', closed: true, points: [
      { x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] };
    expect(entityArea(rect)).toBe(15_000_000);
    expect(mm2ToM2(entityArea(rect)!)).toBe(15);
  });
  it('頂点の回り方向に関係なく正の面積', () => {
    const cw = [{ x: 0, y: 0 }, { x: 0, y: 3000 }, { x: 5000, y: 3000 }, { x: 5000, y: 0 }];
    expect(signedPolygonArea(cw)).toBeLessThan(0);
    expect(polygonArea(cw)).toBe(15_000_000);
  });
  it('L字形（凹多角形）', () => {
    const pts = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 1000 }, { x: 1000, y: 1000 }, { x: 1000, y: 3000 }, { x: 0, y: 3000 }];
    expect(polygonArea(pts)).toBe(4_000_000 + 2_000_000);
  });
  it('三角形', () => {
    expect(polygonArea([{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 0, y: 4000 }])).toBe(6_000_000);
  });
  it('円 半径1m = π m²', () => {
    const c: Entity = { id: 'c', layerId: L, type: 'circle', center: { x: 0, y: 0 }, radius: 1000 };
    expect(mm2ToM2(entityArea(c)!)).toBeCloseTo(Math.PI, 12);
  });
  it('閉じていない図形は面積なし', () => {
    const open: Entity = { id: 'p', layerId: L, type: 'polyline', closed: false, points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] };
    const line: Entity = { id: 'l', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 1, y: 1 } };
    expect(entityArea(open)).toBeNull();
    expect(entityArea(line)).toBeNull();
    expect(totalArea([open, line])).toBe(0);
  });
});

describe('延長計算（mm）', () => {
  it('直線・連続線・円・円弧', () => {
    const es: Entity[] = [
      { id: '1', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 3000, y: 4000 } },
      { id: '2', layerId: L, type: 'polyline', closed: false, points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 2000 }] },
      { id: '3', layerId: L, type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }] },
      { id: '4', layerId: L, type: 'circle', center: { x: 0, y: 0 }, radius: 500 },
      { id: '5', layerId: L, type: 'arc', center: { x: 0, y: 0 }, radius: 1000, startAngle: 0, endAngle: Math.PI / 2 },
    ];
    expect(entityLength(es[0])).toBe(5000);
    expect(entityLength(es[1])).toBe(3000);
    expect(entityLength(es[2])).toBe(4000);
    expect(entityLength(es[3])).toBeCloseTo(1000 * Math.PI);
    expect(entityLength(es[4])).toBeCloseTo(500 * Math.PI);
    expect(mmToM(totalLength(es))).toBeCloseTo(12 + 1.5 * Math.PI, 9);
  });
  it('文字・寸法は延長に含めない', () => {
    expect(entityLength({ id: 't', layerId: L, type: 'text', position: { x: 0, y: 0 }, text: 'a', height: 1, rotation: 0 })).toBeNull();
  });
});

describe('体積計算', () => {
  it('15m² × 厚さ100mm = 1.5m³', () => {
    expect(mm3ToM3(volumeFromArea(15_000_000, 100))).toBeCloseTo(1.5, 12);
  });
  it('負の厚さはエラー', () => {
    expect(() => volumeFromArea(1, -1)).toThrow();
  });
  it('丸め', () => {
    expect(roundTo(1.23456, 3)).toBe(1.235);
    expect(roundTo(2.675, 2)).toBe(2.68);
  });
});

describe('面積の重複除外', () => {
  it('ハッチングとその境界の長方形を両方選んでも 1 回だけ数える', async () => {
    const { dedupeAreaEntities, totalArea } = await import('./area');
    const pts = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }, { x: 0, y: 4000 }];
    const rect = { id: 'r', layerId: '0', type: 'polyline' as const, closed: true, points: pts };
    const hatch = { id: 'h', layerId: '0', type: 'hatch' as const, pattern: 'lines' as const, spacing: 3, angle: 0, boundary: { kind: 'polygon' as const, points: [pts[2], pts[3], pts[0], pts[1]] } };
    const other = { id: 'h2', layerId: '0', type: 'hatch' as const, pattern: 'lines' as const, spacing: 3, angle: 0, boundary: { kind: 'polygon' as const, points: pts.map((p) => ({ x: p.x + 10000, y: p.y })) } };
    const r = dedupeAreaEntities([rect, hatch, other]);
    expect(r.skipped).toBe(1);
    expect(totalArea(r.entities)).toBe(48_000_000);
  });
});

