import DxfParser from 'dxf-parser';
import type { Vec2 } from '../geometry/vec';
import { add, degToRad, distance, fromPolar } from '../geometry/vec';
import { rotatePoint } from '../geometry/transform';
import { createEmptyDocument, newId } from '../model/factory';
import type { CadDocument, Entity, EntityDraft, Layer, LineType } from '../model/types';
import { aciToHex, intToHex } from './aci';

/**
 * DXF 読込。直線・連続線（ふくらみ＝円弧部分は折れ線化）・円・円弧・文字・マルチテキスト・
 * スプライン/楕円（折れ線化）・ブロック参照（展開）・寸法（ブロックを展開）に対応。
 * 単位は $INSUNITS を見て mm に換算する。
 */

/** 文字コード判定：AutoCAD 2007 以降は UTF-8、それ以前で日本語環境（ANSI_932）は Shift_JIS */
export const decodeDxf = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 20000)));
  const ver = /\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d+)/.exec(head)?.[1] ?? '';
  const cp = /\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/.exec(head)?.[1] ?? '';
  const verNum = Number(ver.replace('AC', '')) || 0;
  if (verNum >= 1021) return new TextDecoder('utf-8').decode(bytes);
  if (/932/.test(cp)) return new TextDecoder('shift_jis').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
};

/** $INSUNITS → mm への倍率 */
export const unitFactor = (insunits: number | undefined): number => {
  switch (insunits) {
    case 1: return 25.4; // inch
    case 2: return 304.8; // feet
    case 5: return 10; // cm
    case 6: return 1000; // m
    default: return 1; // mm・単位なし
  }
};

/** MTEXT の書式コードを除去 */
export const stripMText = (s: string): string =>
  s.replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/\\~/g, ' ').replace(/%%[cC]/g, 'φ').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').trim();

type Mat = { scale: Vec2; rot: number; offset: Vec2; base: Vec2 };
const ID: Mat = { scale: { x: 1, y: 1 }, rot: 0, offset: { x: 0, y: 0 }, base: { x: 0, y: 0 } };

const LTYPE_MAP: Record<string, LineType> = { DASHED: 'dashed', HIDDEN: 'hidden', CENTER: 'center', DASHDOT: 'center', DOT: 'hidden', DIVIDE: 'center', PHANTOM: 'center' };
const mapLineType = (n?: string): LineType => {
  const u = (n ?? '').toUpperCase();
  for (const [k, v] of Object.entries(LTYPE_MAP)) if (u.includes(k)) return v;
  return 'continuous';
};

// dxf-parser の出力は型が緩いので最小限の型を定義
interface DxfEnt {
  type: string; layer?: string; vertices?: { x: number; y: number; bulge?: number }[]; shape?: boolean; closed?: boolean;
  center?: { x: number; y: number }; radius?: number; startAngle?: number; endAngle?: number;
  startPoint?: { x: number; y: number }; position?: { x: number; y: number }; textHeight?: number; height?: number; text?: string; rotation?: number;
  name?: string; xScale?: number; yScale?: number; block?: string;
  controlPoints?: { x: number; y: number }[]; fitPoints?: { x: number; y: number }[];
  majorAxisEndPoint?: { x: number; y: number }; axisRatio?: number;
  extrusionDirectionZ?: number;
  points?: { x: number; y: number }[]; color?: number;
}

/** dxf-parser はレイヤーの線種を読まないため、LAYER テーブルから直接読む */
export const parseLayerLineTypes = (text: string): Map<string, string> => {
  const lines = text.split(/\r\n|\r|\n/);
  const res = new Map<string, string>();
  let inLayer = false;
  let name: string | null = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === '0') {
      if (name !== null) name = null;
      inLayer = val === 'LAYER';
      if (val === 'ENDTAB' || val === 'ENDSEC') inLayer = false;
      continue;
    }
    if (!inLayer) continue;
    if (code === '2') name = val;
    if (code === '6' && name !== null) res.set(name, val);
  }
  return res;
};

export interface DxfImportResult {
  doc: CadDocument;
  counts: Record<string, number>;
  skipped: Record<string, number>;
}

