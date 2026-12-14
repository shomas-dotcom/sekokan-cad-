import { describe, expect, it } from 'vitest';
import { offsetPolyline } from './offset';
import { rotatePoint } from './transform';
import { curveLength, extendCurve, trimCurve, type Curve } from './curve';
import { computeDimension, computeRadialDimension, angularValueDeg } from './dimension';
import type { Primitive } from './intersect';

const seg = (ax: number, ay: number, bx: number, by: number): Primitive => ({ kind: 'segment', a: { x: ax, y: ay }, b: { x: bx, y: by } });

describe('回転', () => {
  it('90度回転', () => {
    const p = rotatePoint({ x: 1000, y: 0 }, { x: 0, y: 0 }, Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1000);
  });
});

describe('オフセット', () => {
  it('直線を左へ500mm', () => {
    const [a, b] = offsetPolyline([{ x: 0, y: 0 }, { x: 3000, y: 0 }], false, 500);
    expect(a).toEqual({ x: 0, y: 500 });
    expect(b).toEqual({ x: 3000, y: 500 });
  });
  it('長方形を外側へ100mm（角は直角のまま）', () => {
    // 反時計回りの長方形：右側（負）が外側
    const pts = offsetPolyline([{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1000 }, { x: 0, y: 1000 }], true, -100);
    expect(pts[0].x).toBeCloseTo(-100); expect(pts[0].y).toBeCloseTo(-100);
    expect(pts[2].x).toBeCloseTo(2100); expect(pts[2].y).toBeCloseTo(1100);
  });
});

describe('トリム', () => {
  const line: Curve = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], closed: false };
  const cutters = [seg(400, -100, 400, 100), seg(700, -100, 700, 100)];
  it('2本の切り取りエッジの間をクリック → 両側が残る', () => {
    const res = trimCurve(line, cutters, { x: 550, y: 5 })!;
    expect(res).toHaveLength(2);
    expect(curveLength(res[0])).toBeCloseTo(400);
    expect(curveLength(res[1])).toBeCloseTo(300);
  });
  it('端側をクリック → 端から交点までを削除', () => {
    const res = trimCurve(line, cutters, { x: 900, y: 0 })!;
    expect(res).toHaveLength(1);
    expect(res[0].kind === 'poly' && res[0].pts[1].x).toBeCloseTo(700);
  });
  it('交点がなければ null', () => {
    expect(trimCurve(line, [seg(5000, 0, 5000, 10)], { x: 500, y: 0 })).toBeNull();
  });
  it('円を2本の線でトリム → 円弧が残る', () => {
    const circle: Curve = { kind: 'arc', center: { x: 0, y: 0 }, r: 1000, start: 0, sweep: Math.PI * 2, closed: true };
    const res = trimCurve(circle, [seg(-2000, 0, 2000, 0)], { x: 0, y: 1000 })!;
    expect(res).toHaveLength(1);
    expect(res[0].kind).toBe('arc');
    expect(curveLength(res[0])).toBeCloseTo(Math.PI * 1000);
  });
});

describe('延長', () => {
  it('直線を境界線まで延長', () => {
    const line: Curve = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], closed: false };
    const res = extendCurve(line, [seg(2500, -500, 2500, 500)], { x: 900, y: 0 })!;
    expect(res.kind === 'poly' && res.pts[1]).toEqual({ x: 2500, y: 0 });
  });
  it('始点側の延長', () => {
    const line: Curve = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], closed: false };
    const res = extendCurve(line, [seg(-300, -500, -300, 500)], { x: 100, y: 0 })!;
    expect(res.kind === 'poly' && res.pts[0].x).toBeCloseTo(-300);
  });
  it('境界がなければ null', () => {
    const line: Curve = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], closed: false };
    expect(extendCurve(line, [seg(500, 100, 600, 100)], { x: 900, y: 0 })).toBeNull();
  });
  it('円弧を延長', () => {
    const arc: Curve = { kind: 'arc', center: { x: 0, y: 0 }, r: 1000, start: 0, sweep: Math.PI / 4, closed: false };
    const res = extendCurve(arc, [seg(0, 0, 0, 2000)], { x: 700, y: 700 })!;
    expect(res.kind === 'arc' && res.sweep).toBeCloseTo(Math.PI / 2);
  });
});

describe('寸法（水平・垂直・角度・半径）', () => {
  it('水平寸法はX方向の距離', () => {
    const g = computeDimension({ x: 0, y: 0 }, { x: 3000, y: 4000 }, -500, 0, 0, 'horizontal');
    expect(g.value).toBe(3000);
    expect(g.dimStart.y).toBe(-500);
    expect(g.dimEnd.y).toBe(-500);
  });
  it('垂直寸法はY方向の距離', () => {
    const g = computeDimension({ x: 0, y: 0 }, { x: 3000, y: 4000 }, 3500, 0, 0, 'vertical');
    expect(g.value).toBe(4000);
    expect(g.dimEnd.x).toBe(3500);
  });
  it('角度寸法', () => {
    expect(angularValueDeg(0, Math.PI / 2)).toBeCloseTo(90);
    expect(angularValueDeg(Math.PI / 2, 0)).toBeCloseTo(270);
  });
  it('半径・直径寸法の値', () => {
    expect(computeRadialDimension({ x: 0, y: 0 }, 500, 0, false).label).toBe('R500');
    expect(computeRadialDimension({ x: 0, y: 0 }, 500, 0, true).label).toBe('φ1,000');
  });
});
