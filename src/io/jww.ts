import type { Vec2 } from '../geometry/vec';
import { add, ccwSweep, degToRad, distance, fromPolar, normalizeAngle, radToDeg } from '../geometry/vec';
import { rotatePoint } from '../geometry/transform';

const rotate = (p: Vec2, a: number): Vec2 => rotatePoint(p, { x: 0, y: 0 }, a);
import { createEmptyDocument, newId } from '../model/factory';
import type { CadDocument, Entity, EntityDraft, Layer, LineType } from '../model/types';
import { entityToPlotItems } from './plot';

/**
 * Jw_cad（JWW）と SEKONO CAD の図面データの相互変換。
 * バイナリの読み書きそのものは同梱の ezjww（MIT、WebAssembly）が行い、
 * このファイルは「ezjww の文書オブジェクト ⇔ CadDocument」の対応だけを受け持つ（WASM 非依存でテスト可能）。
 *
 * 座標：JWW は「用紙上の mm」で、レイヤグループごとの縮尺を掛けると実寸 mm になる。
 */

// ---- ezjww の文書の形（必要な部分だけ） ----
export interface JwwBase { group: number; pen_style: number; pen_color: number; pen_width: number; layer: number; layer_group: number; flag: number }
interface JwwLinePayload { start_x: number; start_y: number; end_x: number; end_y: number; base?: JwwBase }
interface JwwTextPayload extends JwwLinePayload { text_type: number; size_x: number; size_y: number; spacing: number; angle: number; font_name: string; content: string }
interface JwwArcGeom { center_x: number; center_y: number; radius: number; start_angle: number; arc_angle: number; tilt_angle: number; flatness: number }
export type JwwEntity =
  | ({ type: 'LINE'; base: JwwBase } & JwwLinePayload)
  | ({ type: 'CIRCLE' | 'ARC'; base: JwwBase; is_full_circle: boolean } & JwwArcGeom)
  | ({ type: 'TEXT'; base: JwwBase } & JwwTextPayload)
  | { type: 'POINT'; base: JwwBase; x: number; y: number; is_temporary: boolean }
  | { type: 'SOLID'; base: JwwBase; point1_x: number; point1_y: number; point2_x: number; point2_y: number; point3_x: number; point3_y: number; point4_x: number; point4_y: number; color?: number | null }
  | ({ type: 'CIRCLE_SOLID'; base: JwwBase; color?: number | null; solid_mode: number } & JwwArcGeom)
  | { type: 'DIMENSION'; base: JwwBase; line: JwwLinePayload; text: JwwTextPayload; aux_lines?: JwwLinePayload[] }
  | { type: 'BLOCK'; base: JwwBase; ref_x: number; ref_y: number; scale_x: number; scale_y: number; rotation: number; def_number: number }
  | { type: string; base: JwwBase };
export interface JwwLayerHeader { state: number; protect: number; name: string }
export interface JwwLayerGroup { state: number; write_layer: number; scale: number; protect: number; name: string; layers: JwwLayerHeader[] }
export interface JwwReadDocument {
  header: { layer_groups: JwwLayerGroup[]; write_layer_group: number; palette?: { pen_colors: number[] } | null; memo?: string };
  entities: JwwEntity[];
  block_defs?: { number: number; entities: JwwEntity[] }[];
}
export interface JwwWriteDocument {
  options: { version: number; memo: string; paper_size: number; write_layer_group: number; layer_groups: JwwLayerGroup[]; [k: string]: unknown };
  entities: Record<string, unknown>[];
  block_defs?: unknown[];
  images?: unknown[];
}

// ---- 色・線種 ----
/** Jw_cad 標準の線色1〜9（COLORREF = 0x00BBGGRR、既定パレット） */
export const JW_DEFAULT_PEN_COLORS = [16777215, 12632064, 0, 49152, 49344, 12583104, 16711680, 8421376, 8388863, 12632256];

