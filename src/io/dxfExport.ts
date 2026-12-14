import { DxfWriter, LWPolylineFlags, TrueColor, Units, point3d } from '@tarikjabiri/dxf';
import { radToDeg } from '../geometry/vec';
import type { CadDocument, LineType } from '../model/types';
import { entityToPlotItems } from './plot';
import { hexToAci } from './aci';

/**
 * DXF 書出し（AutoCAD 2007 形式 = UTF-8 のため日本語レイヤー名・文字も可）。
 * 直線・連続線・円・円弧・文字はそのまま、寸法とハッチングは線と文字に分解して書き出す。
 */
const LTYPE: Record<LineType, string> = { continuous: 'Continuous', dashed: 'DASHED', center: 'CENTER', hidden: 'HIDDEN' };

export const exportDxf = (doc: CadDocument): string => {
  const dxf = new DxfWriter();
  dxf.setUnits(Units.Millimeters);
  dxf.addLType('DASHED', '__ __ __', [12, -6]);
  dxf.addLType('CENTER', '____ _ ____', [20, -5, 4, -5]);
  dxf.addLType('HIDDEN', '_ _ _', [4, -4]);
  const layerName = new Map<string, string>();
  for (const l of doc.layers) {
    const name = l.name.replace(/[<>/\\":;?*|=`]/g, '_') || '0';
    layerName.set(l.id, name);
    dxf.addLayer(name, hexToAci(l.color), LTYPE[l.lineType]);
  }
  const layerById = new Map(doc.layers.map((l) => [l.id, l]));
  for (const e of doc.entities) {
    const layer = layerById.get(e.layerId)!;
    const o = { layerName: layerName.get(e.layerId), ...(e.color && e.color !== layer.color ? { trueColor: String(TrueColor.fromHex(e.color)) } : {}) };
    switch (e.type) {
      case 'line':
        dxf.addLine(point3d(e.p1.x, e.p1.y), point3d(e.p2.x, e.p2.y), o);
        break;
      case 'polyline':
        dxf.addLWPolyline(e.points.map((p) => ({ point: { x: p.x, y: p.y } })), { ...o, flags: e.closed ? LWPolylineFlags.Closed : LWPolylineFlags.None });
        break;
      case 'circle':
        dxf.addCircle(point3d(e.center.x, e.center.y), e.radius, o);
        break;
      case 'arc':
        dxf.addArc(point3d(e.center.x, e.center.y), e.radius, radToDeg(e.startAngle), radToDeg(e.endAngle), o);
        break;
      case 'text':
        dxf.addText(point3d(e.position.x, e.position.y), e.height, e.text, { ...o, rotation: radToDeg(e.rotation) });
        break;
      default:
        // 寸法・ハッチングは分解して出力
        for (const it of entityToPlotItems(e, layer, doc.settings)) {
          const color = it.color !== layer.color ? { trueColor: String(TrueColor.fromHex(it.color)) } : {};
          if (it.kind === 'text') {
            const p = it.pos;
            dxf.addText(point3d(p.x, p.y), it.height, it.text, { ...o, ...color, rotation: radToDeg(it.rotation) });
          } else if (it.pts.length === 2 && it.kind === 'path') {
            dxf.addLine(point3d(it.pts[0].x, it.pts[0].y), point3d(it.pts[1].x, it.pts[1].y), { ...o, ...color });
          } else {
            dxf.addLWPolyline(it.pts.map((p) => ({ point: { x: p.x, y: p.y } })), { ...o, ...color, flags: it.kind === 'fill' || it.closed ? LWPolylineFlags.Closed : LWPolylineFlags.None });
          }
        }
    }
  }
  return dxf.stringify();
};
