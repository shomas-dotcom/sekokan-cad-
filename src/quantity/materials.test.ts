import { describe, expect, it } from 'vitest';
import { asphalt, blockWall, concreteByArea, concreteByLength, crushedStone, drainPipe } from './materials';
import { DEFAULT_QUANTITY_SETTINGS as S } from '../model/quantitySettings';
import { downstreamElevation, elevationDrop, slopePercent, slopeRatioN } from '../civil/drainage';
import { entityArea } from './area';
import type { Entity } from '../model/types';

const v = (lines: { label: string; value: number }[], label: string) => lines.find((l) => l.label === label)!.value;
const A = 15_000_000; // 5m × 3m

describe('土木数量', () => {
  it('コンクリート（面積×厚さ、ロス5%）', () => {
    const r = concreteByArea(A, 100, S);
    expect(v(r, '設計数量')).toBeCloseTo(1.5, 12);
    expect(v(r, '発注数量（ロス込）')).toBeCloseTo(1.575, 12);
  });
  it('コンクリート（延長×幅×高さ）', () => {
    const r = concreteByLength(10_000, 300, 600, S);
    expect(v(r, '設計数量')).toBeCloseTo(1.8, 12);
  });
  it('砕石（締固め率0.83、密度2.0、ロス5%）', () => {
    const r = crushedStone(A, 150, S);
    expect(v(r, '仕上がり体積')).toBeCloseTo(2.25, 12);
    expect(v(r, '必要量（締固め前・ロス込）')).toBeCloseTo((2.25 / 0.83) * 1.05, 12);
    expect(v(r, '重量（ロス込）')).toBeCloseTo(2.25 * 2.0 * 1.05, 12);
  });
  it('アスファルト（密度2.35、ロス3%）', () => {
    const r = asphalt(A, 50, S);
    expect(v(r, '舗装面積')).toBe(15);
    expect(v(r, '合材重量（ロス込）')).toBeCloseTo(0.75 * 2.35 * 1.03, 12);
  });
  it('ブロック積み（10m×1.2m → 25個×6段）', () => {
    const r = blockWall(10_000, 1200, S);
    expect(v(r, '1段の個数')).toBe(25);
    expect(v(r, '段数')).toBe(6);
    expect(v(r, '設計個数')).toBe(150);
    expect(v(r, '発注個数（ロス込）')).toBe(155); // 150×1.03=154.5→155
  });
  it('ブロック：端数は切上げ', () => {
    expect(v(blockWall(10_100, 1250, S), '設計個数')).toBe(26 * 7);
  });
  it('排水管（定尺4m、ロス2%）', () => {
    const r = drainPipe(20_000, S);
    expect(v(r, '管延長')).toBe(20);
    expect(v(r, '延長（ロス込）')).toBeCloseTo(20.4, 12);
    expect(v(r, '定尺本数')).toBe(6);
  });
  it('設定値を変えると結果が変わる', () => {
    const s2 = { ...S, concrete: { lossRate: 0 } };
    expect(v(concreteByArea(A, 100, s2), '発注数量（ロス込）')).toBeCloseTo(1.5, 12);
  });
});

describe('排水管の勾配', () => {
  it('管底高から勾配', () => {
    expect(slopePercent(10.0, 9.8, 20_000)).toBeCloseTo(1.0, 12);
  });
  it('勾配から下流管底高', () => {
    expect(downstreamElevation(10.0, 2, 15_000)).toBeCloseTo(9.7, 12);
    expect(elevationDrop(0.5, 40_000)).toBeCloseTo(0.2, 12);
  });
  it('1/n 表記', () => expect(slopeRatioN(1)).toBe(100));
  it('延長0はエラー', () => expect(() => slopePercent(1, 0, 0)).toThrow());
});

describe('ハッチングの面積', () => {
  it('ハッチングは境界の面積', () => {
    const h: Entity = { id: 'h', layerId: 'layer_0', type: 'hatch', pattern: 'lines', spacing: 3, angle: 0,
      boundary: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] } };
    expect(entityArea(h)).toBe(A);
  });
});
