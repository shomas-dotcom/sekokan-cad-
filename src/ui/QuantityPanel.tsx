import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import type { QuantityLine } from '../quantity/materials';
import { WORK_ITEM_NAMES, WORK_LABELS, measure, workLines, workSpec, type WorkParams, type WorkType } from '../quantity/work';
import { downstreamElevation, percentToPermille, slopePercent } from '../civil/drainage';
import { parseNumber } from '../commands/inputParser';
import { fmtM, fmtM2, fmtNum } from './format';
import { QuantitySettingsDialog } from './QuantitySettingsDialog';
import { newId } from '../model/factory';
import { loadPrice } from '../estimate/priceMaster';
import type { EstimateItem } from '../estimate/types';

const Num = ({ label, value, onChange, unit, testId }: { label: string; value: string; onChange: (v: string) => void; unit: string; testId?: string }) => (
  <div className="prop-row">
    <span>{label}</span>
    <span><input className="num-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} /> {unit}</span>
  </div>
);

const Lines = ({ lines, onAdd }: { lines: QuantityLine[]; onAdd?: (l: QuantityLine) => void }) => (
  <div className="result-box" data-testid="q-result">
    {lines.map((l) => (
      <div key={l.label}>
        <div className="prop-row">
          <span>{l.label}</span>
          <span>
            {fmtNum(l.value, l.unit === '個' || l.unit === '本' || l.unit === '段' ? 0 : 3)} {l.unit}
            {onAdd && l.unit !== '段' && <button className="mini" title="この数量を見積に追加" onClick={() => onAdd(l)} data-testid={`q-add-${l.label}`}>＋見積</button>}
          </span>
        </div>
        <div className="formula">{l.formula}</div>
      </div>
    ))}
  </div>
);

/** 数量計算（選択図形の延長・面積から、計算式で材料数量を求める）。結果は見積に追加できる */
export const QuantityPanel = () => {
  const doc = useDocumentStore((s) => s.doc);
  const selection = useEditorStore((s) => s.selection);
  const [work, setWork] = useState<WorkType>('basic');
  const [thickness, setThickness] = useState('100');
  const [width, setWidth] = useState('300');
  const [height, setHeight] = useState('600');
  const [upElev, setUpElev] = useState('10.000');
  const [slope, setSlope] = useState('1.0');
  const [downElev, setDownElev] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const s = doc.quantitySettings;

  const sel = doc.entities.filter((e) => selection.includes(e.id));
  const m = measure(sel);
  const num = (v: string) => parseNumber(v) ?? undefined;
  const params: WorkParams =
    work === 'concreteStrip' ? { width: num(width), height: num(height) }
      : work === 'block' ? { height: num(height) }
        : work === 'pipe' ? {} : { thickness: num(thickness) };
  const result = sel.length ? workLines(work, params, sel, s) : { lines: [] };

  const addToEstimate = (l: QuantityLine) => {
    const name = work === 'basic' ? `${l.label}` : WORK_ITEM_NAMES[work];
    const price = loadPrice(name, l.unit);
    const item: EstimateItem = {
      id: newId('est'), name, spec: [workSpec(work, params), work === 'basic' ? '' : l.label].filter(Boolean).join(' '),
      quantity: l.value, unit: l.unit, unitPrice: price?.unitPrice ?? 0, costPrice: price?.costPrice ?? 0, basis: l.formula,
      source: { work, params, line: l.label, entityIds: sel.map((e) => e.id) },
    };
    const est = useDocumentStore.getState().doc.estimate;
    useDocumentStore.getState().dispatch([{ op: 'setEstimate', estimate: { ...est, items: [...est.items, item] } }], `見積に追加: ${name}`);
    useEditorStore.getState().appendLog(`見積に追加: ${name} ${fmtNum(l.value, 3)}${l.unit}（ファイル > 見積・実行予算 で確認）`);
  };

  let inputs: React.ReactNode = null;
  if (work === 'basic' || work === 'concrete' || work === 'crushedStone' || work === 'asphalt') {
    inputs = <Num label="厚さ" value={thickness} onChange={setThickness} unit="mm" testId="q-thickness" />;
  } else if (work === 'concreteStrip') {
    inputs = <><Num label="幅" value={width} onChange={setWidth} unit="mm" /><Num label="高さ" value={height} onChange={setHeight} unit="mm" /></>;
  } else if (work === 'block') {
    inputs = <Num label="積み高さ" value={height} onChange={setHeight} unit="mm" testId="q-block-height" />;
  }

  let pipeExtra: React.ReactNode = null;
  if (work === 'pipe') {
    const up = parseNumber(upElev);
    const sl = parseNumber(slope);
    const dn = parseNumber(downElev);
    let slopeInfo: React.ReactNode = null;
    if (m.lengthCount > 0 && up !== null) {
      if (downElev.trim() !== '' && dn !== null) {
        const p = slopePercent(up, dn, m.length);
        slopeInfo = <div className="result-box"><div className="prop-row"><span>勾配</span><span data-testid="q-slope">{fmtNum(p, 3)} %（{fmtNum(percentToPermille(p), 2)} ‰）</span></div><div className="formula">(上流管底高 − 下流管底高) ÷ 延長 × 100</div></div>;
      } else if (sl !== null) {
        slopeInfo = <div className="result-box"><div className="prop-row"><span>下流管底高</span><span data-testid="q-down">{fmtNum(downstreamElevation(up, sl, m.length), 3)} m</span></div><div className="formula">上流管底高 − 勾配 × 延長</div></div>;
      }
    }
    pipeExtra = (
      <>
        <Num label="上流管底高" value={upElev} onChange={setUpElev} unit="m" />
        <Num label="勾配" value={slope} onChange={setSlope} unit="%" />
        <Num label="下流管底高（入力時は勾配を計算）" value={downElev} onChange={setDownElev} unit="m" testId="q-down-input" />
        {slopeInfo}
      </>
    );
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <span>数量計算</span>
        <div className="panel-actions">
          <button onClick={() => useEditorStore.getState().set({ dialog: 'estimate' })} title="見積・実行予算を開く" data-testid="open-estimate">見積</button>
          <button onClick={() => setShowSettings(true)} title="材料ロス・締固め率・密度などの設定">設定</button>
        </div>
      </div>
      <div className="prop-row" style={{ marginBottom: 6 }}>
        <span>工種</span>
        <select value={work} onChange={(e) => setWork(e.target.value as WorkType)} data-testid="q-work">
          {Object.entries(WORK_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {sel.length === 0 ? (
        <p className="muted">図形を選択すると数量を計算します</p>
      ) : (
        <div className="props" data-testid="quantity">
          <div className="prop-row"><span>延長合計</span><span data-testid="q-length">{fmtM(m.length)}（{m.lengthCount}本）</span></div>
          <div className="prop-row"><span>面積合計</span><span data-testid="q-area">{m.areaCount > 0 ? `${fmtM2(m.area)}（${m.areaCount}図形）` : '閉じた図形なし'}</span></div>
          {m.skippedHatch > 0 && <p className="muted">※ 境界と同じ範囲のハッチング {m.skippedHatch} 個は面積を重複して数えていません</p>}
          {inputs}
          {result.lines.length > 0 ? <Lines lines={result.lines} onAdd={addToEstimate} /> : result.reason && <p className="muted">{result.reason}</p>}
          {pipeExtra}
        </div>
      )}
      {showSettings && <QuantitySettingsDialog onClose={() => setShowSettings(false)} />}
    </section>
  );
};
