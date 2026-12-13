import { describe, expect, it } from 'vitest';
import { arcFrom3Points, circleFrom3Points, distancePointToSegment } from './measure';
import { circleCircle, segmentCircle, segmentSegment } from './intersect';
import { arcSweep } from './measure';

describe('図形計算', () => {
  it('点と線分の距離', () => {
    expect(distancePointToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distancePointToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });
  it('3点を通る円', () => {
    const c = circleFrom3Points({ x: 1000, y: 0 }, { x: 0, y: 1000 }, { x: -1000, y: 0 })!;
    expect(c.center.x).toBeCloseTo(0);
    expect(c.center.y).toBeCloseTo(0);
    expect(c.radius).toBeCloseTo(1000);
    expect(circleFrom3Points({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
  });
  it('3点円弧は通過点を含む向きになる', () => {
    const upper = arcFrom3Points({ x: 1000, y: 0 }, { x: 0, y: 1000 }, { x: -1000, y: 0 })!;
    expect(arcSweep(upper)).toBeCloseTo(Math.PI);
    expect(upper.startAngle).toBeCloseTo(0);
    const lower = arcFrom3Points({ x: 1000, y: 0 }, { x: 0, y: -1000 }, { x: -1000, y: 0 })!;
    expect(arcSweep(lower)).toBeCloseTo(Math.PI);
    expect(Math.cos(lower.startAngle)).toBeCloseTo(-1);
  });
  it('線分の交点', () => {
    expect(segmentSegment({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toEqual({ x: 5, y: 5 });
    expect(segmentSegment({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 5, y: 0 }, { x: 6, y: 1 })).toBeNull();
  });
  it('線分と円・円同士の交点', () => {
    const pts = segmentCircle({ x: -20, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 0 }, 10);
    expect(pts.map((p) => Math.round(p.x)).sort((a, b) => a - b)).toEqual([-10, 10]);
    const cc = circleCircle({ x: 0, y: 0 }, 5, { x: 8, y: 0 }, 5);
    expect(cc).toHaveLength(2);
    expect(cc[0].x).toBeCloseTo(4);
  });
});
