import type { Vec2 } from '../geometry/vec';
import { add, fromPolar, normalize, perp, scale, sub, ccwSweep } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import { angularValueDeg, computeDimension, computeRadialDimension, formatAngle, formatDimension } from '../geometry/dimension';
import { clipSegmentToCircle, clipSegmentToRings, hatchDots, hatchLines } from '../geometry/hatch';
import { entityBBox, pointInBoundary } from '../model/entityGeometry';
import type { DrawingSettings, Entity, Layer, LineType } from '../model/types';

/**
 * 出力（PDFなど）用に図形を単純な描画要素へ分解する（図面座標mmのまま）。
 * 画面描画（render）とは独立しており、印刷用の線幅・線種を保持する。
 */
export type PlotItem =
  | { kind: 'path'; pts: Vec2[]; closed: boolean; color: string; weight: number; lineType: LineType }
  | { kind: 'fill'; pts: Vec2[]; color: string; opacity: number }
  | { kind: 'text'; pos: Vec2; text: string; height: number; rotation: number; color: string; align: 'left' | 'center'; valign: 'bottom' | 'middle' };

const arcPoints = (c: Vec2, r: number, start: number, sweep: number): Vec2[] => {
  const n = Math.max(8, Math.ceil((Math.abs(sweep) / (Math.PI * 2)) * 180));
  return Array.from({ length: n + 1 }, (_, i) => add(c, fromPolar(r, start + (sweep * i) / n)));
};

export const entityToPlotItems = (e: Entity, layer: Layer, settings: DrawingSettings): PlotItem[] => {
  const color = e.color ?? layer.color;
  const weight = layer.lineWeight;
  const lt = layer.lineType;
  const path = (pts: Vec2[], closed = false, lineType: LineType = lt): PlotItem => ({ kind: 'path', pts, closed, color, weight, lineType });
  const k = settings.scale;
  switch (e.type) {
    case 'line':
      return [path([e.p1, e.p2])];
    case 'polyline':
      return [path(e.points, e.closed)];
    case 'circle':
      return [path(arcPoints(e.center, e.radius, 0, Math.PI * 2), true)];
    case 'arc':
      return [path(arcPoints(e.center, e.radius, e.startAngle, ccwSweep(e.startAngle, e.endAngle)))];
    case 'text':
      return [{ kind: 'text', pos: e.position, text: e.text, height: e.height, rotation: e.rotation, color, align: 'left', valign: 'bottom' }];
    case 'dimension': {
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const g = computeDimension(e.p1, e.p2, e.offset, 1.5 * k, 0.8 * k, e.orientation);
      const dir = normalize(sub(g.dimEnd, g.dimStart));
      const n = perp(dir);
      const arrow = (tip: Vec2, d: Vec2): PlotItem => {
        const back = sub(tip, scale(d, 2.5 * k));
        return { kind: 'fill', pts: [tip, add(back, scale(n, 0.6 * k)), sub(back, scale(n, 0.6 * k))], color, opacity: 1 };
      };
      return [
        path(g.ext1, false, 'continuous'), path(g.ext2, false, 'continuous'), path([g.dimStart, g.dimEnd], false, 'continuous'),
        ...(g.value > 0 ? [arrow(g.dimStart, scale(dir, -1)), arrow(g.dimEnd, dir)] : []),
        { kind: 'text', pos: g.textPosition, text: formatDimension(g.value), height: textH, rotation: g.textAngle, color, align: 'center', valign: 'bottom' },
      ];
    }
    case 'angularDim': {
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const sweep = ccwSweep(e.startAngle, e.endAngle);
      const mid = e.startAngle + sweep / 2;
      let ta = mid - Math.PI / 2;
      if (ta > Math.PI / 2) ta -= Math.PI;
      if (ta < -Math.PI / 2) ta += Math.PI;
      return [
        path([e.center, add(e.center, fromPolar(e.radius + 1.5 * k, e.startAngle))], false, 'continuous'),
        path([e.center, add(e.center, fromPolar(e.radius + 1.5 * k, e.endAngle))], false, 'continuous'),
        path(arcPoints(e.center, e.radius, e.startAngle, sweep), false, 'continuous'),
        { kind: 'text', pos: add(e.center, fromPolar(e.radius + 0.8 * k, mid)), text: formatAngle(angularValueDeg(e.startAngle, e.endAngle)), height: textH, rotation: ta, color, align: 'center', valign: 'middle' },
      ];
    }
    case 'radialDim': {
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const g = computeRadialDimension(e.center, e.radius, e.angle, e.diameter);
      const dir = { x: Math.cos(e.angle), y: Math.sin(e.angle) };
      const n = perp(dir);
      const arrow = (tip: Vec2, d: Vec2): PlotItem => {
        const back = sub(tip, scale(d, 2.5 * k));
        return { kind: 'fill', pts: [tip, add(back, scale(n, 0.6 * k)), sub(back, scale(n, 0.6 * k))], color, opacity: 1 };
      };
      const mid = add(e.center, scale(dir, e.diameter ? 0 : e.radius / 2));
      return [
        path([g.tail, g.tip], false, 'continuous'),
        arrow(g.tip, dir),
        ...(e.diameter ? [arrow(g.tail, scale(dir, -1))] : []),
        { kind: 'text', pos: add(mid, scale(perp({ x: Math.cos(g.textAngle), y: Math.sin(g.textAngle) }), 0.6 * k)), text: g.label, height: textH, rotation: g.textAngle, color, align: 'center', valign: 'bottom' },
      ];
    }
    case 'hatch': {
      const b = e.boundary;
      const box = entityBBox(e) as BBox;
      const c = e.color ?? color;
      const bpts = b.kind === 'polygon' ? b.points : arcPoints(b.center, b.radius, 0, Math.PI * 2);
      if (e.pattern === 'solid') return [{ kind: 'fill', pts: bpts, color: c, opacity: 0.35 }];
      const sp = e.spacing * k;
      if (e.pattern === 'dots') {
        return hatchDots(box, sp).filter((p) => pointInBoundary(p, b)).map((p) => ({
          kind: 'path' as const, pts: arcPoints(p, sp * 0.12, 0, Math.PI * 2).filter((_, i) => i % 15 === 0), closed: true, color: c, weight: 0.13, lineType: 'continuous' as const,
        }));
      }
      const angles = e.pattern === 'cross' ? [e.angle, e.angle + Math.PI / 2] : [e.angle];
      const res: PlotItem[] = [];
      for (const a of angles) {
        for (const [p, q] of hatchLines(box, a, sp, 5000)) {
          const segs = b.kind === 'circle' ? clipSegmentToCircle(p, q, b.center, b.radius) : clipSegmentToRings(p, q, [b.points, ...(b.holes ?? [])]);
          for (const sg of segs) res.push({ kind: 'path', pts: sg, closed: false, color: c, weight: 0.13, lineType: 'continuous' });
        }
      }
      return res;
    }
  }
};

export const documentPlotItems = (entities: Entity[], layers: Layer[], settings: DrawingSettings): PlotItem[] => {
  const map = new Map(layers.map((l) => [l.id, l]));
  return entities.flatMap((e) => {
    const l = map.get(e.layerId);
    return l && l.visible ? entityToPlotItems(e, l, settings) : [];
  });
};

