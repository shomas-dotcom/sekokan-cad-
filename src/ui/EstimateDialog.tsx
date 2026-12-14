import { useEffect, useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import type { Estimate, EstimateItem } from '../estimate/types';
import { budgetCsv, estimateCsv, estimateTotals, itemAmount, itemCost, recomputeFromDrawing, roundQuantity, sekonoExport } from '../estimate/calc';
import { savePrice } from '../estimate/priceMaster';
import { downloadText } from '../io/browserFile';
import { newId } from '../model/factory';
import { parseNumber } from '../commands/inputParser';

const yen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}`;
const qty = (it: EstimateItem) => roundQuantity(it.quantity, it.unit).toLocaleString('ja-JP', { maximumFractionDigits: 2 });

/** 入力確定（Enter・フォーカス移動）時にだけ反映する入力欄（1文字ごとに履歴を作らない） */
const Field = ({ value, onCommit, numeric, className, testId, placeholder }: {
  value: string | number; onCommit: (v: string) => void; numeric?: boolean; className?: string; testId?: string; placeholder?: string;
}) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { if (text !== String(value)) onCommit(text); };
  return (
    <input className={`${className ?? ''} ${numeric ? 'num' : ''}`} value={text} placeholder={placeholder} data-testid={testId}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setText(String(value)); }} />
  );
};

const safeName = (s: string) => (s || '見積').replace(/[\\/:*?"<>|]/g, '_');

/** 見積・実行予算 */
export const EstimateDialog = ({ onClose }: { onClose: () => void }) => {
  const doc = useDocumentStore((s) => s.doc);
  const est = doc.estimate;
  const t = estimateTotals(est);
  const log = useEditorStore((s) => s.appendLog);
  const [message, setMessage] = useState('');

  const commit = (next: Estimate, label: string) => useDocumentStore.getState().dispatch([{ op: 'setEstimate', estimate: next }], label);
  const updateItem = (id: string, patch: Partial<EstimateItem>, label = '見積を編集') => {
    const items = est.items.map((it) => (it.id === id ? { ...it, ...patch } : it));
    commit({ ...est, items }, label);
    const it = items.find((x) => x.id === id);
    if (it && ('unitPrice' in patch || 'costPrice' in patch)) savePrice(it.name, it.unit, { unitPrice: it.unitPrice, costPrice: it.costPrice });
  };
  const num = (v: string): number | null => { const n = parseNumber(v.replace(/,/g, '')); return n !== null && n >= 0 ? n : null; };
  const pct = (v: string): number | null => { const n = num(v.replace('%', '')); return n === null ? null : n / 100; };

  const recompute = () => {
    const r = recomputeFromDrawing(est, doc);
    if (r.changed) commit(r.estimate, '見積を図面から再計算');
    setMessage(`図面から再計算しました（変更 ${r.changed} 行）${r.missing.length ? `。図形が見つからない行: ${r.missing.join('、')}` : ''}`);
  };
  const addManual = () => commit({ ...est, items: [...est.items, { id: newId('est'), name: '手入力項目', spec: '', quantity: 1, unit: '式', unitPrice: 0, costPrice: 0, basis: '手入力' }] }, '見積に行を追加');
  const move = (i: number, d: number) => {
    const items = [...est.items];
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    commit({ ...est, items }, '見積の行を移動');
  };
  const showSource = (it: EstimateItem) => {
    if (!it.source) return;
    const ids = new Set(doc.entities.map((e) => e.id));
    useEditorStore.getState().set({ selection: it.source.entityIds.filter((id) => ids.has(id)), dialog: null });
  };
  const base = safeName(est.title || doc.meta.title);
  const exportCsv = (kind: 'estimate' | 'budget') => {
    const name = `${base}_${kind === 'estimate' ? '見積書' : '実行予算'}.csv`;
    downloadText(name, kind === 'estimate' ? estimateCsv(est) : budgetCsv(est), 'text/csv;charset=utf-8');
    log(`${name} を出力しました`);
  };
  const exportSekono = () => {
    const name = `${base}.sekono-estimate.json`;
    downloadText(name, JSON.stringify(sekonoExport(est, doc), null, 2));
    log(`セコノ連携用データ ${name} を出力しました`);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal estimate" data-testid="estimate-dialog" onKeyDown={(e) => e.stopPropagation()}>
        <h2>見積・実行予算</h2>
        <div className="est-head">
          <label>件名 <Field value={est.title} onCommit={(v) => commit({ ...est, title: v }, '件名を変更')} className="wide" testId="est-title" placeholder={doc.meta.title} /></label>
          <label>宛先 <Field value={est.client} onCommit={(v) => commit({ ...est, client: v }, '宛先を変更')} className="wide" /></label>
          <label>諸経費率 <Field value={Math.round(est.overheadRate * 1000) / 10} numeric className="short" testId="est-overhead" onCommit={(v) => { const r = pct(v); if (r !== null) commit({ ...est, overheadRate: r }, '諸経費率を変更'); }} />%</label>
          <label>消費税率 <Field value={Math.round(est.taxRate * 1000) / 10} numeric className="short" onCommit={(v) => { const r = pct(v); if (r !== null) commit({ ...est, taxRate: r }, '消費税率を変更'); }} />%</label>
        </div>
        {est.items.length === 0 ? (
          <p className="muted">項目がありません。図形を選択し、右の「数量計算」で各数量の「＋見積」を押すと、図面から数量を取り込めます。</p>
        ) : (
          <div className="est-table-wrap">
            <table className="est-table" data-testid="est-table">
              <thead>
                <tr><th>No</th><th>名称</th><th>規格</th><th>数量</th><th>単位</th><th>見積単価</th><th>見積金額</th><th>実行単価</th><th>実行金額</th><th>粗利</th><th>数量の根拠</th><th></th></tr>
              </thead>
              <tbody>
                {est.items.map((it, i) => (
                  <tr key={it.id} className={it.unitPrice <= 0 ? 'unpriced' : ''}>
                    <td>{i + 1}</td>
                    <td><Field value={it.name} onCommit={(v) => updateItem(it.id, { name: v })} /></td>
                    <td><Field value={it.spec} onCommit={(v) => updateItem(it.id, { spec: v })} /></td>
                    <td className="num">
                      {it.source ? <span title="図面の図形から計算（直接は変更できません）">{qty(it)}</span>
                        : <Field value={it.quantity} numeric className="short" onCommit={(v) => { const n = num(v); if (n !== null) updateItem(it.id, { quantity: n }); }} />}
                    </td>
                    <td>{it.source ? it.unit : <Field value={it.unit} className="tiny" onCommit={(v) => updateItem(it.id, { unit: v })} />}</td>
                    <td><Field value={it.unitPrice} numeric className="short" testId={`est-price-${i}`} onCommit={(v) => { const n = num(v); if (n !== null) updateItem(it.id, { unitPrice: n }, '見積単価を変更'); }} /></td>
                    <td className="num" data-testid={`est-amount-${i}`}>{yen(itemAmount(it))}</td>
                    <td><Field value={it.costPrice} numeric className="short" testId={`est-cost-${i}`} onCommit={(v) => { const n = num(v); if (n !== null) updateItem(it.id, { costPrice: n }, '実行単価を変更'); }} /></td>
                    <td className="num">{yen(itemCost(it))}</td>
                    <td className="num">{yen(itemAmount(it) - itemCost(it))}</td>
                    <td className="basis" title={it.basis}>{it.source ? '図面: ' : ''}{it.basis}</td>
                    <td className="row-actions">
                      <button className="mini" onClick={() => move(i, -1)} disabled={i === 0} title="上へ">↑</button>
                      <button className="mini" onClick={() => move(i, 1)} disabled={i === est.items.length - 1} title="下へ">↓</button>
                      {it.source && <button className="mini" onClick={() => showSource(it)} title="元の図形を選択して表示">図形</button>}
                      <button className="mini" onClick={() => commit({ ...est, items: est.items.filter((x) => x.id !== it.id) }, '見積の行を削除')} title="削除">×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="est-totals" data-testid="est-totals">
          <div><span>直接工事費</span><b>{yen(t.direct)}</b></div>
          <div><span>諸経費</span><b>{yen(t.overhead)}</b></div>
          <div><span>合計（税抜）</span><b data-testid="est-subtotal">{yen(t.subtotal)}</b></div>
          <div><span>消費税</span><b>{yen(t.tax)}</b></div>
          <div className="grand"><span>総合計（税込）</span><b data-testid="est-total">{yen(t.total)}</b></div>
          <div className="budget"><span>実行予算</span><b data-testid="est-cost">{yen(t.cost)}</b></div>
          <div className="budget"><span>粗利（粗利率）</span><b data-testid="est-profit">{yen(t.profit)}（{(t.profitRate * 100).toFixed(1)}%）</b></div>
        </div>
        {t.unpriced > 0 && <p className="warn">⚠ 見積単価が未設定（0円）の行が {t.unpriced} 行あります。入力した単価は、同じ名称・単位の次回の追加に使われます。</p>}
        {message && <p className="muted" data-testid="est-message">{message}</p>}
        <div className="modal-actions">
          <button onClick={addManual} data-testid="est-add">行を追加（手入力）</button>
          <button onClick={recompute} disabled={!est.items.some((x) => x.source)} data-testid="est-recompute">図面から再計算</button>
          <button onClick={() => exportCsv('estimate')} disabled={!est.items.length} data-testid="est-csv">見積書 CSV</button>
          <button onClick={() => exportCsv('budget')} disabled={!est.items.length} data-testid="est-budget-csv">実行予算 CSV</button>
          <button onClick={exportSekono} disabled={!est.items.length} data-testid="est-sekono">セコノ連携データ</button>
          <button className="btn-primary" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
};
