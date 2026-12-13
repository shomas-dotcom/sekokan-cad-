import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { newId } from '../model/factory';
import { LINE_TYPE_LABELS, type Layer, type LineType } from '../model/types';
import { OperationError } from '../model/operations';

const LINE_WEIGHTS = [0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0];

/** レイヤー管理（色・線種・線幅・表示/非表示・現在レイヤー） */
export const LayerPanel = () => {
  const { doc, dispatch } = useDocumentStore();
  const log = useEditorStore((s) => s.appendLog);
  const [editing, setEditing] = useState<string | null>(null);

  const update = (l: Layer, patch: Partial<Omit<Layer, 'id'>>, label: string) =>
    dispatch([{ op: 'updateLayer', id: l.id, patch }], `レイヤー${label}`);

  const addLayer = () => {
    let n = doc.layers.length;
    let name = `レイヤー${n}`;
    while (doc.layers.some((l) => l.name === name)) name = `レイヤー${++n}`;
    const layer: Layer = { id: newId('layer'), name, color: '#ffffff', lineType: 'continuous', lineWeight: 0.25, visible: true };
    dispatch([{ op: 'addLayer', layer }, { op: 'setCurrentLayer', id: layer.id }], 'レイヤー追加');
    setEditing(layer.id);
  };

  const deleteCurrent = () => {
    try {
      dispatch([{ op: 'deleteLayer', id: doc.currentLayerId }], 'レイヤー削除');
    } catch (e) {
      log(e instanceof OperationError ? `レイヤー削除: ${e.message}` : String(e));
    }
  };

  const counts = new Map<string, number>();
  for (const e of doc.entities) counts.set(e.layerId, (counts.get(e.layerId) ?? 0) + 1);
  const currentHasEntities = (counts.get(doc.currentLayerId) ?? 0) > 0;

  return (
    <section className="panel">
      <div className="panel-header">
        <span>レイヤー</span>
        <div className="panel-actions">
          <button onClick={addLayer} title="レイヤーを追加">＋追加</button>
          <button onClick={deleteCurrent} disabled={currentHasEntities || doc.layers.length <= 1}
            title={currentHasEntities ? '図形があるレイヤーは削除できません' : '現在レイヤーを削除'}>削除</button>
        </div>
      </div>
      <table className="layer-table">
        <thead>
          <tr><th title="現在レイヤー">現</th><th title="表示">表示</th><th>色</th><th>名前</th><th>線種</th><th>線幅</th></tr>
        </thead>
        <tbody>
          {doc.layers.map((l) => (
            <tr key={l.id} className={l.id === doc.currentLayerId ? 'current' : ''} data-layer={l.name}>
              <td><input type="radio" name="currentLayer" checked={l.id === doc.currentLayerId}
                onChange={() => dispatch([{ op: 'setCurrentLayer', id: l.id }], '現在レイヤー変更')} /></td>
              <td><input type="checkbox" checked={l.visible} onChange={(e) => update(l, { visible: e.target.checked }, '表示切替')} /></td>
              <td><input type="color" value={l.color} onChange={(e) => update(l, { color: e.target.value }, '色変更')} /></td>
              <td className="layer-name" onDoubleClick={() => setEditing(l.id)} title="ダブルクリックで名前変更">
                {editing === l.id ? (
                  <input autoFocus defaultValue={l.name}
                    onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) update(l, { name: v }, '名前変更'); setEditing(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} />
                ) : (
                  <>{l.name} <span className="count">{counts.get(l.id) ?? 0}</span></>
                )}
              </td>
              <td>
                <select value={l.lineType} onChange={(e) => update(l, { lineType: e.target.value as LineType }, '線種変更')}>
                  {Object.entries(LINE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </td>
              <td>
                <select value={l.lineWeight} onChange={(e) => update(l, { lineWeight: Number(e.target.value) }, '線幅変更')}>
                  {[...new Set([...LINE_WEIGHTS, l.lineWeight])].sort((a, b) => a - b).map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
