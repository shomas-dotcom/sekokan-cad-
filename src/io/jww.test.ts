import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { initSync, isJwwFile, newJwwDocument, readDocument, toJwwBytes } from './vendor/ezjww/ezjww.js';
import {
  colorRefToHex, documentToJww, estimateTextWidth, hexToColorRef, jwLayerLabel, jwwToDocument, nearestPenColor, penStyleToLineType, triangulate,
  type JwwReadDocument, type JwwWriteDocument,
} from './jww';
import { createEmptyDocument } from '../model/factory';
import type { CadDocument, Entity } from '../model/types';
import { polygonArea, totalArea } from '../quantity/area';

beforeAll(() => {
  initSync({ module: fs.readFileSync(new URL('./vendor/ezjww/ezjww_bg.wasm', import.meta.url)) });
});

const sample = (): CadDocument => {
  const d = createEmptyDocument('JWWテスト');
  d.settings = { ...d.settings, scale: 100 };
  d.entities = [
    { id: 'a', layerId: 'layer_outline', type: 'line', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 0 } },
    { id: 'b', layerId: 'layer_0', type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] },
    { id: 'c', layerId: 'layer_0', type: 'circle', center: { x: 2500, y: 1500 }, radius: 800 },
    { id: 'd', layerId: 'layer_center', type: 'arc', center: { x: -1000, y: 250 }, radius: 1000, startAngle: Math.PI / 4, endAngle: Math.PI },
    { id: 'e', layerId: 'layer_text', type: 'text', position: { x: 100, y: 200 }, text: '駐車場 土間コン', height: 350, rotation: Math.PI / 2 },
    { id: 'f', layerId: 'layer_dim', type: 'dimension', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 0 }, offset: -800 },
  ];
  return d;
};

/** 書出し → JWW バイト列 → ezjww で読込 → 図面データ */
const roundTrip = (doc: CadDocument) => {
  const { jww, report } = documentToJww(doc, newJwwDocument() as JwwWriteDocument);
  const bytes = toJwwBytes(jww);
  expect(isJwwFile(bytes)).toBe(true);
  return { ...jwwToDocument(readDocument(bytes) as JwwReadDocument), report, bytes };
};
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('JWW（Jw_cad）入出力', () => {
  it('書き出した JWW は Jw_cad 形式（JwwData. 版700）で、縮尺・用紙が入る', () => {
    const { bytes, report } = roundTrip(sample());
    expect(new TextDecoder('latin1').decode(bytes.subarray(0, 8))).toBe('JwwData.');
    expect(new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true)).toBe(700);
    // 実寸 5000mm / 1:100 = 用紙上 50mm → A4 に収まる
    expect(report.paperSize).toBe(4);
    const raw = readDocument(bytes) as JwwReadDocument;
    expect(raw.header.layer_groups.every((g) => g.scale === 100)).toBe(true);
  });

  it('書出し → 読込で座標(mm)・半径・角度・日本語文字・レイヤー名が保たれる', () => {
    const { doc } = roundTrip(sample());
    const lines = doc.entities.filter((e): e is Extract<Entity, { type: 'line' }> => e.type === 'line');
    const l = lines.find((e) => Math.abs(e.p2.x - 5000) < 1e-6 && Math.abs(e.p1.x) < 1e-6 && Math.abs(e.p1.y) < 1e-6 && Math.abs(e.p2.y) < 1e-6);
    expect(l).toBeTruthy();
    const c = doc.entities.find((e) => e.type === 'circle');
    expect(c && c.type === 'circle' && c.radius).toBeCloseTo(800, 6);
    near((c as Extract<Entity, { type: 'circle' }>).center, { x: 2500, y: 1500 });
    const arc = doc.entities.find((e) => e.type === 'arc') as Extract<Entity, { type: 'arc' }>;
    expect(arc.radius).toBeCloseTo(1000, 6);
    expect(arc.startAngle).toBeCloseTo(Math.PI / 4, 9);
    expect(arc.endAngle).toBeCloseTo(Math.PI, 9);
    near(arc.center, { x: -1000, y: 250 });
    const t = doc.entities.find((e) => e.type === 'text' && e.text === '駐車場 土間コン') as Extract<Entity, { type: 'text' }>;
    expect(t.height).toBeCloseTo(350, 6);
    expect(t.rotation).toBeCloseTo(Math.PI / 2, 9);
    near(t.position, { x: 100, y: 200 });
    // 寸法は線と文字に分解（寸法値が文字で残る）
    expect(doc.entities.some((e) => e.type === 'text' && e.text === '5,000')).toBe(true);
    const names = doc.layers.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['0-1 外形線', '0-2 中心線', '0-3 寸法', '0-4 文字']));
    expect(doc.layers.find((x) => x.name === '0-2 中心線')!.lineType).toBe('center');
    expect(doc.settings.scale).toBe(100);
  });

  it('閉じた連続線は4本の線になり、全長（延長）が変わらない', () => {
    const d = createEmptyDocument();
    d.entities = [{ id: 'b', layerId: 'layer_0', type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] }];
    const { doc } = roundTrip(d);
    const lines = doc.entities.filter((e): e is Extract<Entity, { type: 'line' }> => e.type === 'line');
    expect(lines).toHaveLength(4);
    expect(lines.reduce((s, e) => s + Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y), 0)).toBeCloseTo(16000, 6);
  });

  it('塗りつぶしハッチングは Jw のソリッドになり、読み戻した面積が一致する（凹形状含む）', () => {
    const d = createEmptyDocument();
    const L = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 2000 }, { x: 2000, y: 2000 }, { x: 2000, y: 5000 }, { x: 0, y: 5000 }];
    d.entities = [{ id: 'h', layerId: 'layer_0', type: 'hatch', boundary: { kind: 'polygon', points: L }, pattern: 'solid', spacing: 2, angle: 0, color: '#808080' }];
    const { doc, report } = roundTrip(d);
    expect(report.counts.SOLID).toBeGreaterThanOrEqual(4);
    const hatches = doc.entities.filter((e) => e.type === 'hatch');
    expect(totalArea(hatches)).toBeCloseTo(polygonArea(L), 3); // 18,000,000 mm²（18㎡）
    expect(hatches.every((h) => h.type === 'hatch' && h.color === '#808080')).toBe(true);
  });

  it('縮尺 1/1 でも 1/500 でも実寸 mm が変わらない', () => {
    for (const scale of [1, 500]) {
      const d = createEmptyDocument();
      d.settings = { ...d.settings, scale };
      d.entities = [{ id: 'a', layerId: 'layer_0', type: 'line', p1: { x: 12345.678, y: -9876.5 }, p2: { x: 0.25, y: 100 } }];
      const { doc } = roundTrip(d);
      const l = doc.entities[0] as Extract<Entity, { type: 'line' }>;
      near(l.p1, { x: 12345.678, y: -9876.5 });
      near(l.p2, { x: 0.25, y: 100 });
      expect(doc.settings.scale).toBe(scale);
    }
  });

  it('非表示レイヤー・複数行の文字・17個以上のレイヤーを書き出せる', () => {
    const d = createEmptyDocument();
    d.layers = Array.from({ length: 20 }, (_, i) => ({ id: `L${i}`, name: `レイヤー${i}`, color: '#00ff00', lineType: 'continuous' as const, lineWeight: 0.25, visible: i !== 3 }));
    d.currentLayerId = 'L17';
    d.entities = d.layers.map((l, i) => ({ id: `e${i}`, layerId: l.id, type: 'line' as const, p1: { x: i * 100, y: 0 }, p2: { x: i * 100, y: 1000 } }));
    d.entities.push({ id: 't', layerId: 'L0', type: 'text', position: { x: 0, y: 0 }, text: '1行目\n2行目', height: 250, rotation: 0 });
    const { doc, bytes } = roundTrip(d);
    const raw = readDocument(bytes) as JwwReadDocument;
    expect(raw.header.write_layer_group).toBe(1);
    expect(raw.header.layer_groups[1].write_layer).toBe(1);
    expect(raw.header.layer_groups[1].layers[1].name).toBe('レイヤー17');
    expect(raw.header.layer_groups[0].layers[3].state).toBe(0);
    expect(doc.layers.find((l) => l.name === '0-3 レイヤー3')!.visible).toBe(false);
    expect(doc.layers.find((l) => l.name === '1-1 レイヤー17')).toBeTruthy();
    expect(doc.entities.filter((e) => e.type === 'text').map((e) => e.type === 'text' && e.text)).toEqual(['1行目', '2行目']);
  });
});

