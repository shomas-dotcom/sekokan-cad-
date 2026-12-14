import { jsPDF } from 'jspdf';
import type { Vec2 } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import type { CadDocument } from '../model/types';
import { documentPlotItems, type PlotItem } from './plot';

/**
 * PDF縮尺指定出力。図面座標(mm) ÷ 縮尺 = 用紙上の長さ(mm)。
 * 例）1:100 で 5,000mm の線 → 用紙上 50mm。
 */

export type PaperSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export const PAPER_MM: Record<PaperSize, [number, number]> = {
  A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841],
};

export interface PdfExportOptions {
  paper: PaperSize;
  orientation: 'landscape' | 'portrait';
  /** 縮尺の分母 */
  scale: number;
  /** 出力する図面範囲（mm）。用紙の中央に配置 */
  range: BBox;
  /** 白黒出力 */
  monochrome: boolean;
  /** 図面名・縮尺の注記を右下に入れる */
  title?: string;
  /** 文字を画像として描くための関数（ブラウザでは日本語対応のため必須）。省略時は PDF 標準フォント（英数字のみ） */
  renderText?: (text: string, color: string) => { dataUrl: string; aspect: number };
}

export const paperSizeMm = (paper: PaperSize, orientation: 'landscape' | 'portrait'): { w: number; h: number } => {
  const [a, b] = PAPER_MM[paper];
  return orientation === 'landscape' ? { w: a, h: b } : { w: b, h: a };
};

/** 図面座標 → 用紙座標（mm、左上原点・下向き） */
export const plotTransform = (range: BBox, paperW: number, paperH: number, scale: number) => {
  const cx = (range.minX + range.maxX) / 2;
  const cy = (range.minY + range.maxY) / 2;
  return (p: Vec2): Vec2 => ({ x: paperW / 2 + (p.x - cx) / scale, y: paperH / 2 - (p.y - cy) / scale });
};

/** 範囲が用紙（余白 margin mm）に収まるか */
export const fitsPaper = (range: BBox, paperW: number, paperH: number, scale: number, margin = 10): boolean =>
  (range.maxX - range.minX) / scale <= paperW - margin * 2 + 1e-9 && (range.maxY - range.minY) / scale <= paperH - margin * 2 + 1e-9;

/** 範囲が収まる最小の一般的な縮尺 */
export const COMMON_SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 250, 300, 400, 500, 600, 1000, 1500, 2000, 2500, 5000];
export const suggestScale = (range: BBox, paperW: number, paperH: number, margin = 10): number =>
  COMMON_SCALES.find((s) => fitsPaper(range, paperW, paperH, s, margin)) ?? COMMON_SCALES[COMMON_SCALES.length - 1];

const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 黒背景用の明るい色は紙では見えないので黒にする */
export const printColor = (hex: string, monochrome: boolean): [number, number, number] => {
  if (monochrome) return [0, 0, 0];
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.85 ? [0, 0, 0] : [r, g, b];
};

const DASH: Record<string, number[]> = { continuous: [], dashed: [3, 1.5], center: [6, 1.5, 1, 1.5], hidden: [1, 1] };

export const exportPdf = (doc: CadDocument, opts: PdfExportOptions): jsPDF => {
  const { w, h } = paperSizeMm(opts.paper, opts.orientation);
  const pdf = new jsPDF({ orientation: opts.orientation, unit: 'mm', format: opts.paper.toLowerCase() });
  const T = plotTransform(opts.range, w, h, opts.scale);
  const items = documentPlotItems(doc.entities, doc.layers, doc.settings);

  const drawText = (it: Extract<PlotItem, { kind: 'text' }>) => {
    const hPaper = it.height / opts.scale;
    if (hPaper < 0.3) return;
    const p = T(it.pos);
    const rot = it.rotation;
    if (opts.renderText) {
      const img = opts.renderText(it.text, it.color);
      const wPaper = hPaper * img.aspect;
      // 基準点から画像の左下（回転の中心）を求める。用紙座標は下向き。jsPDF は (x, y+高さ) を中心に反時計回りに回転する
      const ox = it.align === 'center' ? -wPaper / 2 : 0;
      const dn = it.valign === 'middle' ? hPaper / 2 : 0;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const bl = { x: p.x + ox * c + dn * s, y: p.y - ox * s + dn * c };
      pdf.addImage(img.dataUrl, 'PNG', bl.x, bl.y - hPaper, wPaper, hPaper, undefined, 'FAST', (rot * 180) / Math.PI);
    } else {
      pdf.setFontSize((hPaper / 25.4) * 72);
      pdf.text(it.text, p.x, p.y, { angle: (rot * 180) / Math.PI, align: it.align === 'center' ? 'center' : 'left', baseline: it.valign === 'middle' ? 'middle' : 'bottom' });
    }
  };

  for (const it of items) {
    if (it.kind === 'text') { drawText(it); continue; }
    const [r, g, b] = printColor(it.color, opts.monochrome);
    const pts = it.pts.map(T);
    if (pts.length < 2) continue;
    if (it.kind === 'fill') {
      pdf.saveGraphicsState();
      if (it.opacity < 1) pdf.setGState(new (pdf as unknown as { GState: new (o: object) => unknown }).GState({ opacity: it.opacity }) as never);
      pdf.setFillColor(r, g, b);
      pdf.lines(pts.slice(1).map((q, i) => [q.x - pts[i].x, q.y - pts[i].y]), pts[0].x, pts[0].y, [1, 1], 'F', true);
      pdf.restoreGraphicsState();
      continue;
    }
    pdf.setDrawColor(r, g, b);
    pdf.setLineWidth(it.weight);
    pdf.setLineDashPattern(DASH[it.lineType] ?? [], 0);
    pdf.lines(pts.slice(1).map((q, i) => [q.x - pts[i].x, q.y - pts[i].y]), pts[0].x, pts[0].y, [1, 1], 'S', it.closed);
  }
  pdf.setLineDashPattern([], 0);

  if (opts.title !== undefined) {
    const note = `${opts.title}  S=1:${opts.scale}  ${opts.paper}`;
    const hPaper = 3;
    if (opts.renderText) {
      const img = opts.renderText(note, '#000000');
      pdf.addImage(img.dataUrl, 'PNG', w - 10 - hPaper * img.aspect, h - 7 - hPaper, hPaper * img.aspect, hPaper);
    } else {
      pdf.setFontSize(8);
      pdf.text(note, w - 10, h - 7, { align: 'right' });
    }
  }
  return pdf;
};

/** ブラウザ用：文字を高解像度の画像にする（日本語対応） */
export const canvasTextRenderer = (monochrome: boolean) => {
  const cache = new Map<string, { dataUrl: string; aspect: number }>();
  return (text: string, color: string) => {
    const key = `${text}\u0000${color}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const px = 96;
    const font = `${px}px 'Noto Sans JP', 'Yu Gothic', 'Meiryo', sans-serif`;
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d')!;
    ctx.font = font;
    const wpx = Math.max(1, Math.ceil(ctx.measureText(text).width));
    cv.width = wpx;
    cv.height = px;
    ctx.font = font;
    const [r, g, b] = printColor(color, monochrome);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(text, 0, px);
    const res = { dataUrl: cv.toDataURL('image/png'), aspect: wpx / px };
    cache.set(key, res);
    return res;
  };
};
