import type { Vec2 } from '../geometry/vec';
import type { CadDocument, Entity, EntityDraft, HatchPattern, Layer, LineType } from '../model/types';
import type { CadOperation } from '../model/operations';
import { newId } from '../model/factory';

/**
 * AI作図の中間表現（AiAction）。
 * ルール解析・Claude のどちらも「この形」だけを出力し、ここで検証してから CadOperation に変換する。
 * 座標・長さはすべて mm（Y軸上向き）。画像は一切扱わない。
 */
export type AiAction =
  | { kind: 'line'; layer: string; from: Vec2; to: Vec2 }
  | { kind: 'polyline'; layer: string; points: Vec2[]; closed: boolean }
  | { kind: 'rect'; layer: string; origin: Vec2; width: number; height: number }
  | { kind: 'circle'; layer: string; center: Vec2; radius: number }
  | { kind: 'arc'; layer: string; center: Vec2; radius: number; startDeg: number; endDeg: number }
  | { kind: 'text'; layer: string; position: Vec2; text: string; height: number }
  | { kind: 'dimension'; layer: string; from: Vec2; to: Vec2; offset: number; orientation: 'aligned' | 'horizontal' | 'vertical' }
  | { kind: 'hatch'; layer: string; points: Vec2[]; pattern: HatchPattern };

export interface LayerStyle { color: string; lineType: LineType; lineWeight: number }

/** 工種名からレイヤーの既定スタイル（新規レイヤー作成時に使用） */
export const LAYER_PRESETS: Record<string, LayerStyle> = {
  駐車場: { color: '#ffffff', lineType: 'continuous', lineWeight: 0.25 },
  区画線: { color: '#ffffff', lineType: 'continuous', lineWeight: 0.18 },
  土間コンクリート: { color: '#b0bec5', lineType: 'continuous', lineWeight: 0.25 },
  アスファルト舗装: { color: '#9e9e9e', lineType: 'continuous', lineWeight: 0.25 },
  砕石: { color: '#bcaaa4', lineType: 'continuous', lineWeight: 0.18 },
  ブロック塀: { color: '#ff8a65', lineType: 'continuous', lineWeight: 0.5 },
  フェンス: { color: '#ce93d8', lineType: 'dashed', lineWeight: 0.25 },
  側溝: { color: '#4dd0e1', lineType: 'continuous', lineWeight: 0.35 },
  縁石: { color: '#a1887f', lineType: 'continuous', lineWeight: 0.35 },
  排水管: { color: '#29b6f6', lineType: 'dashed', lineWeight: 0.35 },
  植栽: { color: '#66bb6a', lineType: 'continuous', lineWeight: 0.18 },
  建物: { color: '#ffd54f', lineType: 'continuous', lineWeight: 0.5 },
};
const DEFAULT_STYLE: LayerStyle = { color: '#4fc3f7', lineType: 'continuous', lineWeight: 0.25 };

const MAX_COORD = 1e8; // 100km
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD;
const isVec = (v: unknown): v is Vec2 => !!v && typeof v === 'object' && isNum((v as Vec2).x) && isNum((v as Vec2).y);
const isStr = (v: unknown): v is string => typeof v === 'string';
const PATTERNS: HatchPattern[] = ['solid', 'lines', 'cross', 'dots'];

/** 外部（Claude の JSON 等）から来た値を AiAction として検証する。不正なものは理由付きで除外 */
export const validateActions = (raw: unknown): { actions: AiAction[]; errors: string[] } => {
  const actions: AiAction[] = [];
  const errors: string[] = [];
  if (!Array.isArray(raw)) return { actions, errors: ['actions が配列ではありません'] };
  raw.forEach((a, i) => {
    const bad = (why: string) => errors.push(`${i + 1}番目（${(a as { kind?: string })?.kind ?? '?'}）: ${why}`);
    if (!a || typeof a !== 'object') return bad('形式が不正');
    const o = a as Record<string, unknown>;
    const layer = isStr(o.layer) && o.layer.trim() ? o.layer.trim().slice(0, 40) : '0';
    switch (o.kind) {
      case 'line':
        if (!isVec(o.from) || !isVec(o.to)) return bad('座標が不正');
        return void actions.push({ kind: 'line', layer, from: o.from, to: o.to });
      case 'polyline': {
        const pts = Array.isArray(o.points) ? o.points : [];
        if (pts.length < 2 || !pts.every(isVec)) return bad('点が2つ以上必要');
        return void actions.push({ kind: 'polyline', layer, points: pts as Vec2[], closed: o.closed === true });
      }
      case 'rect':
        if (!isVec(o.origin) || !isNum(o.width) || !isNum(o.height) || o.width === 0 || o.height === 0) return bad('原点・幅・高さが不正');
        return void actions.push({ kind: 'rect', layer, origin: o.origin, width: o.width, height: o.height });
      case 'circle':
        if (!isVec(o.center) || !isNum(o.radius) || o.radius <= 0) return bad('中心・半径が不正');
        return void actions.push({ kind: 'circle', layer, center: o.center, radius: o.radius });
      case 'arc':
        if (!isVec(o.center) || !isNum(o.radius) || o.radius <= 0 || !isNum(o.startDeg) || !isNum(o.endDeg)) return bad('円弧の値が不正');
        return void actions.push({ kind: 'arc', layer, center: o.center, radius: o.radius, startDeg: o.startDeg, endDeg: o.endDeg });
      case 'text':
        if (!isVec(o.position) || !isStr(o.text) || !o.text.trim()) return bad('文字が不正');
        return void actions.push({ kind: 'text', layer, position: o.position, text: o.text.slice(0, 200), height: isNum(o.height) && o.height > 0 ? o.height : 0 });
      case 'dimension': {
        if (!isVec(o.from) || !isVec(o.to)) return bad('寸法の点が不正');
        const orientation = o.orientation === 'horizontal' || o.orientation === 'vertical' ? o.orientation : 'aligned';
        return void actions.push({ kind: 'dimension', layer, from: o.from, to: o.to, offset: isNum(o.offset) ? o.offset : 1000, orientation });
      }
      case 'hatch': {
        const pts = Array.isArray(o.points) ? o.points : [];
        if (pts.length < 3 || !pts.every(isVec)) return bad('境界の点が3つ以上必要');
        const pattern = PATTERNS.includes(o.pattern as HatchPattern) ? (o.pattern as HatchPattern) : 'lines';
        return void actions.push({ kind: 'hatch', layer, points: pts as Vec2[], pattern });
      }
      default:
        return bad('未対応の種類');
    }
  });
  return { actions, errors };
};

