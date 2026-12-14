import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { ENTITY_TYPE_LABELS, HATCH_PATTERN_LABELS, type Entity, type HatchPattern } from '../model/types';
import { entityArea, entityLength } from '../quantity';
import { distance, ccwSweep, degToRad, radToDeg } from '../geometry/vec';
import { angularValueDeg, computeDimension, formatAngle, formatDimension } from '../geometry/dimension';
import { parseNumber } from '../commands/inputParser';
import { fmtM, fmtM2, fmtMm, fmtNum } from './format';

interface Field {
  label: string;
  /** 表示値（編集不可の場合） */
  text?: string;
  /** 編集可能な数値・文字 */
  edit?: { value: number | string; kind: 'number' | 'text'; apply: (v: number | string) => Entity | null; unit?: string };
}

const num = (label: string, value: number, apply: (v: number) => Entity | null, unit = 'mm'): Field => ({
  label,
  edit: { value: Math.round(value * 1000) / 1000, kind: 'number', apply: (v) => apply(v as number), unit },
});

const fieldsOf = (e: Entity): Field[] => {
  const f: Field[] = [];
  switch (e.type) {
    case 'line':
      f.push(
        num('始点 X', e.p1.x, (v) => ({ ...e, p1: { ...e.p1, x: v } })), num('始点 Y', e.p1.y, (v) => ({ ...e, p1: { ...e.p1, y: v } })),
        num('終点 X', e.p2.x, (v) => ({ ...e, p2: { ...e.p2, x: v } })), num('終点 Y', e.p2.y, (v) => ({ ...e, p2: { ...e.p2, y: v } })),
        { label: '長さ', text: fmtMm(distance(e.p1, e.p2)) },
      );
      break;
    case 'polyline':
      f.push({ label: '頂点数', text: String(e.points.length) }, { label: '閉じた図形', text: e.closed ? 'はい' : 'いいえ' });
      if (e.shape === 'rectangle' && e.points.length === 4) {
        const [a, b, , d] = e.points;
        const w = distance(a, b);
        const h = distance(a, d);
        // 長方形は1点目を固定して幅・高さを変更（軸に平行な場合）
        const axis = Math.abs(a.y - b.y) < 1e-9;
        if (axis) {
          const sx = Math.sign(b.x - a.x) || 1;
          const sy = Math.sign(d.y - a.y) || 1;
          const rect = (W: number, H: number): Entity | null => W > 0 && H > 0 ? { ...e, points: [a, { x: a.x + sx * W, y: a.y }, { x: a.x + sx * W, y: a.y + sy * H }, { x: a.x, y: a.y + sy * H }] } : null;
          f.push(num('幅', w, (v) => rect(v, h)), num('高さ', h, (v) => rect(w, v)));
        } else {
          f.push({ label: '幅', text: fmtMm(w) }, { label: '高さ', text: fmtMm(h) });
        }
      }
      break;
    case 'circle':
      f.push(
        num('中心 X', e.center.x, (v) => ({ ...e, center: { ...e.center, x: v } })), num('中心 Y', e.center.y, (v) => ({ ...e, center: { ...e.center, y: v } })),
        num('半径', e.radius, (v) => (v > 0 ? { ...e, radius: v } : null)), num('直径', e.radius * 2, (v) => (v > 0 ? { ...e, radius: v / 2 } : null)),
      );
      break;
    case 'arc':
      f.push(
        num('中心 X', e.center.x, (v) => ({ ...e, center: { ...e.center, x: v } })), num('中心 Y', e.center.y, (v) => ({ ...e, center: { ...e.center, y: v } })),
        num('半径', e.radius, (v) => (v > 0 ? { ...e, radius: v } : null)),
        num('開始角', radToDeg(e.startAngle), (v) => ({ ...e, startAngle: degToRad(v) }), '°'),
        num('終了角', radToDeg(e.endAngle), (v) => ({ ...e, endAngle: degToRad(v) }), '°'),
        { label: '中心角', text: `${fmtNum(radToDeg(ccwSweep(e.startAngle, e.endAngle)), 2)}°` },
      );
      break;
    case 'text':
      f.push(
        { label: '文字列', edit: { value: e.text, kind: 'text', apply: (v) => (String(v).trim() ? { ...e, text: String(v) } : null) } },
        num('文字高', e.height, (v) => (v > 0 ? { ...e, height: v } : null)),
        num('角度', radToDeg(e.rotation), (v) => ({ ...e, rotation: degToRad(v) }), '°'),
        num('X', e.position.x, (v) => ({ ...e, position: { ...e.position, x: v } })), num('Y', e.position.y, (v) => ({ ...e, position: { ...e.position, y: v } })),
      );
      break;
    case 'dimension': {
      const g = computeDimension(e.p1, e.p2, e.offset, 0, 0, e.orientation);
      const o = e.orientation ?? 'aligned';
      f.push(
        { label: '種類', text: o === 'aligned' ? '平行' : o === 'horizontal' ? '水平' : '垂直' },
        { label: '寸法値', text: `${formatDimension(g.value)} mm` },
        num('寸法線の離れ', e.offset, (v) => ({ ...e, offset: v })),
      );
      break;
    }
    case 'angularDim':
      f.push({ label: '角度', text: formatAngle(angularValueDeg(e.startAngle, e.endAngle)) }, num('円弧の半径', e.radius, (v) => (v > 0 ? { ...e, radius: v } : null)));
      break;
    case 'radialDim':
      f.push({ label: e.diameter ? '直径' : '半径', text: `${formatDimension(e.diameter ? e.radius * 2 : e.radius)} mm` });
      break;
    case 'hatch':
      f.push(
        num('間隔（用紙上）', e.spacing, (v) => (v > 0 ? { ...e, spacing: v } : null)),
        num('角度', radToDeg(e.angle), (v) => ({ ...e, angle: degToRad(v) }), '°'),
      );
      break;
  }
  const len = entityLength(e);
  if (len !== null) f.push({ label: '延長', text: `${fmtMm(len)}（${fmtM(len)}）` });
  const area = entityArea(e);
  if (area !== null) f.push({ label: '面積', text: fmtM2(area) });
  return f;
};

