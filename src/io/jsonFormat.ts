import type { CadDocument, Entity, Layer, LineType } from '../model/types';

/**
 * SEKONO CAD 独自JSON形式（.sekono.json）
 * - 単位は常にmm。format/version で将来の形式変更に対応する。
 */
export const FILE_FORMAT = 'sekono-cad';
export const FILE_VERSION = 1;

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
  return l as unknown as Layer;
};

const validateEntity = (e: unknown, i: number): Entity => {
  const bad = () => new FileFormatError(`図形${i + 1}の形式が正しくありません`);
  if (!isObj(e) || !isStr(e.id) || !isStr(e.layerId)) throw bad();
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
      break;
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
  };
};