describe('JWW 変換の部品', () => {
  it('色（COLORREF ⇔ #RRGGBB）と線色・線種の対応', () => {
    expect(colorRefToHex(0x0000ff)).toBe('#ff0000');
    expect(hexToColorRef('#00ff80')).toBe(0x80ff00);
    expect(nearestPenColor('#ffffff')).toBe(2);
    expect(nearestPenColor('#00ff00')).toBe(3);
    expect(nearestPenColor('#ff0000')).toBe(8);
    expect(penStyleToLineType(1)).toBe('continuous');
    expect(penStyleToLineType(5)).toBe('center');
    expect(jwLayerLabel(0, 10, '')).toBe('0-A');
    expect(jwLayerLabel(15, 2, ' 平面 ')).toBe('F-2 平面');
  });
  it('文字幅の概算（全角1・半角0.5）', () => {
    expect(estimateTextWidth('土間ABC', 3, 0)).toBeCloseTo(3 * 2 + 1.5 * 3);
  });
  it('三角形分割の面積合計 = 多角形の面積', () => {
    const pts = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 2, y: 1 }, { x: 0, y: 4 }];
    const tris = triangulate(pts);
    expect(tris).toHaveLength(3);
    expect(tris.reduce((s, t) => s + polygonArea(t), 0)).toBeCloseTo(polygonArea(pts));
  });
});

// Jw_cad で作られた実際の図面（ezjww のサンプル）が手元にある場合だけ実行する
const SAMPLES = process.env.JWW_SAMPLES ?? '/home/user/monozukuri-ai/ezjww/jww_samples';
describe.skipIf(!fs.existsSync(SAMPLES))('Jw_cad の実図面の読込', () => {
  it('すべて読み込め、線・文字が取り込まれる', () => {
    for (const f of fs.readdirSync(SAMPLES).filter((x) => x.endsWith('.jww'))) {
      const raw = readDocument(new Uint8Array(fs.readFileSync(`${SAMPLES}/${f}`))) as JwwReadDocument;
      const { doc, counts } = jwwToDocument(raw, f);
      expect(doc.entities.length, f).toBeGreaterThan(0);
      expect(counts.line ?? 0, f).toBeGreaterThan(0);
      expect(doc.entities.every((e) => doc.layers.some((l) => l.id === e.layerId)), f).toBe(true);
    }
  });
});