export const importDxf = (text: string, title = 'DXF取込'): DxfImportResult => {
  const parser = new DxfParser();
  const dxf = parser.parseSync(text) as unknown as {
    header?: Record<string, unknown>;
    entities: DxfEnt[];
    blocks?: Record<string, { entities?: DxfEnt[]; position?: { x: number; y: number } }>;
    tables?: { layer?: { layers?: Record<string, { name: string; color?: number; colorIndex?: number; visible?: boolean; lineType?: string; frozen?: boolean }> } };
  };
  const f = unitFactor(dxf.header?.$INSUNITS as number | undefined);
  const doc = createEmptyDocument(title);
  const layers: Layer[] = [];
  const layerIdByName = new Map<string, string>();
  const ensureLayer = (name: string, color = '#ffffff', lt: LineType = 'continuous', visible = true): string => {
    const key = name || '0';
    let id = layerIdByName.get(key);
    if (!id) {
      id = key === '0' ? 'layer_0' : newId('layer');
      layers.push({ id, name: key, color, lineType: lt, lineWeight: 0.25, visible });
      layerIdByName.set(key, id);
    }
    return id;
  };
  const layerLt = parseLayerLineTypes(text);
  for (const l of Object.values(dxf.tables?.layer?.layers ?? {})) {
    l.lineType = l.lineType ?? layerLt.get(l.name);
    const color = l.colorIndex !== undefined ? aciToHex(l.colorIndex) : l.color !== undefined ? intToHex(l.color) : '#ffffff';
    ensureLayer(l.name, color === '#000000' ? '#ffffff' : color, mapLineType(l.lineType), l.visible !== false && !l.frozen);
  }
  ensureLayer('0');

  const entities: Entity[] = [];
  const counts: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  const T = (m: Mat, p: { x: number; y: number }): Vec2 => {
    const local = { x: (p.x - m.base.x) * m.scale.x * f, y: (p.y - m.base.y) * m.scale.y * f };
    return add(rotatePoint(local, { x: 0, y: 0 }, m.rot), m.offset);
  };
  const uniform = (m: Mat) => Math.abs(Math.abs(m.scale.x) - Math.abs(m.scale.y)) < 1e-9;
  const mirrored = (m: Mat) => m.scale.x * m.scale.y < 0;

  const bulgePoints = (a: Vec2, b: Vec2, bulge: number): Vec2[] => {
    // ふくらみ（円弧）を折れ線化
    const theta = 4 * Math.atan(bulge);
    const chord = distance(a, b);
    if (chord < 1e-12) return [];
    const r = chord / (2 * Math.sin(theta / 2));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const h = r * Math.cos(theta / 2);
    const dir = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
    const c = { x: mid.x - dir.y * h, y: mid.y + dir.x * h };
    const sa = Math.atan2(a.y - c.y, a.x - c.x);
    const n = Math.max(4, Math.ceil(Math.abs(theta) / (Math.PI / 36)));
    const res: Vec2[] = [];
    for (let i = 1; i < n; i++) res.push(add(c, fromPolar(Math.abs(r), sa + (theta * i) / n)));
    return res;
  };

  const push = (e: EntityDraft, layer: string) => {
    entities.push({ ...e, id: newId(), layerId: ensureLayer(layer) } as Entity);
    counts[e.type] = (counts[e.type] ?? 0) + 1;
  };

  const walk = (ents: DxfEnt[], m: Mat, depth: number, parentLayer?: string) => {
    for (const e of ents) {
      const layer = !e.layer || (e.layer === '0' && parentLayer) ? (parentLayer ?? '0') : e.layer;
      const flipZ = (e.extrusionDirectionZ ?? 1) < 0;
      switch (e.type) {
        case 'LINE':
          if (e.vertices && e.vertices.length >= 2) push({ type: 'line', p1: T(m, e.vertices[0]), p2: T(m, e.vertices[1]) }, layer);
          break;
        case 'LWPOLYLINE':
        case 'POLYLINE': {
          const vs = e.vertices ?? [];
          if (vs.length < 2) break;
          const closed = !!(e.shape || e.closed);
          const raw: Vec2[] = [];
          for (let i = 0; i < vs.length; i++) {
            const a = { x: vs[i].x, y: vs[i].y };
            raw.push(a);
            const nb = vs[(i + 1) % vs.length];
            if (vs[i].bulge && (i + 1 < vs.length || closed)) raw.push(...bulgePoints(a, { x: nb.x, y: nb.y }, vs[i].bulge!));
          }
          push({ type: 'polyline', points: raw.map((p) => T(m, p)), closed, shape: 'polyline' }, layer);
          break;
        }
        case 'CIRCLE':
          if (e.center && e.radius !== undefined) {
            if (uniform(m)) push({ type: 'circle', center: T(m, e.center), radius: e.radius * Math.abs(m.scale.x) * f }, layer);
            else push({ type: 'polyline', points: Array.from({ length: 72 }, (_, i) => T(m, add(e.center!, fromPolar(e.radius!, (i * Math.PI) / 36)))), closed: true }, layer);
          }
          break;
        case 'ARC':
          if (e.center && e.radius !== undefined && e.startAngle !== undefined && e.endAngle !== undefined) {
            let s = e.startAngle;
            let en = e.endAngle;
            let center = e.center;
            // 押し出し方向が -Z の円弧は X 反転
            if (flipZ) { center = { x: -center.x, y: center.y }; [s, en] = [Math.PI - en, Math.PI - s]; }
            if (mirrored(m)) [s, en] = [Math.PI - en, Math.PI - s];
            push({ type: 'arc', center: T(m, center), radius: e.radius * Math.abs(m.scale.x) * f, startAngle: s + m.rot, endAngle: en + m.rot }, layer);
          }
          break;
        case 'TEXT':
        case 'MTEXT': {
          const p = e.startPoint ?? e.position;
          const h = e.textHeight ?? e.height;
          const str = e.type === 'MTEXT' ? stripMText(e.text ?? '') : (e.text ?? '').replace(/%%[cC]/g, 'φ').replace(/%%[dD]/g, '°');
          if (p && h && str) push({ type: 'text', position: T(m, p), text: str, height: h * Math.abs(m.scale.y) * f, rotation: degToRad(e.rotation ?? 0) + m.rot }, layer);
          break;
        }
        case 'SPLINE': {
          const pts = (e.fitPoints && e.fitPoints.length > 1 ? e.fitPoints : e.controlPoints) ?? [];
          if (pts.length > 1) push({ type: 'polyline', points: pts.map((p) => T(m, p)), closed: false }, layer);
          break;
        }
        case 'ELLIPSE':
          if (e.center && e.majorAxisEndPoint && e.axisRatio) {
            const a = Math.hypot(e.majorAxisEndPoint.x, e.majorAxisEndPoint.y);
            const rot = Math.atan2(e.majorAxisEndPoint.y, e.majorAxisEndPoint.x);
            const s = e.startAngle ?? 0;
            let en = e.endAngle ?? Math.PI * 2;
            if (en <= s) en += Math.PI * 2;
            const n = 72;
            const pts = Array.from({ length: n + 1 }, (_, i) => {
              const t = s + ((en - s) * i) / n;
              const lp = { x: a * Math.cos(t), y: a * e.axisRatio! * Math.sin(t) };
              return T(m, add(e.center!, rotatePoint(lp, { x: 0, y: 0 }, rot)));
            });
            const full = Math.abs(en - s - Math.PI * 2) < 1e-6;
            push({ type: 'polyline', points: full ? pts.slice(0, -1) : pts, closed: full }, layer);
          }
          break;
        case 'SOLID': {
          // 塗りつぶし（点1→点2→点4→点3 の四角形、三角形は点3=点4）→ 塗りつぶしハッチング
          const q = e.points ?? [];
          if (q.length >= 3) {
            const ring = [q[0], q[1], q[3] ?? q[2], q[2]].map((p) => T(m, p))
              .filter((p, i, arr) => i === 0 || distance(p, arr[i - 1]) > 1e-9);
            if (ring.length > 2 && distance(ring[0], ring[ring.length - 1]) < 1e-9) ring.pop();
            if (ring.length >= 3) {
              push({ type: 'hatch', boundary: { kind: 'polygon', points: ring }, pattern: 'solid', spacing: 2, angle: 0, ...(e.color !== undefined ? { color: intToHex(e.color) } : {}) }, layer);
              break;
            }
          }
          skipped[e.type] = (skipped[e.type] ?? 0) + 1;
          break;
        }
        case 'INSERT':
        case 'DIMENSION': {
          const bname = e.type === 'INSERT' ? e.name : e.block;
          const blk = bname ? dxf.blocks?.[bname] : undefined;
          if (!blk?.entities || depth > 8) { skipped[e.type] = (skipped[e.type] ?? 0) + 1; break; }
          if (e.type === 'DIMENSION') { walk(blk.entities, m, depth + 1, layer); break; }
          const pos = e.position ?? { x: 0, y: 0 };
          const inner: Mat = {
            scale: { x: (e.xScale ?? 1), y: (e.yScale ?? 1) },
            rot: degToRad(e.rotation ?? 0),
            offset: { x: 0, y: 0 },
            base: blk.position ?? { x: 0, y: 0 },
          };
          // 合成：親(m) ∘ 子(inner)。子の座標系の点を親の座標系に置き、親の変換を掛ける
          const compose: Mat = {
            scale: { x: inner.scale.x * m.scale.x, y: inner.scale.y * m.scale.y },
            rot: inner.rot + m.rot,
            offset: T(m, pos),
            base: inner.base,
          };
          walk(blk.entities, compose, depth + 1, layer);
          break;
        }
        default:
          skipped[e.type] = (skipped[e.type] ?? 0) + 1;
      }
    }
  };
  walk(dxf.entities ?? [], ID, 0);
  doc.layers = layers;
  doc.currentLayerId = layers[0].id;
  doc.entities = entities;
  return { doc, counts, skipped };
};
