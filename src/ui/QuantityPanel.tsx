import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { dedupeAreaEntities, entityArea, entityLength, volumeFromArea } from '../quantity';
import { asphalt, blockWall, concreteByArea, concreteByLength, crushedStone, drainPipe, type QuantityLine } from '../quantity/materials';
import { downstreamElevation, percentToPermille, slopePercent } from '../civil/drainage';
import { parseNumber } from '../commands/inputParser';
import { fmtM, fmtM2, fmtM3, fmtNum } from './format';
import { QuantitySettingsDialog } from './QuantitySettingsDialog';

export type WorkType = 'basic' | 'concrete' | 'concreteStrip' | 'crushedStone' | 'asphalt' | 'block' | 'pipe';

export const WORK_LABELS: Record<WorkType, string> = {
  basic: '基本（延長・面積・体積）',
  concrete: 'コンクリート（面積×厚さ）',
  concreteStrip: 'コンクリート（延長×幅×高さ）',
  crushedStone: '砕石',
  asphalt: 'アスファルト舗装',
  block: 'ブロック積み',
  pipe: '排水管（延長・勾配）',
};

const Num = ({ label, value, onChange, unit, testId }: { label: string; value: string; onChange: (v: string) => void; unit: string; testId?: string }) => (
  <div className="prop-row">
    <span>{label}</span>
    <span><input className="num-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} /> {unit}</span>
  </div>
);

const Lines = ({ lines }: { lines: QuantityLine[] }) => (
  <div className="result-box" data-testid="q-result">
    {lines.map((l) => (
      <div key={l.label}>
        <div className="prop-row"><span>{l.label}</span><span>{fmtNum(l.value, l.unit === '個' || l.unit === '本' || l.unit === '段' ? 0 : 3)} {l.unit}</span></div>
        <div className="formula">{l.formula}</div>
      </div>
    ))}
  </div>
);

/** 数量計算（選択図形の延長・面積から、計算式で材料数量を求める） */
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
  let len = 0, lenCount = 0, area = 0, areaCount = 0;
  for (const e of sel) {
    const l = entityLength(e);
    if (l !== null) { len += l; lenCount++; }
  }
  const { entities: areaEnts, skipped: dupHatch } = dedupeAreaEntities(sel);
  for (const e of areaEnts) {
    const a = entityArea(e);
    if (a !== null) { area += a; areaCount++; }
  }
  const t = parseNumber(thickness);
  const w = parseNumber(width);
  const h = parseNumber(height);
  const pos = (v: number | null): v is number => v !== null && v > 0;

  const needArea = ['basic', 'concrete', 'crushedStone', 'asphalt'].includes(work);
  let body: React.ReactNode = null;
  if (sel.length > 0) {
    if (work === 'basic') {
      body = (
        <>
          <Num label="厚さ" value={thickness} onChange={setThickness} unit="mm" />
          {areaCount > 0 && <div className="prop-row"><span>体積</span><span data-testid="q-volume">{t !== null && t >= 0 ? fmtM3(volumeFromArea(area, t)) : '厚さを正しく入力'}</span></div>}
        </>
      );
    } else if (needArea) {
      const fn = work === 'concrete' ? concreteByArea : work === 'crushedStone' ? crushedStone : asphalt;
      body = (
        <>
          <Num label="厚さ" value={thickness} onChange={setThickness} unit="mm" testId="q-thickness" />
          {areaCount === 0 ? <p className="muted">閉じた図形（またはハッチング）を選択してください</p> : pos(t) ? <Lines lines={fn(area, t, s)} /> : <p className="muted">厚さを入力してください</p>}
        </>
      );
    } else if (work === 'concreteStrip') {
      body = (
        <>
          <Num label="幅" value={width} onChange={setWidth} unit="mm" />
          <Num label="高さ" value={height} onChange={setHeight} unit="mm" />
          {lenCount === 0 ? <p className="muted">線を選択してください</p> : pos(w) && pos(h) ? <Lines lines={concreteByLength(len, w, h, s)} /> : <p className="muted">幅・高さを入力してください</p>}
        </>
      );
    } else if (work === 'block') {
      body = (
        <>
          <Num label="積み高さ" value={height} onChange={setHeight} unit="mm" testId="q-block-height" />
          {lenCount === 0 ? <p className="muted">ブロックの通り芯（線）を選択してください</p> : pos(h) ? <Lines lines={blockWall(len, h, s)} /> : <p className="muted">高さを入力してください</p>}
        </>
      );
    } else if (work === 'pipe') {
      const up = parseNumber(upElev);
      const sl = parseNumber(slope);
      const dn = parseNumber(downElev);
      let slopeInfo: React.ReactNode = null;
      if (lenCount > 0 && up !== null) {
        if (downElev.trim() !== '' && dn !== null) {
          const p = slopePercent(up, dn, len);
          slopeInfo = <div className="result-box"><div className="prop-row"><span>勾配</span><span data-testid="q-slope">{fmtNum(p, 3)} %（{fmtNum(percentToPermille(p), 2)} ‰）</span></div><div className="formula">(上流管底高 − 下流管底高) ÷ 延長 × 100</div></div>;
        } else if (sl !== null) {
          slopeInfo = <div className="result-box"><div className="prop-row"><span>下流管底高</span><span data-testid="q-down">{fmtNum(downstreamElevation(up, sl, len), 3)} m</span></div><div className="formula">上流管底高 − 勾配 × 延長</div></div>;
        }
      }
      body = (
        <>
          {lenCount === 0 ? <p className="muted">排水管の線を選択してください</p> : <Lines lines={drainPipe(len, s)} />}
          <Num label="上流管底高" value={upElev} onChange={setUpElev} unit="m" />
          <Num label="勾配" value={slope} onChange={setSlope} unit="%" />
          <Num label="下流管底高（入力時は勾配を計算）" value={downElev} onChange={setDownElev} unit="m" testId="q-down-input" />
          {slopeInfo}
        </>
      );
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <span>数量計算</span>
        <div className="panel-actions"><button onClick={() => setShowSettings(true)} title="材料ロス・締固め率・密度などの設定">設定</button></div>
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
          <div className="prop-row"><span>延長合計</span><span data-testid="q-length">{fmtM(len)}（{lenCount}本）</span></div>
          <div className="prop-row"><span>面積合計</span><span data-testid="q-area">{areaCount > 0 ? `${fmtM2(area)}（${areaCount}図形）` : '閉じた図形なし'}</span></div>
          {dupHatch > 0 && <p className="muted">※ 境界と同じ範囲のハッチング {dupHatch} 個は面積を重複して数えていません</p>}
          {body}
        </div>
      )}
      {showSettings && <QuantitySettingsDialog onClose={() => setShowSettings(false)} />}
    </section>
  );
};
