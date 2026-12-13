import type { Vec2 } from './vec';

/**
 * 画面座標（px、Y軸下向き）と図面座標（mm、Y軸上向き）の変換。
 * 図形データは常にmmで保持し、表示倍率は Viewport のみが持つ。
 */
export interface Viewport {
  /** 図面原点(0,0)が表示される画面上のX座標(px) */
  originX: number;
  /** 図面原点(0,0)が表示される画面上のY座標(px) */
  originY: number;
  /** 1mmあたりのピクセル数 */
  zoom: number;
}

export const MIN_ZOOM = 1e-4;
export const MAX_ZOOM = 1e3;

export const worldToScreen = (v: Viewport, p: Vec2): Vec2 => ({
  x: v.originX + p.x * v.zoom,
  y: v.originY - p.y * v.zoom,
});

export const screenToWorld = (v: Viewport, s: Vec2): Vec2 => ({
  x: (s.x - v.originX) / v.zoom,
  y: (v.originY - s.y) / v.zoom,
});

/** 画面上の長さ(px)を図面上の長さ(mm)に変換 */
export const screenLengthToWorld = (v: Viewport, px: number): number => px / v.zoom;
export const worldLengthToScreen = (v: Viewport, mm: number): number => mm * v.zoom;

/** 画面上の点 anchor を固定したまま倍率を factor 倍する（マウスホイール拡大縮小） */
export const zoomAt = (v: Viewport, anchor: Vec2, factor: number): Viewport => {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  const world = screenToWorld(v, anchor);
  return {
    zoom,
    originX: anchor.x - world.x * zoom,
    originY: anchor.y + world.y * zoom,
  };
};

export const pan = (v: Viewport, dx: number, dy: number): Viewport => ({
  ...v,
  originX: v.originX + dx,
  originY: v.originY + dy,
});

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 図面範囲 box が画面(width×height)に収まるように表示 */
export const fitBox = (box: BBox, width: number, height: number, marginPx = 40): Viewport => {
  const w = Math.max(box.maxX - box.minX, 1);
  const h = Math.max(box.maxY - box.minY, 1);
  const zoom = Math.min(
    MAX_ZOOM,
    Math.max(MIN_ZOOM, Math.min((width - marginPx * 2) / w, (height - marginPx * 2) / h)),
  );
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  return { zoom, originX: width / 2 - cx * zoom, originY: height / 2 + cy * zoom };
};
