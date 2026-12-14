import { describe, expect, it } from 'vitest';
import { FileFormatError, parseDocument, serializeDocument } from './jsonFormat';
import { createEmptyDocument } from '../model/factory';
import type { CadDocument } from '../model/types';

const sample = (): CadDocument => {
  const d = createEmptyDocument('テスト図面');
  d.settings.scale = 50;
  d.layers[1].visible = false;
  d.layers[2].color = '#ff8800';
  d.currentLayerId = d.layers[1].id;
  d.meta.sekono = { projectId: 'P-001' };
  d.entities = [
    { id: 'a', layerId: 'layer_0', type: 'line', p1: { x: 0.1, y: -2.5 }, p2: { x: 12345.678, y: 9 } },
    { id: 'b', layerId: 'layer_outline', type: 'polyline', closed: true, shape: 'rectangle', points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] },
    { id: 'c', layerId: 'layer_0', type: 'circle', center: { x: 1, y: 2 }, radius: 300 },
    { id: 'd', layerId: 'layer_0', type: 'arc', center: { x: 0, y: 0 }, radius: 100, startAngle: 0.5, endAngle: 2.5 },
    { id: 'e', layerId: 'layer_text', type: 'text', position: { x: 10, y: 20 }, text: '駐車場 土間コン t=100', height: 350, rotation: 0 },
    { id: 'f', layerId: 'layer_dim', type: 'dimension', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 0 }, offset: -800 },
  ];
  return d;
};

describe('保存・復元（独自JSON形式）', () => {
  it('保存して読み込むと完全に同じ図面に戻る', () => {
    const d = sample();
    const restored = parseDocument(serializeDocument(d));
    expect(restored).toEqual(d);
  });
  it('2回往復しても変化しない', () => {
    const once = serializeDocument(parseDocument(serializeDocument(sample())));
    expect(serializeDocument(parseDocument(once))).toBe(once);
  });
  it('ファイルには形式名・バージョン・単位(mm)が入る', () => {
    const j = JSON.parse(serializeDocument(sample()));
    expect(j.format).toBe('sekono-cad');
    expect(j.version).toBe(3);
    expect(j.units).toBe('mm');
  });
  it('壊れたファイルはわかりやすいエラー', () => {
    expect(() => parseDocument('{')).toThrow(FileFormatError);
    expect(() => parseDocument('{"format":"other"}')).toThrow('SEKONO CAD の図面ファイルではありません');
    const j = JSON.parse(serializeDocument(sample()));
    j.version = 99;
    expect(() => parseDocument(JSON.stringify(j))).toThrow('対応していないファイルバージョン');
  });
  it('第1段階（v1）のファイルも読める（数量設定は既定値）', () => {
    const j = JSON.parse(serializeDocument(sample()));
    j.version = 1;
    delete j.document.quantitySettings;
    const d = parseDocument(JSON.stringify(j));
    expect(d.quantitySettings.concrete.lossRate).toBe(0.05);
    expect(d.entities).toHaveLength(6);
  });
  it('数量設定・新しい図形も保存復元できる', () => {
    const d = sample();
    d.quantitySettings.block.pitchLength = 500;
    d.entities.push(
      { id: 'g', layerId: 'layer_0', type: 'hatch', pattern: 'dots', spacing: 2, angle: 0.3, boundary: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }] } },
      { id: 'h', layerId: 'layer_dim', type: 'angularDim', center: { x: 0, y: 0 }, startAngle: 0, endAngle: 1, radius: 500 },
      { id: 'i', layerId: 'layer_dim', type: 'radialDim', center: { x: 0, y: 0 }, radius: 300, angle: 0.5, diameter: true },
      { id: 'j', layerId: 'layer_dim', type: 'dimension', p1: { x: 0, y: 0 }, p2: { x: 10, y: 20 }, offset: 5, orientation: 'vertical' },
    );
    expect(parseDocument(serializeDocument(d))).toEqual(d);
  });
  it('v3：見積（図面連携付き）とレイヤーの3D高さを保存復元・v2 は空の見積で読込', () => {
    const d = sample();
    d.layers[0].height3d = 1200;
    d.layers[0].base3d = 0;
    d.estimate = { title: '外構工事', client: '山田様', overheadRate: 0.1, taxRate: 0.1, items: [
      { id: 'e1', name: 'コンクリート', spec: 't=100mm', quantity: 2.4, unit: 'm³', unitPrice: 20000, costPrice: 15000, basis: '24m² × 0.1m',
        source: { work: 'concrete', params: { thickness: 100 }, line: '設計数量', entityIds: ['a'] } },
      { id: 'e2', name: '運搬費', spec: '', quantity: 1, unit: '式', unitPrice: 30000, costPrice: 25000, basis: '手入力' },
    ] };
    expect(parseDocument(serializeDocument(d))).toEqual(d);
    const j = JSON.parse(serializeDocument(sample()));
    j.version = 2;
    delete j.document.estimate;
    expect(parseDocument(JSON.stringify(j)).estimate.items).toEqual([]);
  });
  it('存在しないレイヤーを参照する図形は拒否', () => {
    const j = JSON.parse(serializeDocument(sample()));
    j.document.entities[0].layerId = 'nope';
    expect(() => parseDocument(JSON.stringify(j))).toThrow(FileFormatError);
  });
  it('不正な座標は拒否', () => {
    const j = JSON.parse(serializeDocument(sample()));
    j.document.entities[0].p1.x = 'abc';
    expect(() => parseDocument(JSON.stringify(j))).toThrow('図形1の形式が正しくありません');
  });
});
