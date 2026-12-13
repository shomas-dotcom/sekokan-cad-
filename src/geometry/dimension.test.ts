import { describe, expect, it } from 'vitest';
import { computeDimension, formatDimension } from './dimension';

describe('寸法', () => {
  it('水平寸法の値は2点間の実長(mm)', () => {
    const g = computeDimension({ x: 0, y: 0 }, { x: 3600, y: 0 }, 500);
    expect(g.value).toBe(3600);
    expect(g.dimStart).toEqual({ x: 0, y: 500 });
    expect(g.dimEnd).toEqual({ x: 3600, y: 500 });
    expect(g.textAngle).toBeCloseTo(0);
  });
  it('斜め寸法は斜距離', () => {
    const g = computeDimension({ x: 1000, y: 1000 }, { x: 4000, y: 5000 }, -300);
    expect(g.value).toBeCloseTo(5000, 9);
  });
  it('寸法線は測定線と平行で offset だけ離れる', () => {
    const g = computeDimension({ x: 0, y: 0 }, { x: 0, y: 2000 }, 400);
    // 上向きの線の左側(+offset)は -X 方向
    expect(g.dimStart.x).toBeCloseTo(-400);
    expect(g.dimEnd.x).toBeCloseTo(-400);
    // 文字は読める向き（-90°〜+90°）
    expect(Math.abs(g.textAngle)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
  });
  it('右から左に測っても文字は逆さにならない', () => {
    const g = computeDimension({ x: 5000, y: 0 }, { x: 0, y: 0 }, 300);
    expect(g.value).toBe(5000);
    expect(g.textAngle).toBeCloseTo(0);
  });
  it('拡大縮小に関係なく寸法値は同じ（図面座標で計算）', () => {
    expect(computeDimension({ x: 0, y: 0 }, { x: 1234.5, y: 0 }, 100).value).toBe(1234.5);
  });
  it('寸法値の表示', () => {
    expect(formatDimension(3600)).toBe('3,600');
    expect(formatDimension(1234.54)).toBe('1,234.5');
    expect(formatDimension(999.96)).toBe('1,000');
  });
});
