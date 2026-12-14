import { describe, expect, it } from 'vitest';
import { exportDxf } from './dxfExport';
import { decodeDxf, importDxf, stripMText, unitFactor } from './dxfImport';
import { createEmptyDocument } from '../model/factory';
import type { CadDocument } from '../model/types';

const sample = (): CadDocument => {
  const d = createEmptyDocument('DXFテスト');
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

describe('DXF 入出力', () => {
  it('書出し → 読込で図形・座標・日本語が保たれる', () => {
    const text = exportDxf(sample());
    expect(text).toContain('AC1021');
    const { doc, counts } = importDxf(text);
    const line = doc.entities.find((e) => e.type === 'line' && e.p2.x === 5000 && e.p1.y === 0 && e.p2.y === 0);
    expect(line).toBeTruthy();
    const rect = doc.entities.find((e) => e.type === 'polyline' && e.closed);
    expect(rect && rect.type === 'polyline' && rect.points).toEqual([{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }]);
    const c = doc.entities.find((e) => e.type === 'circle');
    expect(c).toMatchObject({ center: { x: 2500, y: 1500 }, radius: 800 });
    const arc = doc.entities.find((e) => e.type === 'arc');
    expect(arc && arc.type === 'arc' && arc.startAngle).toBeCloseTo(0);
    expect(arc && arc.type === 'arc' && arc.endAngle).toBeCloseTo(Math.PI / 2);
    const t = doc.entities.find((e) => e.type === 'text' && e.text === '駐車場 土間コン');
    expect(t).toMatchObject({ position: { x: 100, y: 200 }, height: 350 });
    // 寸法は線と文字に分解（寸法値 5,000 が文字で残る）
    expect(doc.entities.some((e) => e.type === 'text' && e.text === '5,000')).toBe(true);
    expect(doc.layers.map((l) => l.name)).toEqual(expect.arrayContaining(['外形線', '中心線', '寸法', '文字']));
    expect(doc.layers.find((l) => l.name === '中心線')!.lineType).toBe('center');
    expect(counts.line).toBeGreaterThan(0);
    // 元のレイヤーに入る
    const outline = doc.layers.find((l) => l.name === '外形線')!;
    expect(line!.layerId).toBe(outline.id);
  });
  it('単位換算（$INSUNITS）', () => {
    expect(unitFactor(6)).toBe(1000);
    expect(unitFactor(4)).toBe(1);
    expect(unitFactor(undefined)).toBe(1);
    expect(unitFactor(5)).toBe(10);
  });
  it('単位がメートルの DXF は mm に換算', () => {
    const text = exportDxf(sample()).replace(/\$INSUNITS\r?\n\s*70\r?\n\s*4/, (m) => m.replace(/4$/, '6'));
    const { doc } = importDxf(text);
    const c = doc.entities.find((e) => e.type === 'circle');
    expect(c).toMatchObject({ radius: 800_000 });
  });
  it('Shift_JIS（ANSI_932）の古い DXF を読める', () => {
    const body = '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$DWGCODEPAGE\n3\nANSI_932\n0\nENDSEC\n';
    // 「排水」を Shift_JIS で
    const sjis = new Uint8Array([0x94, 0x72, 0x90, 0x85]);
    const enc = new TextEncoder().encode(body);
    const buf = new Uint8Array(enc.length + sjis.length);
    buf.set(enc); buf.set(sjis, enc.length);
    expect(decodeDxf(buf.buffer)).toContain('排水');
  });
  it('MTEXT 書式コードの除去', () => {
    expect(stripMText('{\\fMS Gothic|b0;側溝}\\PU型 %%c300')).toBe('側溝 U型 φ300');
  });
});

describe('DXF の SOLID（塗りつぶし）', () => {
  it('塗りつぶしハッチングとして取り込み、面積を数量に使える', () => {
    const solid = (pts: number[][]) => ['0', 'SOLID', '8', '舗装', ...pts.flatMap((p, i) => [`1${i}`, String(p[0]), `2${i}`, String(p[1]), `3${i}`, '0'])];
    const text = ['0', 'SECTION', '2', 'ENTITIES',
      ...solid([[0, 0], [4000, 0], [0, 2000], [4000, 2000]]), // 四角形（点1,2,4,3 の順）
      ...solid([[0, 0], [1000, 0], [0, 1000], [0, 1000]]), // 三角形
      '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const { doc } = importDxf(text);
    const hs = doc.entities.filter((e) => e.type === 'hatch');
    expect(hs).toHaveLength(2);
    const areas = hs.map((h) => (h.type === 'hatch' && h.boundary.kind === 'polygon' ? Math.abs(h.boundary.points.reduce((s, p, i, a) => s + p.x * a[(i + 1) % a.length].y - a[(i + 1) % a.length].x * p.y, 0) / 2) : 0));
    expect(areas).toEqual([8_000_000, 500_000]);
    expect(doc.layers.some((l) => l.name === '舗装')).toBe(true);
  });
});
