import { useEffect, useMemo, useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { DEFAULT_HEIGHTS, layerBase, layerHeight } from './build';
import { parseNumber } from '../commands/inputParser';
import type { Layer } from '../model/types';

const Mm = ({ value, onCommit, testId }: { value: number; onCommit: (v: number) => void; testId?: string }) => {
  const [t, setT] = useState(String(value));
  useEffect(() => setT(String(value)), [value]);
  const commit = () => { const n = parseNumber(t); if (n !== null && n !== value) onCommit(n); else setT(String(value)); };
  return <input className="num-input" value={t} data-testid={testId} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
};

/** 3D表示：レイヤーごとの立ち上げ高さ・下端の設定 */
export const Layer3dPanel = ({ onFit, raised, flat }: { onFit: () => void; raised: number; flat: number }) => {
  const layers = useDocumentStore((s) => s.doc.layers);
  const entities = useDocumentStore((s) => s.doc.entities);
  const used = useMemo(() => new Set(entities.map((e) => e.layerId)), [entities]);
  const update = (l: Layer, patch: Partial<Layer>) =>
    useDocumentStore.getState().dispatch([{ op: 'updateLayer', id: l.id, patch }], `3D高さを変更: ${l.name}`);
  return (
    <div className="layer3d-panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-header">
        <span>3D表示</span>
        <div className="panel-actions">
          <button onClick={onFit} title="全体が見えるように">全体</button>
          <button onClick={() => useEditorStore.getState().set({ view3d: false })} data-testid="close-3d">2Dに戻る</button>
        </div>
      </div>
      <p className="muted">立ち上げ {raised} 個・平面 {flat} 個。左ドラッグ=回転、右ドラッグ=移動、ホイール=拡大縮小。高さ 0 のレイヤーは平面で表示します（文字・寸法は表示しません）。</p>
      <table className="layer3d-table">
        <thead><tr><th>レイヤー</th><th>高さ mm</th><th>下端 mm</th></tr></thead>
        <tbody>
          {layers.filter((l) => used.has(l.id)).map((l) => (
            <tr key={l.id}>
              <td><span className="swatch" style={{ background: l.color }} />{l.name}{l.height3d === undefined && DEFAULT_HEIGHTS[l.name] ? <span className="muted">（初期値）</span> : null}</td>
              <td><Mm value={layerHeight(l)} onCommit={(v) => update(l, { height3d: Math.max(0, v) })} testId={`h3d-${l.name}`} /></td>
              <td><Mm value={layerBase(l)} onCommit={(v) => update(l, { base3d: v })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
