import type { CadDocument, Entity, HatchBoundary, Layer, LineType, Underlay } from '../model/types';
import { DEFAULT_QUANTITY_SETTINGS, type QuantitySettings } from '../model/quantitySettings';
import { createEmptyEstimate, type Estimate, type EstimateItem } from '../estimate/types';
import { WORK_LABELS, type WorkType } from '../quantity/work';

/**
 * SEKONO CAD 独自JSON形式（.sekono.json）
 * - 単位は常にmm。format/version で将来の形式変更に対応する。
 */
export const FILE_FORMAT = 'sekono-cad';
export const FILE_VERSION = 3;
// 変更履歴: v1 = 第1段階 / v2 = 数量設定・ハッチング・角度/半径寸法・水平/垂直寸法・下図 / v3 = 見積・実行予算、レイヤーの3D高さ（古い版は既定値で読込可）

export interface SekonoFile {
  format: typeof FILE_FORMAT;
  version: number;
  units: 'mm';
  document: CadDocument;
}

export const serializeDocument = (doc: CadDocument): string => {
  const file: SekonoFile = { format: FILE_FORMAT, version: FILE_VERSION, units: 'mm', document: doc };
  return JSON.stringify(file, null, 2);
};

export class FileFormatError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isVec = (v: unknown): boolean => isObj(v) && isNum(v.x) && isNum(v.y);
const LINE_TYPES: LineType[] = ['continuous', 'dashed', 'center', 'hidden'];

const validateLayer = (l: unknown, i: number): Layer => {
  if (!isObj(l) || !isStr(l.id) || !isStr(l.name) || !isStr(l.color) || !LINE_TYPES.includes(l.lineType as LineType) ||
    !isNum(l.lineWeight) || typeof l.visible !== 'boolean') {
    throw new FileFormatError(`レイヤー${i + 1}の形式が正しくありません`);
  }
  if ((l.height3d !== undefined && !isNum(l.height3d)) || (l.base3d !== undefined && !isNum(l.base3d))) {
    throw new FileFormatError(`レイヤー${i + 1}の3D高さが正しくありません`);
  }
  return l as unknown as Layer;
};

