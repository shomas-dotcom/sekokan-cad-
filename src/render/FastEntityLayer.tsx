import { memo, useCallback } from 'react';
import { Layer, Shape } from 'react-konva';
import type { Context as KonvaContext } from 'konva/lib/Context';
import type { Viewport, BBox } from '../geometry/viewport';
import { screenToWorld } from '../geometry/viewport';
import { hatchDots, hatchLines } from '../geometry/hatch';
import { spatialIndexOf } from '../model/spatialIndex';
import type { DrawingSettings, Entity, Layer as CadLayer } from '../model/types';
import { COLORS, layerStroke } from './style';

/**
 * 図形の一括描画（大きな図面用）。
 * 直線・連続線・円・円弧・文字・ハッチングを、React の部品を作らずに Canvas へ直接描く。
 * - 表示範囲の図形だけを空間索引で取り出す
 * - レイヤー（線の色・線種・線幅）ごとに1本のパスにまとめて描く
 * - 画面上で 0.4px 未満の図形・2px 未満の文字は描かない
 * 寸法（3種）は数が少なく描き方が複雑なため、従来の EntityShape で描く。
 */

export const FAST_TYPES = new Set<Entity['type']>(['line', 'polyline', 'circle', 'arc', 'text', 'hatch']);

interface Props {
  entities: Entity[];
  layerMap: Map<string, CadLayer>;
  viewport: Viewport;
  width: number;
  height: number;
  selSet: Set<string>;
  settings: DrawingSettings;
}

const MIN_PX = 0.4;
const MIN_TEXT_PX = 2;

const pathOf = (c: CanvasRenderingContext2D, e: Entity, v: Viewport) => {
  const X = (x: number) => v.originX + x * v.zoom;
  const Y = (y: number) => v.originY - y * v.zoom;
  switch (e.type) {
    case 'line':
      c.moveTo(X(e.p1.x), Y(e.p1.y));
      c.lineTo(X(e.p2.x), Y(e.p2.y));
      break;
    case 'polyline':
      e.points.forEach((p, i) => (i === 0 ? c.moveTo(X(p.x), Y(p.y)) : c.lineTo(X(p.x), Y(p.y))));
      if (e.closed && e.points.length > 2) c.lineTo(X(e.points[0].x), Y(e.points[0].y));
      break;
    case 'circle': {
      const r = e.radius * v.zoom;
      c.moveTo(X(e.center.x) + r, Y(e.center.y));
      c.arc(X(e.center.x), Y(e.center.y), r, 0, Math.PI * 2);
      break;
    }
    case 'arc': {
      const r = e.radius * v.zoom;
      const cx = X(e.center.x), cy = Y(e.center.y);
      c.moveTo(cx + r * Math.cos(-e.startAngle), cy + r * Math.sin(-e.startAngle));
      c.arc(cx, cy, r, -e.startAngle, -e.endAngle, true);
      break;
    }
    default:
  }
};

const hatchClip = (c: CanvasRenderingContext2D, e: Extract<Entity, { type: 'hatch' }>, v: Viewport) => {
  const b = e.boundary;
  c.beginPath();
  if (b.kind === 'circle') {
    c.arc(v.originX + b.center.x * v.zoom, v.originY - b.center.y * v.zoom, b.radius * v.zoom, 0, Math.PI * 2);
  } else {
    for (const ring of [b.points, ...(b.holes ?? [])]) {
      ring.forEach((p, i) => (i === 0 ? c.moveTo(v.originX + p.x * v.zoom, v.originY - p.y * v.zoom) : c.lineTo(v.originX + p.x * v.zoom, v.originY - p.y * v.zoom)));
      c.closePath();
    }
  }
};

const drawHatch = (c: CanvasRenderingContext2D, e: Extract<Entity, { type: 'hatch' }>, box: BBox, view: BBox, v: Viewport, color: string, scale: number) => {
  hatchClip(c, e, v);
  c.save();
  if (e.pattern === 'solid') {
    c.globalAlpha = 0.35;
    c.fillStyle = color;
    c.fill('evenodd');
    c.restore();
    return;
  }
  c.clip('evenodd');
  // 模様は表示範囲と重なる部分だけ作る
  const area = { minX: Math.max(box.minX, view.minX), minY: Math.max(box.minY, view.minY), maxX: Math.min(box.maxX, view.maxX), maxY: Math.min(box.maxY, view.maxY) };
  const sp = Math.max(e.spacing * scale, 3 / v.zoom);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 1;
  c.setLineDash([]);
  c.beginPath();
  if (e.pattern === 'dots') {
    const r = Math.max(1, sp * v.zoom * 0.12);
    for (const p of hatchDots(area, sp)) {
      const x = v.originX + p.x * v.zoom, y = v.originY - p.y * v.zoom;
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, Math.PI * 2);
    }
  } else {
    const angles = e.pattern === 'cross' ? [e.angle, e.angle + Math.PI / 2] : [e.angle];
    for (const a of angles) for (const [p, q] of hatchLines(area, a, sp)) {
      c.moveTo(v.originX + p.x * v.zoom, v.originY - p.y * v.zoom);
      c.lineTo(v.originX + q.x * v.zoom, v.originY - q.y * v.zoom);
    }
  }
  c.stroke();
  c.restore();
};

