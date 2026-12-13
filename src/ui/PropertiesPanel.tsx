import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { ENTITY_TYPE_LABELS, type Entity } from '../model/types';
import { entityArea, entityLength } from '../quantity';
import { distance, ccwSweep } from '../geometry/vec';
import { formatDimension } from '../geometry/dimension';
import { fmtDeg, fmtM, fmtM2, fmtMm, fmtPt } from './format';

const rows = (e: Entity): [string, string][] => {
  const r: [string, string][] = [];
  switch (e.type) {
    case 'line':
      r.push(['始点', fmtPt(e.p1)], ['終点', fmtPt(e.p2)], ['長さ', fmtMm(distance(e.p1, e.p2))]);
      break;
    case 'polyline':
      r.push(['頂点数', String(e.points.length)], ['閉じた図形', e.closed ? 'はい' : 'いいえ']);
      if (e.shape === 'rectangle') {
        r.push(['幅', fmtMm(distance(e.points[0], e.points[1]))], ['高さ', fmtMm(distance(e.points[1], e.points[2]))]);
      }
      break;
    case 'circle':
      r.push(['中心', fmtPt(e.center)], ['半径', fmtMm(e.radius)], ['直径', fmtMm(e.radius * 2)]);
      break;
    case 'arc':
      r.push(['中心', fmtPt(e.center)], ['半径', fmtMm(e.radius)], ['開始角', fmtDeg(e.startAngle)], ['中心角', fmtDeg(ccwSweep(e.startAngle, e.endAngle))]);
      break;
    case 'text':
      r.push(['基準点', fmtPt(e.position)], ['文字列', e.text], ['文字高', fmtMm(e.height)]);
      break;
    case 'dimension':
      r.push(['寸法値', `${formatDimension(distance(e.p1, e.p2))} mm`], ['1点目', fmtPt(e.p1)], ['2点目', fmtPt(e.p2)]);
      break;
  }
  const len = entityLength(e);
  if (len !== null) r.push(['延長', `${fmtMm(len)}（${fmtM(len)}）`]);
  const area = entityArea(e);
  if (area !== null) r.push(['面積', fmtM2(area)]);
  return r;
};

/** 図形情報（選択図形の座標・寸法・レイヤー） */
export const PropertiesPanel = () => {
  const { doc, dispatch } = useDocumentStore();
  const selection = useEditorStore((s) => s.selection);
  const sel = doc.entities.filter((e) => selection.includes(e.id));
  const layerIds = new Set(sel.map((e) => e.layerId));
  const commonLayer = layerIds.size === 1 ? [...layerIds][0] : '';

  const changeLayer = (layerId: string) =>
    dispatch([{ op: 'replaceEntities', entities: sel.map((e) => ({ ...e, layerId })) }], 'レイヤー変更');

  return (
    <section className="panel">
      <div className="panel-header"><span>図形情報</span></div>
      {sel.length === 0 ? (
        <p className="muted">図形が選択されていません</p>
      ) : (
        <div className="props">
          <div className="prop-row"><span>種類</span><span>{sel.length === 1 ? ENTITY_TYPE_LABELS[sel[0].type] : `${sel.length} 個の図形`}</span></div>
          <div className="prop-row">
            <span>レイヤー</span>
            <select value={commonLayer} onChange={(e) => changeLayer(e.target.value)} data-testid="prop-layer">
              {!commonLayer && <option value="">（複数）</option>}
              {doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          {sel.length === 1 && rows(sel[0]).map(([k, v]) => (
            <div className="prop-row" key={k}><span>{k}</span><span>{v}</span></div>
          ))}
        </div>
      )}
    </section>
  );
};
