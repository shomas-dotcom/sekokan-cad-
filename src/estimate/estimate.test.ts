import { describe, expect, it } from 'vitest';
import { budgetCsv, estimateCsv, estimateTotals, itemAmount, recomputeFromDrawing, roundQuantity, sekonoExport } from './calc';
import { createEmptyEstimate, type Estimate } from './types';
import { createEmptyDocument } from '../model/factory';
import { workLines } from '../quantity/work';
import type { Entity } from '../model/types';

const rect = (id: string, w: number, h: number): Entity => ({ id, layerId: 'layer_0', type: 'polyline', closed: true, points: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });

describe('見積・実行予算の計算', () => {
  it('数量の丸めと金額（円未満切捨て）', () => {
    expect(roundQuantity(2.5199, 'm³')).toBe(2.52);
    expect(roundQuantity(2.005, 'm³')).toBe(2.01);
    expect(roundQuantity(52, '個')).toBe(52);
    expect(itemAmount({ id: 'a', name: 'x', spec: '', quantity: 2.52, unit: 'm³', unitPrice: 18333, costPrice: 0, basis: '' })).toBe(46199); // 46199.16
  });

  it('直接工事費・諸経費・消費税・実行予算・粗利', () => {
    const e: Estimate = { ...createEmptyEstimate(), overheadRate: 0.1, taxRate: 0.1, items: [
      { id: '1', name: 'コンクリート', spec: '', quantity: 2.52, unit: 'm³', unitPrice: 20000, costPrice: 15000, basis: '' },
      { id: '2', name: 'ブロック', spec: '', quantity: 52, unit: '個', unitPrice: 500, costPrice: 300, basis: '' },
      { id: '3', name: '手入力', spec: '', quantity: 1, unit: '式', unitPrice: 0, costPrice: 1000, basis: '' },
    ] };
    const t = estimateTotals(e);
    expect(t.direct).toBe(50400 + 26000);
    expect(t.overhead).toBe(7640);
    expect(t.subtotal).toBe(84040);
    expect(t.tax).toBe(8404);
    expect(t.total).toBe(92444);
    expect(t.cost).toBe(37800 + 15600 + 1000);
    expect(t.profit).toBe(84040 - 54400);
    expect(t.unpriced).toBe(1);
  });

  it('図面から再計算：図形の大きさが変わると数量も変わる', () => {
    const doc = createEmptyDocument();
    doc.entities = [rect('r1', 6000, 4000)];
    const line = workLines('concrete', { thickness: 100 }, doc.entities, doc.quantitySettings).lines.find((l) => l.label === '設計数量')!;
    expect(line.value).toBeCloseTo(2.4, 9);
    const est: Estimate = { ...createEmptyEstimate(), items: [{ id: 'i', name: 'コンクリート', spec: 't=100mm', quantity: line.value, unit: line.unit, unitPrice: 20000, costPrice: 0, basis: line.formula,
      source: { work: 'concrete', params: { thickness: 100 }, line: '設計数量', entityIds: ['r1'] } }] };
    doc.entities = [rect('r1', 6000, 5000)]; // 図面を変更
    const r = recomputeFromDrawing(est, doc);
    expect(r.changed).toBe(1);
    expect(r.estimate.items[0].quantity).toBeCloseTo(3.0, 9);
    doc.entities = [];
    const gone = recomputeFromDrawing(est, doc);
    expect(gone.missing).toEqual(['コンクリート']);
    expect(gone.estimate.items[0].quantity).toBeCloseTo(2.4, 9); // 消えた図形の行は変えない
  });

  it('CSV（BOM・CRLF・引用符）とセコノ連携 JSON', () => {
    const e: Estimate = { ...createEmptyEstimate(), title: '山田様邸 外構', items: [
      { id: '1', name: 'コンクリート', spec: 't=100mm, 土間', quantity: 2.4, unit: 'm³', unitPrice: 20000, costPrice: 16000, basis: '24m² × 0.1m' },
    ] };
    const csv = estimateCsv(e);
    expect(csv.startsWith('﻿見積書\r\n')).toBe(true);
    expect(csv).toContain('1,コンクリート,"t=100mm, 土間",2.4,m³,20000,48000,24m² × 0.1m\r\n');
    expect(csv).toContain('総合計（税込）,,,,,52800');
    expect(budgetCsv(e)).toContain('1,コンクリート,"t=100mm, 土間",2.4,m³,16000,38400,20000,48000,9600');
    const doc = createEmptyDocument('外構図');
    const j = sekonoExport(e, doc, new Date('2026-12-14T00:00:00Z'));
    expect(j.format).toBe('sekono-cad-estimate');
    expect(j.items[0]).toMatchObject({ no: 1, amount: 48000, costAmount: 38400, fromDrawing: false });
    expect(j.totals.total).toBe(52800);
    expect(j.drawing.title).toBe('外構図');
  });
});
