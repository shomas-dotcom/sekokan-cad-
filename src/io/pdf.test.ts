import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { exportPdf, fitsPaper, paperSizeMm, plotTransform, suggestScale } from './pdfExport';
import { extractTexts, extractVectors, type PdfOps, type PdfTextItem } from './pdfVectors';
import { jsPDF } from 'jspdf';
import { createEmptyDocument } from '../model/factory';
import { documentPlotItems } from './plot';
import { clipSegmentToPolygon } from '../geometry/hatch';

const sample = () => {
  const d = createEmptyDocument('PDF');
  d.entities = [
    { id: 'r', layerId: 'layer_0', type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }] },
    { id: 'l', layerId: 'layer_0', type: 'line', p1: { x: 0, y: 0 }, p2: { x: 5000, y: 3000 } },
  ];
  return d;
};

describe('PDF 縮尺出力', () => {
  it('1:100 で 5,000mm は用紙上 50mm', () => {
    const T = plotTransform({ minX: 0, minY: 0, maxX: 5000, maxY: 3000 }, 297, 210, 100);
    const a = T({ x: 0, y: 0 });
    const b = T({ x: 5000, y: 0 });
    expect(b.x - a.x).toBeCloseTo(50, 9);
    // 中央配置・Y反転
    expect(T({ x: 2500, y: 1500 })).toEqual({ x: 148.5, y: 105 });
    expect(T({ x: 2500, y: 3000 }).y).toBeCloseTo(105 - 15);
  });
  it('用紙サイズ・収まり判定・推奨縮尺', () => {
    expect(paperSizeMm('A3', 'landscape')).toEqual({ w: 420, h: 297 });
    expect(paperSizeMm('A4', 'portrait')).toEqual({ w: 210, h: 297 });
    const box = { minX: 0, minY: 0, maxX: 30000, maxY: 20000 };
    expect(fitsPaper(box, 420, 297, 100)).toBe(true);
    expect(fitsPaper(box, 297, 210, 100)).toBe(false);
    expect(suggestScale(box, 297, 210)).toBe(150);
  });
  it('出力した PDF を読み込むと、縮尺どおりの寸法に戻る（往復テスト）', async () => {
    const pdf = exportPdf(sample(), { paper: 'A4', orientation: 'landscape', scale: 100, range: { minX: 0, minY: 0, maxX: 5000, maxY: 3000 }, monochrome: true });
    const bytes = new Uint8Array(pdf.output('arraybuffer'));
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    const page = await doc.getPage(1);
    const ops = await page.getOperatorList();
    const drafts = extractVectors(ops.fnArray, ops.argsArray as unknown[][], pdfjs.OPS as unknown as PdfOps, { scale: 100 });
    const rect = drafts.find((d) => d.type === 'polyline' && d.closed);
    expect(rect).toBeTruthy();
    if (rect?.type !== 'polyline') return;
    const xs = rect.points.map((p) => p.x);
    const ys = rect.points.map((p) => p.y);
    // 幅 5,000mm・高さ 3,000mm（PDF の座標精度で ±1mm 程度）
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(5000, -1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(3000, -1);
    const diag = drafts.find((d) => d.type === 'line');
    expect(diag).toBeTruthy();
    if (diag?.type === 'line') expect(Math.hypot(diag.p2.x - diag.p1.x, diag.p2.y - diag.p1.y)).toBeCloseTo(Math.hypot(5000, 3000), -1);
  });
  it('ハッチングの線は境界の内側だけ', () => {
    const segs = clipSegmentToPolygon({ x: -10, y: 5 }, { x: 20, y: 5 }, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
    expect(segs).toEqual([[{ x: 0, y: 5 }, { x: 10, y: 5 }]]);
    const d = createEmptyDocument();
    d.entities = [{ id: 'h', layerId: 'layer_0', type: 'hatch', pattern: 'lines', spacing: 3, angle: Math.PI / 4,
      boundary: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }] } }];
    const items = documentPlotItems(d.entities, d.layers, d.settings);
    expect(items.length).toBeGreaterThan(5);
    for (const it of items) if (it.kind === 'path') for (const p of it.pts) { expect(p.x).toBeGreaterThanOrEqual(-1e-6); expect(p.x).toBeLessThanOrEqual(3000 + 1e-6); }
  });
  it('PDF の文字（テキスト）を文字図形として取り込む', async () => {
    const p = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
    p.setFontSize(20);
    p.text('U300', 50, 100);
    const doc = await pdfjs.getDocument({ data: new Uint8Array(p.output('arraybuffer')) }).promise;
    const page = await doc.getPage(1);
    const tc = await page.getTextContent();
    const texts = extractTexts(tc.items as PdfTextItem[], { scale: 100 });
    expect(texts).toHaveLength(1);
    const t = texts[0];
    if (t.type !== 'text') return;
    expect(t.text).toBe('U300');
    // 用紙 x=50mm → 実寸 5,000mm（1:100）。y は PDF 下端基準：210-100=110mm → 11,000mm
    expect(t.position.x).toBeCloseTo(5000, -1);
    expect(t.position.y).toBeCloseTo(11000, -1);
    expect(t.rotation).toBeCloseTo(0, 6);
  });
});
