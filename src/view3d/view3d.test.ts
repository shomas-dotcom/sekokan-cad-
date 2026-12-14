import { describe, expect, it } from 'vitest';
import { buildSolids, solidVolume, solidsExtents, WALL_THICKNESS } from './build';
import { createEmptyDocument } from '../model/factory';
import type { CadDocument } from '../model/types';

const doc = (): CadDocument => {
  const d = createEmptyDocument();
  d.layers.push(
    { id: 'L_block', name: 'ブロック塀', color: '#ff8a65', lineType: 'continuous', lineWeight: 0.5, visible: true },
    { id: 'L_house', name: '建物', color: '#ffd54f', lineType: 'continuous', lineWeight: 0.5, visible: true, height3d: 2800, base3d: 400 },
  );
  d.entities = [
    { id: 'wall', layerId: 'L_block', type: 'line', p1: { x: 0, y: 0 }, p2: { x: 10000, y: 0 } },
    { id: 'house', layerId: 'L_house', type: 'polyline', closed: true, points: [{ x: 0, y: 2000 }, { x: 8000, y: 2000 }, { x: 8000, y: 8000 }, { x: 0, y: 8000 }] },
    { id: 'flat', layerId: 'layer_0', type: 'circle', center: { x: 0, y: 0 }, radius: 500 },
    { id: 'txt', layerId: 'layer_0', type: 'text', position: { x: 0, y: 0 }, text: 'A', height: 300, rotation: 0 },
    { id: 'pave', layerId: 'layer_0', type: 'hatch', pattern: 'lines', spacing: 3, angle: 0, boundary: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] } },
  ];
  return d;
};

describe('2D → 3D 変換', () => {
  it('レイヤーの高さで立ち上げ（初期値：ブロック塀 1.2m、指定：建物 2.8m・下端0.4m）', () => {
    const s = buildSolids(doc());
    const wall = s.find((x) => x.entityId === 'wall')!;
    expect(wall).toMatchObject({ kind: 'wall', base: 0, height: 1200, thickness: WALL_THICKNESS });
    const house = s.find((x) => x.entityId === 'house')!;
    expect(house).toMatchObject({ kind: 'prism', base: 400, height: 2800 });
    expect(s.find((x) => x.entityId === 'flat')?.kind).toBe('flatLine');
    expect(s.find((x) => x.entityId === 'pave')?.kind).toBe('flatFill');
    expect(s.some((x) => x.entityId === 'txt')).toBe(false);
  });
  it('体積 = 底面積 × 高さ / 延長 × 厚さ × 高さ（mm³）', () => {
    const s = buildSolids(doc());
    expect(solidVolume(s.find((x) => x.entityId === 'house')!)).toBe(8000 * 6000 * 2800);
    expect(solidVolume(s.find((x) => x.entityId === 'wall')!)).toBe(10000 * 150 * 1200);
    expect(solidsExtents(s)).toEqual({ minX: -500, minY: -500, minZ: 0, maxX: 10000, maxY: 8000, maxZ: 3200 });
  });
  it('非表示レイヤーは出さない', () => {
    const d = doc();
    d.layers.find((l) => l.id === 'L_house')!.visible = false;
    expect(buildSolids(d).some((x) => x.entityId === 'house')).toBe(false);
  });
});
