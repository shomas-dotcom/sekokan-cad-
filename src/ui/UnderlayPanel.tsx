import { useDocumentStore } from '../store/documentStore';
import { runCommand } from '../commands/controller';

/** 下図の一覧（表示・不透明度・縮尺合わせ・移動・削除） */
export const UnderlayPanel = () => {
  const { doc, dispatch } = useDocumentStore();
  if (doc.underlays.length === 0) return null;
  return (
    <section className="panel" data-testid="underlay-panel">
      <div className="panel-header">
        <span>下図</span>
        <div className="panel-actions">
          <button onClick={() => runCommand('UNDERLAYSCALE')} title="下図上の2点と実際の長さで縮尺を合わせる">縮尺合わせ</button>
          <button onClick={() => runCommand('UNDERLAYMOVE')}>移動</button>
        </div>
      </div>
      {doc.underlays.map((u) => (
        <div key={u.id} className="prop-row" style={{ alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={u.visible} onChange={(e) => dispatch([{ op: 'updateUnderlay', id: u.id, patch: { visible: e.target.checked } }], '下図表示切替')} />
            {u.name}
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="range" min={0.1} max={1} step={0.05} value={u.opacity} title="濃さ"
              onChange={(e) => dispatch([{ op: 'updateUnderlay', id: u.id, patch: { opacity: Number(e.target.value) } }], '下図の濃さ')} />
            <button onClick={() => dispatch([{ op: 'deleteUnderlay', id: u.id }], '下図削除')}>削除</button>
          </span>
        </div>
      ))}
      <p className="muted small">幅 {Math.round(doc.underlays[doc.underlays.length - 1].width).toLocaleString()} mm（最後の下図）</p>
    </section>
  );
};
