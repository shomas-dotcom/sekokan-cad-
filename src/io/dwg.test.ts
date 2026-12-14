import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { DWG_VERSIONS, DwgReadError, dwgVersionOf, exportDwg, importDwg, isDwg } from './dwg';
import { detectCadFormat } from './fileActions';
import { createEmptyDocument } from '../model/factory';
import type { CadDocument, Entity } from '../model/types';
import { exportDxf } from './dxfExport';

const sample = (): CadDocument => {
  const d = createEmptyDocument('DWGテスト');
  d.entities = [
    { id: 'a', layerId: 'layer_outline', type: 'line', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 0 } },
    { id: 'b', layerId: 'layer_0', type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] },
    { id: 'c', layerId: 'layer_0', type: 'circle', center: { x: 2500, y: 1500 }, radius: 800 },
    { id: 'd', layerId: 'layer_center', type: 'arc', center: { x: 0, y: 0 }, radius: 1000, startAngle: 0, endAngle: Math.PI / 2 },
    { id: 'e', layerId: 'layer_text', type: 'text', position: { x: 100, y: 200 }, text: '駐車場 土間コン', height: 350, rotation: 0 },
    { id: 'f', layerId: 'layer_dim', type: 'dimension', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 0 }, offset: -800 },
  ];
  return d;
};
const ab = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe('DWG（AutoCAD）入出力', () => {
  it('既定は AutoCAD 2010 形式（AC1024）で書き出す', () => {
    const bytes = exportDwg(sample());
    expect(isDwg(bytes)).toBe(true);
    expect(dwgVersionOf(bytes)).toBe('AC1024');
    expect(detectCadFormat(ab(bytes))).toBe('dwg');
  });

  for (const { value } of DWG_VERSIONS) {
    it(`${value}：書出し → 読込で座標(mm)・半径・角度・日本語・レイヤーが保たれる`, () => {
      const res = importDwg(ab(exportDwg(sample(), value)));
      expect(res.version).toBe(value);
      const { doc } = res;
      expect(doc.entities.some((e) => e.type === 'line' && e.p1.x === 0 && e.p1.y === 0 && e.p2.x === 5000 && e.p2.y === 0)).toBe(true);
      const rect = doc.entities.find((e) => e.type === 'polyline' && e.closed) as Extract<Entity, { type: 'polyline' }>;
      expect(rect.points).toEqual([{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }]);
      expect(doc.entities.find((e) => e.type === 'circle')).toMatchObject({ center: { x: 2500, y: 1500 }, radius: 800 });
      const arc = doc.entities.find((e) => e.type === 'arc') as Extract<Entity, { type: 'arc' }>;
      expect(arc.startAngle).toBeCloseTo(0, 9);
      expect(arc.endAngle).toBeCloseTo(Math.PI / 2, 9);
      expect(doc.entities.find((e) => e.type === 'text' && e.text === '駐車場 土間コン')).toMatchObject({ position: { x: 100, y: 200 }, height: 350 });
      expect(doc.entities.some((e) => e.type === 'text' && e.text === '5,000')).toBe(true);
      expect(doc.layers.map((l) => l.name)).toEqual(expect.arrayContaining(['外形線', '中心線', '寸法', '文字']));
      expect(doc.layers.find((l) => l.name === '中心線')!.lineType).toBe('center');
    });
  }

  it('DWG 以外を DWG として読むと分かりやすいエラーになる', () => {
    const dxf = new TextEncoder().encode(exportDxf(sample()));
    expect(() => importDwg(ab(dxf))).toThrow(DwgReadError);
    expect(detectCadFormat(ab(dxf))).toBe('dxf');
    expect(detectCadFormat(ab(new TextEncoder().encode('JwwData.xxxx')))).toBe('jww');
  });
});

// AutoCAD で作られた DWG（ACadSharp のサンプル）がある場合だけ実行する
const SAMPLES = process.env.DWG_SAMPLES ?? '/tmp/dwg-samples';
describe.skipIf(!fs.existsSync(SAMPLES))('AutoCAD の実図面の読込', () => {
  it('各版の DWG を読み込める', () => {
    for (const f of fs.readdirSync(SAMPLES).filter((x) => x.endsWith('.dwg'))) {
      const { doc } = importDwg(ab(new Uint8Array(fs.readFileSync(`${SAMPLES}/${f}`))));
      expect(doc.entities.length, f).toBeGreaterThan(50);
      expect(doc.entities.some((e) => e.type === 'text'), f).toBe(true);
    }
  });
});
