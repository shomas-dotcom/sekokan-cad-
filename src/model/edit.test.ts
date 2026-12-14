import { describe, expect, it } from 'vitest';
import { moveGrip, rotateEntity, translateEntity } from './entityGeometry';
import { offsetEntity } from '../commands/tools/modifyTools';
import type { Entity } from './types';

const L = 'layer_0';

describe('図形の編集', () => {
  it('長方形を90度回転しても面積の形は保たれる', () => {
    const r: Entity = { id: 'r', layerId: L, type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1000 }, { x: 0, y: 1000 }] };
    const rr = rotateEntity(r, { x: 0, y: 0 }, Math.PI / 2) as typeof r;
    expect(rr.points[1].x).toBeCloseTo(0);
    expect(rr.points[1].y).toBeCloseTo(2000);
  });
  it('文字・円弧は回転角も変わる', () => {
    const t: Entity = { id: 't', layerId: L, type: 'text', position: { x: 100, y: 0 }, text: 'a', height: 100, rotation: 0 };
    expect((rotateEntity(t, { x: 0, y: 0 }, Math.PI / 2) as typeof t).rotation).toBeCloseTo(Math.PI / 2);
  });
  it('ハッチングの移動', () => {
    const h: Entity = { id: 'h', layerId: L, type: 'hatch', pattern: 'solid', spacing: 3, angle: 0, boundary: { kind: 'circle', center: { x: 0, y: 0 }, radius: 10 } };
    const m = translateEntity(h, { x: 5, y: 6 }) as typeof h;
    expect(m.boundary.kind === 'circle' && m.boundary.center).toEqual({ x: 5, y: 6 });
  });
  it('グリップ：直線の端点・円の半径・寸法の離れ', () => {
    const l: Entity = { id: 'l', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } };
    expect((moveGrip(l, 1, { x: 300, y: 50 }) as typeof l).p2).toEqual({ x: 300, y: 50 });
    expect((moveGrip(l, 2, { x: 60, y: 10 }) as typeof l).p1).toEqual({ x: 10, y: 10 });
    const c: Entity = { id: 'c', layerId: L, type: 'circle', center: { x: 0, y: 0 }, radius: 100 };
    expect((moveGrip(c, 1, { x: 0, y: 250 }) as typeof c).radius).toBe(250);
    const d: Entity = { id: 'd', layerId: L, type: 'dimension', p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 }, offset: 100, orientation: 'horizontal' };
    expect((moveGrip(d, 2, { x: 500, y: -700 }) as typeof d).offset).toBe(-700);
  });
  it('オフセット：円の内側・外側', () => {
    const c: Entity = { id: 'c', layerId: L, type: 'circle', center: { x: 0, y: 0 }, radius: 1000 };
    expect(offsetEntity(c, 200, { x: 0, y: 500 })).toMatchObject({ radius: 800 });
    expect(offsetEntity(c, 200, { x: 0, y: 1500 })).toMatchObject({ radius: 1200 });
    expect(offsetEntity(c, 2000, { x: 0, y: 10 })).toBeNull();
  });
  it('オフセット：直線はクリック側へ', () => {
    const l: Entity = { id: 'l', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 } };
    expect(offsetEntity(l, 300, { x: 500, y: -50 })).toMatchObject({ p1: { x: 0, y: -300 }, p2: { x: 1000, y: -300 } });
  });
});
