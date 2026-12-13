import { describe, expect, it } from 'vitest';
import { fitBox, screenToWorld, worldToScreen, zoomAt, pan, type Viewport } from './viewport';
import { distance } from './vec';

const v: Viewport = { originX: 100, originY: 500, zoom: 0.1 };

describe('座標変換（画面px ⇔ 図面mm）', () => {
  it('図面原点は originX/originY に表示される', () => {
    expect(worldToScreen(v, { x: 0, y: 0 })).toEqual({ x: 100, y: 500 });
  });
  it('図面のY軸は上向き、画面のY軸は下向き', () => {
    const s = worldToScreen(v, { x: 1000, y: 2000 });
    expect(s.x).toBeCloseTo(200);
    expect(s.y).toBeCloseTo(300);
  });
  it('往復変換で元の座標に戻る', () => {
    const p = { x: 12345.678, y: -9876.5 };
    const back = screenToWorld(v, worldToScreen(v, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });
  it('拡大縮小しても図面上の寸法は変わらない', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 3000, y: 4000 };
    const z = zoomAt(v, { x: 400, y: 300 }, 7.3);
    const sa = worldToScreen(z, a);
    const sb = worldToScreen(z, b);
    expect(distance(screenToWorld(z, sa), screenToWorld(z, sb))).toBeCloseTo(5000, 6);
    // 画面上の長さは倍率に比例
    expect(distance(sa, sb)).toBeCloseTo(5000 * v.zoom * 7.3, 6);
  });
  it('ホイール拡大はカーソル位置の図面座標を固定する', () => {
    const anchor = { x: 321, y: 123 };
    const before = screenToWorld(v, anchor);
    const after = screenToWorld(zoomAt(v, anchor, 1.2), anchor);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });
  it('パンは倍率を変えない', () => {
    const p = pan(v, 10, -20);
    expect(p.zoom).toBe(v.zoom);
    expect(worldToScreen(p, { x: 0, y: 0 })).toEqual({ x: 110, y: 480 });
  });
  it('全体表示で範囲が画面内に収まる', () => {
    const f = fitBox({ minX: 0, minY: 0, maxX: 20000, maxY: 10000 }, 1000, 600, 40);
    const tl = worldToScreen(f, { x: 0, y: 10000 });
    const br = worldToScreen(f, { x: 20000, y: 0 });
    expect(tl.x).toBeGreaterThanOrEqual(40 - 1e-9);
    expect(br.x).toBeLessThanOrEqual(960 + 1e-9);
    expect(tl.y).toBeGreaterThanOrEqual(40 - 1e-9);
    expect(br.y).toBeLessThanOrEqual(560 + 1e-9);
  });
});
