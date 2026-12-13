import { describe, expect, it } from 'vitest';
import { applyOperations, OperationError } from './operations';
import { createEmptyDocument } from './factory';
import { findSnap, applyOrtho } from './snap';
import type { Entity } from './types';

const L = 'layer_0';

describe('図面操作', () => {
  it('追加・移動・削除が元の図面を変更しない', () => {
    const d0 = createEmptyDocument();
    const line: Entity = { id: 'a', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } };
    const d1 = applyOperations(d0, [{ op: 'addEntities', entities: [line] }]);
    const d2 = applyOperations(d1, [{ op: 'translateEntities', ids: ['a'], delta: { x: 10, y: 20 } }]);
    expect(d0.entities).toHaveLength(0);
    expect(d1.entities[0]).toEqual(line);
    expect(d2.entities[0]).toMatchObject({ p1: { x: 10, y: 20 }, p2: { x: 110, y: 20 } });
    expect(applyOperations(d2, [{ op: 'deleteEntities', ids: ['a'] }]).entities).toHaveLength(0);
  });
  it('図形のあるレイヤーは削除できない', () => {
    const d = applyOperations(createEmptyDocument(), [{ op: 'addEntities', entities: [
      { id: 'a', layerId: L, type: 'circle', center: { x: 0, y: 0 }, radius: 1 }] }]);
    expect(() => applyOperations(d, [{ op: 'deleteLayer', id: L }])).toThrow(OperationError);
  });
});

describe('スナップ', () => {
  const es: Entity[] = [
    { id: 'h', layerId: L, type: 'line', p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 } },
    { id: 'v', layerId: L, type: 'line', p1: { x: 300, y: -500 }, p2: { x: 300, y: 500 } },
    { id: 'c', layerId: L, type: 'circle', center: { x: 5000, y: 5000 }, radius: 200 },
  ];
  it('端点', () => expect(findSnap(es, { x: 995, y: 3 }, 20)).toMatchObject({ kind: 'endpoint', point: { x: 1000, y: 0 } }));
  it('中点', () => expect(findSnap(es, { x: 505, y: 2 }, 20)).toMatchObject({ kind: 'midpoint', point: { x: 500, y: 0 } }));
  it('交点', () => expect(findSnap(es, { x: 304, y: 4 }, 20)).toMatchObject({ kind: 'intersection', point: { x: 300, y: 0 } }));
  it('中心', () => expect(findSnap(es, { x: 5005, y: 4995 }, 20)).toMatchObject({ kind: 'center', point: { x: 5000, y: 5000 } }));
  it('吸着距離外は null', () => expect(findSnap(es, { x: 700, y: 300 }, 20)).toBeNull());
  it('直交モード', () => {
    expect(applyOrtho({ x: 0, y: 0 }, { x: 100, y: 30 })).toEqual({ x: 100, y: 0 });
    expect(applyOrtho({ x: 0, y: 0 }, { x: 10, y: -80 })).toEqual({ x: 0, y: -80 });
  });
});
