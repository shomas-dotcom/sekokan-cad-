import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { DEFAULT_QUANTITY_SETTINGS, type QuantitySettings } from '../model/quantitySettings';
import { parseNumber } from '../commands/inputParser';

type Group = keyof QuantitySettings;

/** 設定項目：[グループ, キー, ラベル, 単位, 表示倍率（率は%表示）] */
const ITEMS: [Group, string, string, string, number][] = [
  ['concrete', 'lossRate', 'コンクリート ロス率', '%', 100],
  ['crushedStone', 'lossRate', '砕石 ロス率', '%', 100],
  ['crushedStone', 'compactionRate', '砕石 締固め率（締固め後÷締固め前）', '', 1],
  ['crushedStone', 'density', '砕石 密度（締固め後）', 't/m³', 1],
  ['asphalt', 'lossRate', 'アスファルト ロス率', '%', 100],
  ['asphalt', 'density', 'アスファルト 密度', 't/m³', 1],
  ['block', 'lossRate', 'ブロック ロス率', '%', 100],
  ['block', 'pitchLength', 'ブロック 割付長さ（目地込み）', 'mm', 1],
  ['block', 'pitchHeight', 'ブロック 割付高さ（目地込み）', 'mm', 1],
  ['pipe', 'lossRate', '排水管 ロス率', '%', 100],
  ['pipe', 'unitLength', '排水管 定尺', 'mm', 1],
];

/** 材料ロス・締固め率・密度などの設定（図面ごとに保存、元に戻す対応） */
export const QuantitySettingsDialog = ({ onClose }: { onClose: () => void }) => {
  const { doc, dispatch } = useDocumentStore();
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const [g, k, , , m] of ITEMS) o[`${g}.${k}`] = String(Math.round((doc.quantitySettings[g] as unknown as Record<string, number>)[k] * m * 1000) / 1000);
    return o;
  });
  const [error, setError] = useState('');

  const save = () => {
    const next = structuredClone(doc.quantitySettings) as unknown as Record<string, Record<string, number>>;
    for (const [g, k, label, , m] of ITEMS) {
      const n = parseNumber(vals[`${g}.${k}`]);
      if (n === null || n < 0 || (k !== 'lossRate' && n === 0)) { setError(`「${label}」の値が正しくありません`); return; }
      next[g][k] = n / m;
    }
    dispatch([{ op: 'setQuantitySettings', settings: next as unknown as QuantitySettings }], '数量設定変更');
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-label="数量計算の設定">
        <h2>数量計算の設定（この図面に保存）</h2>
        <div className="props">
          {ITEMS.map(([g, k, label, unit]) => (
            <div className="prop-row" key={`${g}.${k}`}>
              <span>{label}</span>
              <span>
                <input className="field-input" value={vals[`${g}.${k}`]} data-setting={`${g}.${k}`}
                  onChange={(e) => setVals({ ...vals, [`${g}.${k}`]: e.target.value })} /> {unit}
              </span>
            </div>
          ))}
        </div>
        {error && <p style={{ color: '#ef5350' }}>{error}</p>}
        <div className="modal-actions">
          <button onClick={() => {
            const o: Record<string, string> = {};
            for (const [g, k, , , m] of ITEMS) o[`${g}.${k}`] = String(Math.round((DEFAULT_QUANTITY_SETTINGS[g] as unknown as Record<string, number>)[k] * m * 1000) / 1000);
            setVals(o);
          }}>既定値に戻す</button>
          <button onClick={onClose}>キャンセル</button>
          <button className="btn-primary" onClick={save}>保存</button>
        </div>
      </div>
    </div>
  );
};