export const colorRefToHex = (c: number): string => {
  const r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
export const hexToColorRef = (hex: string): number => {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return r | (g << 8) | (b << 16);
};
const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 画面（暗い背景）用の色。Jw の線色2（黒＝白背景用）は白にする */
const screenColor = (penColor: number, palette: number[]): string => {
  const hex = colorRefToHex(palette[penColor] ?? JW_DEFAULT_PEN_COLORS[penColor] ?? 16777215);
  const [r, g, b] = rgb(hex);
  return r + g + b < 120 ? '#ffffff' : hex;
};

/** レイヤー色 → Jw の線色1〜9 のうち最も近いもの（白は線色2＝黒/白） */
export const nearestPenColor = (hex: string): number => {
  const [r, g, b] = rgb(hex);
  if (r > 200 && g > 200 && b > 200) return 2;
  let best = 2, bestD = Infinity;
  for (let i = 1; i <= 9; i++) {
    if (i === 2 || i === 9) continue;
    const [r2, g2, b2] = rgb(colorRefToHex(JW_DEFAULT_PEN_COLORS[i]));
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
};

/** Jw 線種番号（1実線 2〜4点線 5〜6一点鎖 7〜8二点鎖） */
export const penStyleToLineType = (s: number): LineType => (s === 3 || s === 4 ? 'hidden' : s === 2 || (s >= 16 && s <= 19) ? 'dashed' : s >= 5 && s <= 8 ? 'center' : 'continuous');
const LINE_TYPE_PEN: Record<LineType, number> = { continuous: 1, dashed: 2, hidden: 3, center: 5 };

const hex2 = (n: number) => n.toString(16).toUpperCase();
/** Jw_cad の表示と同じ「グループ-レイヤ」番号（16進） */
export const jwLayerLabel = (g: number, l: number, name: string): string => {
  const n = name.trim();
  return n ? `${hex2(g)}-${hex2(l)} ${n}` : `${hex2(g)}-${hex2(l)}`;
};

// ---- 読込 ----
export interface JwwImportResult {
  doc: CadDocument;
  counts: Record<string, number>;
  skipped: Record<string, number>;
}

type Xf = (p: Vec2) => Vec2;

export const jwwToDocument = (src: JwwReadDocument, title = 'JWW取込'): JwwImportResult => {
  const groups = src.header.layer_groups;
  const palette = src.header.palette?.pen_colors ?? JW_DEFAULT_PEN_COLORS;
  const counts: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  const drafts: { e: EntityDraft; key: string; pen: number }[] = [];
  const stats = new Map<string, { colors: Map<number, number>; styles: Map<number, number> }>();
  const bump = (m: Map<number, number>, k: number) => m.set(k, (m.get(k) ?? 0) + 1);

  const blockDefs = new Map((src.block_defs ?? []).map((b) => [b.number, b.entities]));

  const emit = (e: EntityDraft, base: JwwBase) => {
    const key = `${base.layer_group}:${base.layer}`;
    drafts.push({ e, key, pen: base.pen_color });
    counts[e.type] = (counts[e.type] ?? 0) + 1;
    let s = stats.get(key);
    if (!s) stats.set(key, (s = { colors: new Map(), styles: new Map() }));
    if (base.pen_color >= 1 && base.pen_color <= 9) bump(s.colors, base.pen_color);
    if (e.type !== 'text' && e.type !== 'hatch') bump(s.styles, base.pen_style);
  };

  const conv = (ents: JwwEntity[], xf: Xf, k: number, rot: number, depth: number, inherit?: JwwBase) => {
    for (const raw of ents) {
      // ブロック内の図形は、ブロック参照の属性（レイヤ）と座標変換を使う
      const base = inherit ? { ...raw.base, layer: inherit.layer, layer_group: inherit.layer_group } : raw.base;
      const gs = groups[base.layer_group]?.scale || 1;
      const toReal: Xf = inherit ? xf : (p) => ({ x: p.x * gs, y: p.y * gs });
      const s = inherit ? k : gs;
      const P = (x: number, y: number) => toReal({ x, y });
      const line = (l: JwwLinePayload, b: JwwBase = base) => emit({ type: 'line', p1: P(l.start_x, l.start_y), p2: P(l.end_x, l.end_y) }, b);
      const text = (t: JwwTextPayload, b: JwwBase = base) => {
        if (!t.content || t.content.startsWith('^@')) { skipped['文字(特殊)'] = (skipped['文字(特殊)'] ?? 0) + 1; return; }
        emit({ type: 'text', position: P(t.start_x, t.start_y), text: t.content, height: t.size_y * s, rotation: normalizeAngle(degToRad(t.angle) + rot) }, b);
      };
      switch (raw.type) {
        case 'LINE': line(raw as JwwLinePayload); break;
        case 'CIRCLE':
        case 'ARC': {
          const a = raw as JwwArcGeom & { is_full_circle: boolean };
          const c = P(a.center_x, a.center_y);
          if (Math.abs(a.flatness - 1) < 1e-9) {
            if (a.is_full_circle || a.arc_angle >= Math.PI * 2 - 1e-9) emit({ type: 'circle', center: c, radius: a.radius * s }, base);
            else {
              const st = a.start_angle + a.tilt_angle + rot;
              emit({ type: 'arc', center: c, radius: a.radius * s, startAngle: normalizeAngle(st), endAngle: normalizeAngle(st + a.arc_angle) }, base);
            }
          } else {
            // 楕円・楕円弧は折れ線にする
            const full = a.is_full_circle || a.arc_angle >= Math.PI * 2 - 1e-9;
            const n = Math.max(12, Math.ceil((a.arc_angle / (Math.PI * 2)) * 96));
            const pts = Array.from({ length: full ? n : n + 1 }, (_, i) => {
              const t = a.start_angle + (a.arc_angle * i) / n;
              const local = rotate({ x: a.radius * Math.cos(t), y: a.radius * a.flatness * Math.sin(t) }, a.tilt_angle);
              return P(a.center_x + local.x, a.center_y + local.y);
            });
            emit({ type: 'polyline', points: pts, closed: full, shape: 'polyline' }, base);
          }
          break;
        }
        case 'TEXT': text(raw as JwwTextPayload); break;
        case 'SOLID': {
          const q = raw as Extract<JwwEntity, { type: 'SOLID' }>;
          const pts = [P(q.point1_x, q.point1_y), P(q.point2_x, q.point2_y), P(q.point3_x, q.point3_y), P(q.point4_x, q.point4_y)];
          // Jw の SOLID は 点1→点4→点2→点3 の順に結んだ四角形（三角形は点が重なる）
          const poly = [pts[0], pts[3], pts[1], pts[2]].filter((p, i, arr) => i === 0 || distance(p, arr[i - 1]) > 1e-9);
          const color = q.base.pen_color === 10 && q.color != null ? colorRefToHex(q.color) : screenColor(q.base.pen_color, palette);
          emit({ type: 'hatch', boundary: { kind: 'polygon', points: poly }, pattern: 'solid', spacing: 2, angle: 0, color }, base);
          break;
        }
        case 'CIRCLE_SOLID': {
          const a = raw as Extract<JwwEntity, { type: 'CIRCLE_SOLID' }>;
          if (Math.abs(a.flatness - 1) < 1e-9 && a.arc_angle >= Math.PI * 2 - 1e-9) {
            const color = a.base.pen_color === 10 && a.color != null ? colorRefToHex(a.color) : screenColor(a.base.pen_color, palette);
            emit({ type: 'hatch', boundary: { kind: 'circle', center: P(a.center_x, a.center_y), radius: a.radius * s }, pattern: 'solid', spacing: 2, angle: 0, color }, base);
          } else skipped['円ソリッド(部分)'] = (skipped['円ソリッド(部分)'] ?? 0) + 1;
          break;
        }
        case 'DIMENSION': {
          // 寸法は線と文字に分解して取り込む（寸法値は Jw の表示どおり）
          const d = raw as Extract<JwwEntity, { type: 'DIMENSION' }>;
          line(d.line, d.line.base ? { ...d.line.base, layer: base.layer, layer_group: base.layer_group } : base);
          for (const l of d.aux_lines ?? []) line(l);
          text(d.text);
          break;
        }
        case 'BLOCK': {
          const b = raw as Extract<JwwEntity, { type: 'BLOCK' }>;
          const def = blockDefs.get(b.def_number);
          if (!def || depth > 16) { skipped['ブロック'] = (skipped['ブロック'] ?? 0) + 1; break; }
          const inner: Xf = (p) => toReal(add({ x: b.ref_x, y: b.ref_y }, rotate({ x: p.x * b.scale_x, y: p.y * b.scale_y }, b.rotation)));
          conv(def, inner, s * Math.abs(b.scale_y), rot + b.rotation, depth + 1, base);
          break;
        }
        case 'POINT':
          skipped['点'] = (skipped['点'] ?? 0) + 1;
          break;
        default:
          skipped[raw.type] = (skipped[raw.type] ?? 0) + 1;
      }
    }
  };
  conv(src.entities, (p) => p, 1, 0, 0);

  // 使われたレイヤーだけを作る（グループ・レイヤ番号の順）
  const doc = createEmptyDocument(title);
  const layers: Layer[] = [];
  const idByKey = new Map<string, string>();
  const keys = [...new Set(drafts.map((d) => d.key))].sort((a, b) => {
    const [ga, la] = a.split(':').map(Number);
    const [gb, lb] = b.split(':').map(Number);
    return ga - gb || la - lb;
  });
  const top = (m: Map<number, number> | undefined, def: number) => [...(m ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? def;
  for (const key of keys) {
    const [g, l] = key.split(':').map(Number);
    const grp = groups[g];
    const lh = grp?.layers[l];
    const st = stats.get(key);
    const id = newId('layer');
    idByKey.set(key, id);
    layers.push({
      id,
      name: jwLayerLabel(g, l, lh?.name ?? ''),
      color: screenColor(top(st?.colors, 2), palette),
      lineType: penStyleToLineType(top(st?.styles, 1)),
      lineWeight: 0.25,
      visible: (grp?.state ?? 2) !== 0 && (lh?.state ?? 2) !== 0,
    });
  }
  if (layers.length === 0) layers.push(...doc.layers);
  const colorByKey = new Map(layers.map((l, i) => [keys[i], l.color]));
  const entities: Entity[] = drafts.map(({ e, key, pen }) => {
    // レイヤーの代表色と違う線色の図形は、図形ごとの色を持たせる（ソリッドは自分の色を持つ）
    const own = e.color ?? (pen >= 1 && pen <= 9 ? screenColor(pen, palette) : undefined);
    const color = own && own !== colorByKey.get(key) ? own : undefined;
    const { color: _c, ...rest } = e;
    void _c;
    return { ...rest, ...(color ? { color } : {}), id: newId(), layerId: idByKey.get(key)! } as Entity;
  });
  const wg = groups[src.header.write_layer_group] ?? groups[0];
  const current = idByKey.get(`${src.header.write_layer_group}:${wg?.write_layer ?? 0}`) ?? layers[0].id;
  const scale = wg?.scale && wg.scale >= 1 ? Math.round(wg.scale) : doc.settings.scale;
  return { doc: { ...doc, settings: { ...doc.settings, scale }, layers, currentLayerId: current, entities }, counts, skipped };
};

// ---- 書出し ----
/** 用紙サイズ番号（0=A0 … 4=A4）と寸法(mm, 横置き) */
const PAPERS: [number, number, number][] = [[4, 297, 210], [3, 420, 297], [2, 594, 420], [1, 841, 594], [0, 1189, 841], [8, 1682, 1189], [9, 2378, 1682], [10, 3364, 2378], [11, 4756, 3364]];

/** 文字列の幅（用紙mm）の概算：全角 = 文字幅、半角 = 半分 */
export const estimateTextWidth = (s: string, size: number, spacing: number): number => {
  let w = 0;
  for (const ch of s) w += /[\u0000-ÿ｡-ﾟ]/.test(ch) ? size / 2 : size;
  return w + Math.max(0, [...s].length - 1) * spacing;
};

/** 凹多角形にも対応した三角形分割（耳刈り）。Jw の SOLID（四角形/三角形）に分けるため */
export const triangulate = (pts: Vec2[]): [Vec2, Vec2, Vec2][] => {
  const p = pts.filter((q, i) => i === 0 || distance(q, pts[i - 1]) > 1e-9);
  if (p.length > 2 && distance(p[0], p[p.length - 1]) < 1e-9) p.pop();
  if (p.length < 3) return [];
  let area = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; area += a.x * b.y - b.x * a.y; }
  const idx = p.map((_, i) => i);
  if (area < 0) idx.reverse();
  const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const inTri = (q: Vec2, a: Vec2, b: Vec2, c: Vec2) => cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0;
  const out: [Vec2, Vec2, Vec2][] = [];
  let guard = idx.length * idx.length;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = p[idx[(i + idx.length - 1) % idx.length]], b = p[idx[i]], c = p[idx[(i + 1) % idx.length]];
      if (cross(a, b, c) <= 1e-12) continue;
      if (idx.some((j) => p[j] !== a && p[j] !== b && p[j] !== c && inTri(p[j], a, b, c))) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push([p[idx[0]], p[idx[1]], p[idx[2]]]);
  return out;
};

export interface JwwExportReport {
  /** 書き出した Jw の図形数（種類別） */
  counts: Record<string, number>;
  /** 256 を超えたため最後のレイヤーにまとめたレイヤー数 */
  mergedLayers: number;
  paperSize: number;
}

/**
 * CadDocument → ezjww の新規文書（template は ezjww の newJwwDocument() の戻り値）。
 * 座標は変えずに（原点そのまま）縮尺で割って用紙mmにする。レイヤーは 16 グループ × 16 レイヤに順に割り当てる。
 */
export const documentToJww = (doc: CadDocument, template: JwwWriteDocument): { jww: JwwWriteDocument; report: JwwExportReport } => {
  const k = doc.settings.scale > 0 ? doc.settings.scale : 1;
  const jww: JwwWriteDocument = JSON.parse(JSON.stringify(template));
  const o = jww.options;
  o.memo = doc.meta.title.replace(/[\u0000-\u001f]/g, ' ');
  const slot = new Map<string, { g: number; l: number }>();
  doc.layers.forEach((layer, i) => slot.set(layer.id, i < 256 ? { g: Math.floor(i / 16), l: i % 16 } : { g: 15, l: 15 }));
  const mergedLayers = Math.max(0, doc.layers.length - 256);
  const cur = slot.get(doc.currentLayerId) ?? { g: 0, l: 0 };
  o.write_layer_group = cur.g;
  o.layer_groups.forEach((grp, g) => {
    grp.scale = k;
    grp.name = g === 0 ? '図面' : '';
    grp.state = g === cur.g ? 3 : 2;
    grp.protect = 0;
    grp.write_layer = g === cur.g ? cur.l : 0;
    grp.layers.forEach((lh, l) => {
      lh.name = '';
      lh.protect = 0;
      lh.state = l === grp.write_layer ? 3 : 2;
    });
  });
  doc.layers.forEach((layer, i) => {
    if (i >= 256) return;
    const { g, l } = slot.get(layer.id)!;
    const lh = o.layer_groups[g].layers[l];
    lh.name = layer.name.replace(/[\u0000-\u001f]/g, ' ');
    if (!layer.visible && lh.state !== 3) lh.state = 0;
  });

  const layerById = new Map(doc.layers.map((l) => [l.id, l]));
  const counts: Record<string, number> = {};
  const out = jww.entities;
  const push = (e: Record<string, unknown>) => { out.push(e); counts[e.type as string] = (counts[e.type as string] ?? 0) + 1; };
  const P = (p: Vec2) => ({ x: p.x / k, y: p.y / k });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const track = (p: { x: number; y: number }) => { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); };

  for (const e of doc.entities) {
    const layer = layerById.get(e.layerId);
    if (!layer) continue;
    const { g, l } = slot.get(layer.id)!;
    const baseFor = (lt: LineType, color: string, style = true) => ({
      group: 0, pen_style: style ? LINE_TYPE_PEN[lt] : 1, pen_color: nearestPenColor(color), pen_width: 0, layer: l, layer_group: g, flag: 0,
    });
    const lineBase = baseFor(layer.lineType, e.color ?? layer.color);
    const seg = (a: Vec2, b: Vec2, base = lineBase) => {
      const p = P(a), q = P(b);
      if (distance(p, q) < 1e-9) return;
      track(p); track(q);
      push({ type: 'LINE', base, start_x: p.x, start_y: p.y, end_x: q.x, end_y: q.y });
    };
    const text = (pos: Vec2, str: string, height: number, rotation: number, color: string, align: 'left' | 'center' = 'left', valign: 'bottom' | 'middle' = 'bottom') => {
      const size = Math.max(0.1, height / k);
      const lines = str.split(/\r?\n/).map((s) => s.replace(/[\u0000-\u001f]/g, ' ')).filter((s) => s.trim() !== '');
      lines.forEach((s, i) => {
        const w = estimateTextWidth(s, size, 0);
        let start = add(P(pos), rotate({ x: 0, y: -i * size * 1.5 }, rotation));
        if (align === 'center') start = add(start, rotate({ x: -w / 2, y: 0 }, rotation));
        if (valign === 'middle') start = add(start, rotate({ x: 0, y: -size / 2 }, rotation));
        const end = add(start, fromPolar(w, rotation));
        track(start); track(end);
        let deg = radToDeg(normalizeAngle(rotation));
        if (deg >= 360 - 1e-9) deg = 0;
        push({
          type: 'TEXT', base: { ...baseFor('continuous', color, false) },
          start_x: start.x, start_y: start.y, end_x: end.x, end_y: end.y,
          text_type: 0, size_x: size, size_y: size, spacing: 0, angle: deg, font_name: 'ＭＳ ゴシック', content: s,
        });
      });
    };
    const arcBase = { center_x: 0, center_y: 0, radius: 0, start_angle: 0, arc_angle: Math.PI * 2, tilt_angle: 0, flatness: 1 };
    switch (e.type) {
      case 'line': seg(e.p1, e.p2); break;
      case 'polyline':
        e.points.forEach((p, i) => { if (i > 0) seg(e.points[i - 1], p); });
        if (e.closed && e.points.length > 2) seg(e.points[e.points.length - 1], e.points[0]);
        break;
      case 'circle': {
        const c = P(e.center), r = e.radius / k;
        track({ x: c.x - r, y: c.y - r }); track({ x: c.x + r, y: c.y + r });
        push({ type: 'CIRCLE', base: lineBase, ...arcBase, center_x: c.x, center_y: c.y, radius: r, is_full_circle: true });
        break;
      }
      case 'arc': {
        const c = P(e.center), r = e.radius / k;
        const sweep = ccwSweep(e.startAngle, e.endAngle);
        track({ x: c.x - r, y: c.y - r }); track({ x: c.x + r, y: c.y + r });
        if (sweep >= Math.PI * 2 - 1e-9 || sweep <= 1e-9) {
          push({ type: 'CIRCLE', base: lineBase, ...arcBase, center_x: c.x, center_y: c.y, radius: r, is_full_circle: true });
        } else {
          push({ type: 'ARC', base: lineBase, ...arcBase, center_x: c.x, center_y: c.y, radius: r, start_angle: normalizeAngle(e.startAngle), arc_angle: sweep, is_full_circle: false });
        }
        break;
      }
      case 'text': text(e.position, e.text, e.height, e.rotation, e.color ?? layer.color); break;
      default:
        // 寸法・ハッチングは線・文字・塗り（SOLID）に分解して書き出す
        for (const it of entityToPlotItems(e, layer, doc.settings)) {
          if (it.kind === 'text') text(it.pos, it.text, it.height, it.rotation, it.color, it.align, it.valign);
          else if (it.kind === 'path') {
            const b = baseFor(it.lineType, it.color);
            it.pts.forEach((p, i) => { if (i > 0) seg(it.pts[i - 1], p, b); });
            if (it.closed && it.pts.length > 2) seg(it.pts[it.pts.length - 1], it.pts[0], b);
          } else {
            const colorRef = hexToColorRef(it.color);
            for (const [a, b, c] of triangulate(it.pts.map(P))) {
              track(a); track(b); track(c);
              push({
                type: 'SOLID', base: { group: 0, pen_style: 1, pen_color: 10, pen_width: 0, layer: l, layer_group: g, flag: 0 },
                // 外周の順は 点1→点4→点2→点3。三角形は点2と点3を重ねる
                point1_x: a.x, point1_y: a.y, point4_x: b.x, point4_y: b.y, point2_x: c.x, point2_y: c.y, point3_x: c.x, point3_y: c.y, color: colorRef,
              });
            }
          }
        }
    }
  }
  // 図形が収まる最小の用紙（Jw の用紙は中心が原点）
  const need = Number.isFinite(minX) ? { w: 2 * Math.max(Math.abs(minX), Math.abs(maxX)), h: 2 * Math.max(Math.abs(minY), Math.abs(maxY)) } : { w: 0, h: 0 };
  o.paper_size = (PAPERS.find(([, w, h]) => need.w <= w && need.h <= h) ?? PAPERS[PAPERS.length - 1])[0];
  return { jww, report: { counts, mergedLayers, paperSize: o.paper_size } };
};

export const PAPER_LABEL: Record<number, string> = { 0: 'A0', 1: 'A1', 2: 'A2', 3: 'A3', 4: 'A4', 8: '2A', 9: '3A', 10: '4A', 11: '5A' };