export const drawEntitiesFast = (c: CanvasRenderingContext2D, p: Props): { drawn: number; skipped: number } => {
  const { entities, layerMap, viewport: v, width, height, selSet, settings } = p;
  const idx = spatialIndexOf(entities);
  const tl = screenToWorld(v, { x: 0, y: 0 });
  const br = screenToWorld(v, { x: width, y: height });
  const view: BBox = { minX: Math.min(tl.x, br.x), minY: Math.min(tl.y, br.y), maxX: Math.max(tl.x, br.x), maxY: Math.max(tl.y, br.y) };
  const minW = MIN_PX / v.zoom;
  /** レイヤー（＋選択）ごとの描画グループ */
  const groups = new Map<string, Entity[]>();
  const texts: Entity[] = [];
  const hatches: number[] = [];
  let drawn = 0, skipped = 0;
  for (const i of idx.query(view)) {
    const e = entities[i];
    if (!FAST_TYPES.has(e.type)) continue;
    const b = idx.boxes[i]!;
    if (e.type === 'text') {
      if (e.height * v.zoom < MIN_TEXT_PX) { skipped++; continue; }
      texts.push(e);
      continue;
    }
    if (b.maxX - b.minX < minW && b.maxY - b.minY < minW) { skipped++; continue; }
    if (e.type === 'hatch') { hatches.push(i); continue; }
    const key = selSet.has(e.id) ? '\u0000sel' : e.color ? `${e.layerId}\u0000${e.color}` : e.layerId;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(e);
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // ハッチングは線より下に描く
  for (const i of hatches) {
    const e = entities[i];
    if (e.type !== 'hatch') continue;
    const layer = layerMap.get(e.layerId);
    const sel = selSet.has(e.id);
    const color = sel ? COLORS.selection : e.color ?? layer?.color ?? '#ffffff';
    drawHatch(c, e, idx.boxes[i] ?? view, view, v, color, settings.scale);
    if (sel) {
      hatchClip(c, e, v);
      c.strokeStyle = COLORS.selection; c.lineWidth = 2; c.setLineDash([6, 4]); c.stroke();
    }
    drawn++;
  }
  for (const [key, list] of groups) {
    const [layerId, color] = key.split('\u0000');
    const style = key === '\u0000sel' ? { stroke: COLORS.selection, strokeWidth: 2, dash: [6, 4] } : { ...layerStroke(layerMap.get(layerId)), ...(color ? { stroke: color } : {}) };
    c.strokeStyle = style.stroke;
    c.lineWidth = style.strokeWidth;
    c.setLineDash(style.dash ?? []);
    c.beginPath();
    for (const e of list) pathOf(c, e, v);
    c.stroke();
    drawn += list.length;
  }
  c.setLineDash([]);
  c.textBaseline = 'alphabetic';
  let font = '';
  for (const e of texts) {
    if (e.type !== 'text') continue;
    const fs = e.height * v.zoom;
    const f = `${fs.toFixed(1)}px 'Noto Sans JP', 'Yu Gothic', sans-serif`;
    if (f !== font) { c.font = f; font = f; }
    c.fillStyle = selSet.has(e.id) ? COLORS.selection : e.color ?? layerMap.get(e.layerId)?.color ?? '#ffffff';
    const x = v.originX + e.position.x * v.zoom, y = v.originY - e.position.y * v.zoom;
    const lines = e.text.split('\n');
    if (e.rotation === 0 && lines.length === 1) { c.fillText(e.text, x, y); }
    else {
      c.save();
      c.translate(x, y);
      c.rotate(-e.rotation);
      lines.forEach((s, k) => c.fillText(s, 0, k * fs * 1.25));
      c.restore();
    }
    drawn++;
  }
  return { drawn, skipped };
};

/** 一括描画のレイヤー。表示範囲・図形・選択が変わったときだけ描き直す */
export const FastEntityLayer = memo((p: Props) => {
  const scene = useCallback((ctx: KonvaContext) => {
    const c = (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
    drawEntitiesFast(c, p);
  }, [p]);
  return (
    <Layer listening={false}>
      <Shape sceneFunc={scene} listening={false} perfectDrawEnabled={false} />
    </Layer>
  );
});
