import type { CadDocument } from '../model/types';
import { workLines } from '../quantity/work';
import type { Estimate, EstimateItem } from './types';

/**
 * 見積・実行予算の計算（すべて計算式。推測なし）。
 * 数量は単位ごとに丸めてから単価を掛け、金額は円未満を切り捨てる。
 */

const COUNT_UNITS = ['個', '本', '段', '式', '箇所', '台', '枚'];
/** 見積数量の丸め：個数系は整数（切上げ済みの値）、それ以外は小数第2位で四捨五入 */
export const roundQuantity = (q: number, unit: string): number =>
  COUNT_UNITS.includes(unit) ? Math.round(q) : Math.round(q * 100 + 1e-9) / 100;

const yen = (v: number) => Math.floor(v + 1e-6);

export const itemAmount = (it: EstimateItem): number => yen(roundQuantity(it.quantity, it.unit) * it.unitPrice);
export const itemCost = (it: EstimateItem): number => yen(roundQuantity(it.quantity, it.unit) * it.costPrice);

export interface EstimateTotals {
  /** 直接工事費（見積金額の合計） */
  direct: number;
  overhead: number;
  /** 税抜合計 */
  subtotal: number;
  tax: number;
  total: number;
  /** 実行予算（原価の合計） */
  cost: number;
  /** 粗利（税抜合計 − 実行予算） */
  profit: number;
  /** 粗利率（税抜合計に対する割合） */
  profitRate: number;
  /** 単価が 0 の行数 */
  unpriced: number;
}

export const estimateTotals = (e: Estimate): EstimateTotals => {
  const direct = e.items.reduce((s, it) => s + itemAmount(it), 0);
  const overhead = yen(direct * e.overheadRate);
  const subtotal = direct + overhead;
  const tax = yen(subtotal * e.taxRate);
  const cost = e.items.reduce((s, it) => s + itemCost(it), 0);
  const profit = subtotal - cost;
  return {
    direct, overhead, subtotal, tax, total: subtotal + tax, cost, profit,
    profitRate: subtotal > 0 ? profit / subtotal : 0,
    unpriced: e.items.filter((it) => it.unitPrice <= 0).length,
  };
};

/**
 * 図面から再計算：source を持つ行の数量を、現在の図形と数量設定で計算し直す。
 * 図形が削除されていた行は数量を変えずに警告を返す。
 */
export const recomputeFromDrawing = (e: Estimate, doc: CadDocument): { estimate: Estimate; changed: number; missing: string[] } => {
  const byId = new Map(doc.entities.map((x) => [x.id, x]));
  let changed = 0;
  const missing: string[] = [];
  const items = e.items.map((it) => {
    if (!it.source) return it;
    const ents = it.source.entityIds.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
    if (ents.length !== it.source.entityIds.length) { missing.push(it.name); if (!ents.length) return it; }
    const line = workLines(it.source.work, it.source.params, ents, doc.quantitySettings).lines.find((l) => l.label === it.source!.line);
    if (!line) { missing.push(it.name); return it; }
    if (Math.abs(line.value - it.quantity) > 1e-9 || line.formula !== it.basis) changed++;
    return { ...it, quantity: line.value, unit: line.unit, basis: line.formula };
  });
  return { estimate: { ...e, items }, changed, missing };
};

/* ---- 出力 ---- */

const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Excel で文字化けしないよう BOM 付き UTF-8・CRLF */
const toCsv = (rows: (string | number)[][]): string => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

const pctText = (r: number) => `${Math.round(r * 1000) / 10}%`;

/** 見積書 CSV */
export const estimateCsv = (e: Estimate): string => {
  const t = estimateTotals(e);
  const rows: (string | number)[][] = [
    ['見積書'], ['件名', e.title], ['宛先', e.client], [],
    ['No', '名称', '規格', '数量', '単位', '単価', '金額', '数量の根拠'],
    ...e.items.map((it, i) => [i + 1, it.name, it.spec, roundQuantity(it.quantity, it.unit), it.unit, it.unitPrice, itemAmount(it), it.basis]),
    [],
    ['', '直接工事費', '', '', '', '', t.direct],
    ['', `諸経費（${pctText(e.overheadRate)}）`, '', '', '', '', t.overhead],
    ['', '合計（税抜）', '', '', '', '', t.subtotal],
    ['', `消費税（${pctText(e.taxRate)}）`, '', '', '', '', t.tax],
    ['', '総合計（税込）', '', '', '', '', t.total],
  ];
  return toCsv(rows);
};

/** 実行予算 CSV（見積との比較・粗利付き） */
export const budgetCsv = (e: Estimate): string => {
  const t = estimateTotals(e);
  const rows: (string | number)[][] = [
    ['実行予算書'], ['件名', e.title], [],
    ['No', '名称', '規格', '数量', '単位', '実行単価', '実行金額', '見積単価', '見積金額', '差額（粗利）'],
    ...e.items.map((it, i) => [i + 1, it.name, it.spec, roundQuantity(it.quantity, it.unit), it.unit, it.costPrice, itemCost(it), it.unitPrice, itemAmount(it), itemAmount(it) - itemCost(it)]),
    [],
    ['', '実行予算 合計', '', '', '', '', t.cost],
    ['', '見積 合計（税抜・諸経費込）', '', '', '', '', '', '', t.subtotal],
    ['', '粗利', '', '', '', '', '', '', '', t.profit],
    ['', '粗利率', '', '', '', '', '', '', '', pctText(t.profitRate)],
  ];
  return toCsv(rows);
};

/**
 * セコノ連携用 JSON（案）。セコノ側の取込仕様が決まったら、この形を合わせる。
 * 金額・数量はここで計算済みの値を入れ、図形IDで図面と対応付ける。
 */
export const SEKONO_EXPORT_FORMAT = 'sekono-cad-estimate';
export const SEKONO_EXPORT_VERSION = 1;

export const sekonoExport = (e: Estimate, doc: CadDocument, now = new Date()) => {
  const t = estimateTotals(e);
  return {
    format: SEKONO_EXPORT_FORMAT,
    version: SEKONO_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    drawing: { title: doc.meta.title, scale: doc.settings.scale, sekono: doc.meta.sekono ?? null },
    project: { title: e.title, client: e.client },
    rates: { overhead: e.overheadRate, tax: e.taxRate },
    items: e.items.map((it, i) => ({
      no: i + 1,
      name: it.name,
      spec: it.spec,
      quantity: roundQuantity(it.quantity, it.unit),
      unit: it.unit,
      unitPrice: it.unitPrice,
      amount: itemAmount(it),
      costUnitPrice: it.costPrice,
      costAmount: itemCost(it),
      basis: it.basis,
      fromDrawing: !!it.source,
      entityIds: it.source?.entityIds ?? [],
    })),
    totals: t,
  };
};
