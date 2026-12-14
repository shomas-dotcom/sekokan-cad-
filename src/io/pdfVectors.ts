import type { Vec2 } from '../geometry/vec';
import type { EntityDraft } from '../model/types';

/**
 * PDF の描画命令（pdf.js の operator list）から線を取り出して CAD 図形にする。
 * PDF の座標（pt、Y上向き）→ 用紙 mm（×25.4/72）→ 図面 mm（×縮尺）。
 * 用紙の左下が図面の原点になる。
 */

export const PT_TO_MM = 25.4 / 72;

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
/** PDF の行列積：点に m を適用してから n を適用 */
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const apply = (m: M, x: number, y: number): Vec2 => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

/** pdf.js の OPS 番号（必要なものだけ） */
export interface PdfOps {
  save: number; restore: number; transform: number; constructPath: number;
  stroke: number; closeStroke: number; fill: number; eoFill: number; fillStroke: number; eoFillStroke: number;
  closeFillStroke: number; closeEOFillStroke: number; endPath: number;
  paintFormXObjectBegin: number; paintFormXObjectEnd: number;
}

export interface VectorExtractOptions {
  /** 縮尺の分母（1:100 なら 100） */
  scale: number;
  /** ページ左下の PDF 座標（page.view の [0], [1]） */
  origin?: Vec2;
  /** 塗りつぶしだけの図形（文字のアウトライン等）も取り込むか */
  includeFills?: boolean;
  /** 曲線の分割数 */
  curveSegments?: number;
}

export const extractVectors = (
  fnArray: number[],
  argsArray: unknown[][],
  OPS: PdfOps,
  opts: VectorExtractOptions,
): EntityDraft[] => {
  const k = PT_TO_MM * opts.scale;
  const o = opts.origin ?? { x: 0, y: 0 };
  const segN = opts.curveSegments ?? 8;
  const toWorld = (p: Vec2): Vec2 => ({ x: Math.round((p.x - o.x) * k * 1000) / 1000, y: Math.round((p.y - o.y) * k * 1000) / 1000 });
  const stack: M[] = [];
  let ctm: M = I;
  const out: EntityDraft[] = [];
  const strokeOps = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fillOps = new Set([OPS.fill, OPS.eoFill]);

  const emit = (pts: Vec2[], closed: boolean) => {
    const w = pts.map(toWorld).filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 1e-6);
    if (w.length > 2 && closed && Math.hypot(w[0].x - w[w.length - 1].x, w[0].y - w[w.length - 1].y) < 1e-6) w.pop();
    if (w.length < 2) return;
    if (w.length === 2 && !closed) out.push({ type: 'line', p1: w[0], p2: w[1] });
    else out.push({ type: 'polyline', points: w, closed: closed && w.length > 2 });
  };

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] ?? [];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? I;
    else if (fn === OPS.transform) ctm = mul(args as unknown as M, ctm);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      const m = args[0] as M | null;
      if (m) ctm = mul(m, ctm);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? I;
    else if (fn === OPS.constructPath) {
      const paint = args[0] as number;
      const isStroke = strokeOps.has(paint);
      if (!isStroke && !(opts.includeFills && fillOps.has(paint))) continue;
      const dataWrap = args[1] as ArrayLike<number>[] | undefined;
      const data = dataWrap?.[0];
      if (!data) continue;
      let cur: Vec2[] = [];
      let last: Vec2 = { x: 0, y: 0 };
      const flush = (closed: boolean) => { if (cur.length) emit(cur, closed); cur = []; };
      for (let j = 0; j < data.length;) {
        const op = data[j++];
        if (op === 0) { // moveTo
          flush(false);
          last = { x: data[j++], y: data[j++] };
          cur.push(apply(ctm, last.x, last.y));
        } else if (op === 1) { // lineTo
          last = { x: data[j++], y: data[j++] };
          cur.push(apply(ctm, last.x, last.y));
        } else if (op === 2) { // curveTo（3次ベジエ）
          const [x1, y1, x2, y2, x3, y3] = [data[j++], data[j++], data[j++], data[j++], data[j++], data[j++]];
          const p0 = last;
          for (let t = 1; t <= segN; t++) {
            const u = t / segN;
            const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
            cur.push(apply(ctm, a * p0.x + b * x1 + c * x2 + d * x3, a * p0.y + b * y1 + c * y2 + d * y3));
          }
          last = { x: x3, y: y3 };
        } else if (op === 3) { // quadraticCurveTo
          const [x1, y1, x2, y2] = [data[j++], data[j++], data[j++], data[j++]];
          const p0 = last;
          for (let t = 1; t <= segN; t++) {
            const u = t / segN;
            cur.push(apply(ctm, (1 - u) ** 2 * p0.x + 2 * (1 - u) * u * x1 + u * u * x2, (1 - u) ** 2 * p0.y + 2 * (1 - u) * u * y1 + u * u * y2));
          }
          last = { x: x2, y: y2 };
        } else if (op === 4) { // closePath
          flush(true);
        } else break;
      }
      flush(paint === OPS.closeStroke || paint === OPS.closeFillStroke || paint === OPS.closeEOFillStroke || fillOps.has(paint));
    }
  }
  return out;
};

export interface PdfTextItem { str: string; transform: number[] }

/** pdf.js の getTextContent の結果から文字図形を作る */
export const extractTexts = (items: PdfTextItem[], opts: VectorExtractOptions): EntityDraft[] => {
  const k = PT_TO_MM * opts.scale;
  const o = opts.origin ?? { x: 0, y: 0 };
  return items
    .filter((t) => t.str && t.str.trim())
    .map((t) => {
      const [a, b, c, d, e, f] = t.transform;
      const size = Math.hypot(c, d);
      return {
        type: 'text' as const,
        position: { x: (e - o.x) * k, y: (f - o.y) * k },
        text: t.str,
        // 文字の大きさ（em）のうち、図面の「文字高」に相当する部分を約 0.8 とみなす
        height: size * k * 0.8,
        rotation: Math.atan2(b, a),
      };
    });
};