const EditableField = ({ field, onApply }: { field: Field; onApply: (e: Entity) => void }) => {
  const ed = field.edit!;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = ed.kind === 'number' ? parseNumber(draft) : draft;
    setDraft(null);
    if (v === null) return;
    const next = ed.apply(v);
    if (next) onApply(next);
  };
  return (
    <span>
      <input
        className={`field-input ${ed.kind === 'text' ? 'wide' : ''}`}
        value={draft ?? String(ed.value)}
        onChange={(x) => setDraft(x.target.value)}
        onBlur={commit}
        onKeyDown={(x) => { if (x.key === 'Enter') (x.target as HTMLInputElement).blur(); if (x.key === 'Escape') setDraft(null); }}
        data-field={field.label}
      />
      {ed.unit && <span className="muted"> {ed.unit}</span>}
    </span>
  );
};

/** 図形情報（選択図形の座標・寸法・レイヤー。数値は直接編集できる） */
export const PropertiesPanel = () => {
  const { doc, dispatch } = useDocumentStore();
  const { selection, activeCommand, hatchDefaults, set } = useEditorStore();
  const sel = doc.entities.filter((e) => selection.includes(e.id));
  const layerIds = new Set(sel.map((e) => e.layerId));
  const commonLayer = layerIds.size === 1 ? [...layerIds][0] : '';
  const replace = (ents: Entity[], label: string) => dispatch([{ op: 'replaceEntities', entities: ents }], label);
  const hatches = sel.filter((e): e is Extract<Entity, { type: 'hatch' }> => e.type === 'hatch');

  return (
    <section className="panel">
      <div className="panel-header"><span>図形情報</span></div>
      {activeCommand === 'ハッチング' && (
        <div className="props" style={{ marginBottom: 8 }}>
          <div className="prop-row"><span>ハッチ模様</span>
            <select value={hatchDefaults.pattern} onChange={(e) => set({ hatchDefaults: { ...hatchDefaults, pattern: e.target.value as HatchPattern } })}>
              {Object.entries(HATCH_PATTERN_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="prop-row"><span>間隔（用紙上mm）</span>
            <input className="field-input" value={hatchDefaults.spacing} onChange={(e) => { const n = parseNumber(e.target.value); if (n && n > 0) set({ hatchDefaults: { ...hatchDefaults, spacing: n } }); }} />
          </div>
          <div className="prop-row"><span>角度（°）</span>
            <input className="field-input" value={Math.round(radToDeg(hatchDefaults.angle))} onChange={(e) => { const n = parseNumber(e.target.value); if (n !== null) set({ hatchDefaults: { ...hatchDefaults, angle: degToRad(n) } }); }} />
          </div>
        </div>
      )}
      {sel.length === 0 ? (
        <p className="muted">図形が選択されていません</p>
      ) : (
        <div className="props" key={sel.map((e) => e.id).join(',')}>
          <div className="prop-row"><span>種類</span><span>{sel.length === 1 ? ENTITY_TYPE_LABELS[sel[0].type] : `${sel.length} 個の図形`}</span></div>
          <div className="prop-row">
            <span>レイヤー</span>
            <select value={commonLayer} onChange={(e) => replace(sel.map((x) => ({ ...x, layerId: e.target.value })), 'レイヤー変更')} data-testid="prop-layer">
              {!commonLayer && <option value="">（複数）</option>}
              {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          {hatches.length > 0 && hatches.length === sel.length && (
            <div className="prop-row"><span>ハッチ模様</span>
              <select value={hatches.every((h) => h.pattern === hatches[0].pattern) ? hatches[0].pattern : ''}
                onChange={(e) => replace(hatches.map((h) => ({ ...h, pattern: e.target.value as HatchPattern })), 'ハッチ模様変更')}>
                {Object.entries(HATCH_PATTERN_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          )}
          {sel.length === 1 && fieldsOf(sel[0]).map((f) => (
            <div className="prop-row" key={f.label}>
              <span>{f.label}</span>
              {f.edit ? <EditableField field={f} onApply={(x) => replace([x], `${f.label}変更`)} /> : <span>{f.text}</span>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