const validateEntity = (e: unknown, i: number): Entity => {
  const bad = () => new FileFormatError(`図形${i + 1}の形式が正しくありません`);
  if (!isObj(e) || !isStr(e.id) || !isStr(e.layerId)) throw bad();
  if (e.color !== undefined && !(isStr(e.color) && /^#[0-9a-fA-F]{6}$/.test(e.color))) throw bad();
  switch (e.type) {
    case 'line':
      if (!isVec(e.p1) || !isVec(e.p2)) throw bad();
      break;
    case 'polyline':
      if (!Array.isArray(e.points) || !e.points.every(isVec) || typeof e.closed !== 'boolean') throw bad();
      break;
    case 'circle':
      if (!isVec(e.center) || !isNum(e.radius)) throw bad();
      break;
    case 'arc':
      if (!isVec(e.center) || !isNum(e.radius) || !isNum(e.startAngle) || !isNum(e.endAngle)) throw bad();
      break;
    case 'text':
      if (!isVec(e.position) || !isStr(e.text) || !isNum(e.height) || !isNum(e.rotation)) throw bad();
      break;
    case 'dimension':
      if (!isVec(e.p1) || !isVec(e.p2) || !isNum(e.offset)) throw bad();
      if (e.orientation !== undefined && !['aligned', 'horizontal', 'vertical'].includes(e.orientation as string)) throw bad();
      break;
    case 'angularDim':
      if (!isVec(e.center) || !isNum(e.startAngle) || !isNum(e.endAngle) || !isNum(e.radius)) throw bad();
      break;
    case 'radialDim':
      if (!isVec(e.center) || !isNum(e.radius) || !isNum(e.angle) || typeof e.diameter !== 'boolean') throw bad();
      break;
    case 'hatch': {
      const b = e.boundary as HatchBoundary | undefined;
      const okB = isObj(b) && ((b.kind === 'polygon' && Array.isArray(b.points) && b.points.every(isVec) &&
        (b.holes === undefined || (Array.isArray(b.holes) && b.holes.every((h) => Array.isArray(h) && h.every(isVec))))) ||
        (b.kind === 'circle' && isVec(b.center) && isNum(b.radius)));
      if (!okB || !['solid', 'lines', 'cross', 'dots'].includes(e.pattern as string) || !isNum(e.spacing) || !isNum(e.angle)) throw bad();
      break;
    }
    default:
      throw new FileFormatError(`図形${i + 1}の種類「${String(e.type)}」には対応していません`);
  }
  return e as unknown as Entity;
};

/** JSON文字列から図面を復元（形式チェック付き） */
export const parseDocument = (json: string): CadDocument => {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new FileFormatError('JSONとして読み込めません');
  }
  if (!isObj(data) || data.format !== FILE_FORMAT) throw new FileFormatError('SEKONO CAD の図面ファイルではありません');
  if (!isNum(data.version) || data.version > FILE_VERSION) {
    throw new FileFormatError(`対応していないファイルバージョンです（${String(data.version)}）`);
  }
  if (data.units !== 'mm') throw new FileFormatError('単位がmmではありません');
  const d = data.document;
  if (!isObj(d) || !isObj(d.meta) || !isObj(d.settings) || !Array.isArray(d.layers) || !Array.isArray(d.entities)) {
    throw new FileFormatError('図面データが不完全です');
  }
  const s = d.settings;
  if (!isNum(s.scale) || s.scale <= 0 || !isNum(s.textPaperHeight) || !isNum(s.dimTextPaperHeight)) {
    throw new FileFormatError('図面設定が正しくありません');
  }
  const layers = d.layers.map(validateLayer);
  if (layers.length === 0) throw new FileFormatError('レイヤーがありません');
  const layerIds = new Set(layers.map((l) => l.id));
  const entities = d.entities.map(validateEntity);
  for (const e of entities) if (!layerIds.has(e.layerId)) throw new FileFormatError(`図形 ${e.id} のレイヤーが存在しません`);
  const currentLayerId = isStr(d.currentLayerId) && layerIds.has(d.currentLayerId) ? d.currentLayerId : layers[0].id;
  const m = d.meta;
  return {
    meta: {
      title: isStr(m.title) ? m.title : '無題の図面',
      createdAt: isStr(m.createdAt) ? m.createdAt : new Date().toISOString(),
      updatedAt: isStr(m.updatedAt) ? m.updatedAt : new Date().toISOString(),
      ...(isObj(m.sekono) ? { sekono: m.sekono as CadDocument['meta']['sekono'] } : {}),
    },
    settings: { scale: s.scale, textPaperHeight: s.textPaperHeight, dimTextPaperHeight: s.dimTextPaperHeight },
    layers,
    currentLayerId,
    entities,
    quantitySettings: mergeQuantitySettings(d.quantitySettings),
    underlays: Array.isArray(d.underlays) ? d.underlays.map(validateUnderlay) : [],
    estimate: validateEstimate(d.estimate),
  };
};

const validateEstimateItem = (v: unknown, i: number): EstimateItem => {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name) || !isNum(v.quantity) || !isStr(v.unit) || !isNum(v.unitPrice) || !isNum(v.costPrice)) {
    throw new FileFormatError(`見積の${i + 1}行目の形式が正しくありません`);
  }
  const src = v.source;
  const okSrc = isObj(src) && isStr(src.work) && src.work in WORK_LABELS && isObj(src.params) && isStr(src.line) &&
    Array.isArray(src.entityIds) && src.entityIds.every(isStr);
  return {
    id: v.id, name: v.name, spec: isStr(v.spec) ? v.spec : '', quantity: v.quantity, unit: v.unit,
    unitPrice: v.unitPrice, costPrice: v.costPrice, basis: isStr(v.basis) ? v.basis : '',
    ...(okSrc ? { source: { work: src.work as WorkType, params: src.params as NonNullable<EstimateItem['source']>['params'], line: src.line as string, entityIds: src.entityIds as string[] } } : {}),
  } as EstimateItem;
};

const validateEstimate = (v: unknown): Estimate => {
  const e = createEmptyEstimate();
  if (!isObj(v)) return e;
  return {
    title: isStr(v.title) ? v.title : '',
    client: isStr(v.client) ? v.client : '',
    overheadRate: isNum(v.overheadRate) ? v.overheadRate : e.overheadRate,
    taxRate: isNum(v.taxRate) ? v.taxRate : e.taxRate,
    items: Array.isArray(v.items) ? v.items.map(validateEstimateItem) : [],
  };
};

const validateUnderlay = (u: unknown, i: number): Underlay => {
  if (!isObj(u) || !isStr(u.id) || !isStr(u.dataUrl) || !isNum(u.x) || !isNum(u.y) || !isNum(u.width) || !isNum(u.height)) {
    throw new FileFormatError(`下図${i + 1}の形式が正しくありません`);
  }
  return {
    id: u.id, name: isStr(u.name) ? u.name : '下図', dataUrl: u.dataUrl, x: u.x, y: u.y, width: u.width, height: u.height,
    opacity: isNum(u.opacity) ? u.opacity : 0.5, visible: u.visible !== false,
  };
};

/** 保存値を既定値に重ねる（項目が増えても古いファイルを読めるように） */
const mergeQuantitySettings = (v: unknown): QuantitySettings => {
  const res = structuredClone(DEFAULT_QUANTITY_SETTINGS) as unknown as Record<string, Record<string, number>>;
  if (isObj(v)) {
    for (const [k, group] of Object.entries(res)) {
      const src = v[k];
      if (!isObj(src)) continue;
      for (const key of Object.keys(group)) if (isNum(src[key])) group[key] = src[key] as number;
    }
  }
  return res as unknown as QuantitySettings;
};
