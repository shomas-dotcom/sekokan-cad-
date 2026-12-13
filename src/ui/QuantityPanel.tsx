import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { entityArea, entityLength, volumeFromArea } from '../quantity';
import { parseNumber } from '../commands/inputParser';
import { fmtM, fmtM2, fmtM3 } from './format';

/** 数量計算（選択図形の延長・面積・体積。図形データと計算式のみで算出） */
export const QuantityPanel = () => {
  const doc = useDocumentStore((s) => s.doc);
  const selection = useEditorStore((s) => s.selection);
  const [thickness, setThickness] = useState('100');
  const sel = doc.entities.filter((e) => selection.includes(e.id));
  const target = sel.length > 0 ? sel : [];
  let len = 0, lenCount = 0, area = 0, areaCount = 0;
  for (const e of target) {
    const l = entityLength(e);
    if (l !== null) { len += l; lenCount++; }
    const a = entityArea(e);
    if (a !== null) { area += a; areaCount++; }
  }
  const t = parseNumber(thickness);
  const tValid = t !== null && t >= 0;
  return (
    <section className="panel">
      <div className="panel-header"><span>数量計算</span><span className="muted small">選択図形が対象</span></div>
      {sel.length === 0 ? (
        <p className="muted">図形を選択すると延長・面積を表示します</p>
      ) : (
        <div className="props" data-testid="quantity">
          <div className="prop-row"><span>延長合計</span><span data-testid="q-length">{fmtM(len)}（{lenCount}本）</span></div>
          <div className="prop-row"><span>面積合計</span><span data-testid="q-area">{areaCount > 0 ? `${fmtM2(area)}（${areaCount}図形）` : '閉じた図形なし'}</span></div>
          {areaCount > 0 && (
            <>
              <div className="prop-row">
                <span>厚さ</span>
                <span><input className="num-input" value={thickness} onChange={(e) => setThickness(e.target.value)} /> mm</span>
              </div>
              <div className="prop-row"><span>体積</span><span data-testid="q-volume">{tValid ? fmtM3(volumeFromArea(area, t!)) : '厚さを正しく入力'}</span></div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