const rectPoints = (o: Vec2, w: number, h: number): Vec2[] => [o, { x: o.x + w, y: o.y }, { x: o.x + w, y: o.y + h }, { x: o.x, y: o.y + h }];
const DEG = Math.PI / 180;

/** AiAction → 図形下書き（レイヤーは名前のまま） */
export const actionToDrafts = (a: AiAction, doc: CadDocument): EntityDraft[] => {
  switch (a.kind) {
    case 'line': return [{ type: 'line', p1: a.from, p2: a.to }];
    case 'polyline': return [{ type: 'polyline', points: a.points, closed: a.closed }];
    case 'rect': return [{ type: 'polyline', points: rectPoints(a.origin, a.width, a.height), closed: true, shape: 'rectangle' }];
    case 'circle': return [{ type: 'circle', center: a.center, radius: a.radius }];
    case 'arc': return [{ type: 'arc', center: a.center, radius: a.radius, startAngle: a.startDeg * DEG, endAngle: a.endDeg * DEG }];
    case 'text': return [{ type: 'text', position: a.position, text: a.text, height: a.height > 0 ? a.height : doc.settings.textPaperHeight * doc.settings.scale, rotation: 0 }];
    case 'dimension': return [{ type: 'dimension', p1: a.from, p2: a.to, offset: a.offset, orientation: a.orientation }];
    case 'hatch': return [{ type: 'hatch', boundary: { kind: 'polygon', points: a.points }, pattern: a.pattern, spacing: 3, angle: Math.PI / 4 }];
  }
};

/**
 * AiAction 列 → CadOperation 列（不足レイヤーの作成 + 図形追加）。
 * 1回の dispatch で適用するので「元に戻す」1回で全部取り消せる。
 */
export const actionsToOperations = (actions: AiAction[], doc: CadDocument): { operations: CadOperation[]; newLayers: string[]; entities: Entity[] } => {
  const byName = new Map(doc.layers.map((l) => [l.name, l.id]));
  const operations: CadOperation[] = [];
  const newLayers: string[] = [];
  const entities: Entity[] = [];
  for (const a of actions) {
    let layerId = byName.get(a.layer);
    if (!layerId) {
      const style = LAYER_PRESETS[a.layer] ?? DEFAULT_STYLE;
      const layer: Layer = { id: newId('layer'), name: a.layer, visible: true, ...style };
      operations.push({ op: 'addLayer', layer });
      byName.set(a.layer, layer.id);
      newLayers.push(a.layer);
      layerId = layer.id;
    }
    for (const d of actionToDrafts(a, doc)) entities.push({ ...d, id: newId('ent'), layerId } as Entity);
  }
  if (entities.length) operations.push({ op: 'addEntities', entities });
  return { operations, newLayers, entities };
};

const KIND_LABEL: Record<AiAction['kind'], string> = {
  line: '線', polyline: '連続線', rect: '長方形', circle: '円', arc: '円弧', text: '文字', dimension: '寸法', hatch: 'ハッチング',
};
const m = (mm: number) => `${Math.round(mm) / 1000}m`;

/** 確認画面に出す1行説明 */
export const describeAction = (a: AiAction): string => {
  const L = `［${a.layer}］`;
  switch (a.kind) {
    case 'line': return `${L}線 (${Math.round(a.from.x)}, ${Math.round(a.from.y)}) → (${Math.round(a.to.x)}, ${Math.round(a.to.y)}) 長さ ${m(Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y))}`;
    case 'polyline': return `${L}${a.closed ? '閉じた' : ''}連続線 ${a.points.length}点`;
    case 'rect': return `${L}長方形 ${m(Math.abs(a.width))} × ${m(Math.abs(a.height))}（左下 ${Math.round(a.origin.x)}, ${Math.round(a.origin.y)}）`;
    case 'circle': return `${L}円 半径 ${m(a.radius)}（中心 ${Math.round(a.center.x)}, ${Math.round(a.center.y)}）`;
    case 'arc': return `${L}円弧 半径 ${m(a.radius)} ${a.startDeg}°→${a.endDeg}°`;
    case 'text': return `${L}文字「${a.text}」`;
    case 'dimension': return `${L}寸法 ${m(Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y))}`;
    case 'hatch': return `${L}ハッチング（${a.pattern}）`;
  }
  return KIND_LABEL[(a as AiAction).kind];
};
