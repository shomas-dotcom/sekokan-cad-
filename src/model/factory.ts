import { createEmptyEstimate } from '../estimate/types';
import type { CadDocument, Layer } from './types';
import { DEFAULT_QUANTITY_SETTINGS } from './quantitySettings';

let counter = 0;
/** 一意なID（時刻＋乱数＋連番） */
export const newId = (prefix = 'e'): string =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${(counter++).toString(36)}`;

export const createDefaultLayers = (): Layer[] => [
  { id: 'layer_0', name: '0', color: '#ffffff', lineType: 'continuous', lineWeight: 0.25, visible: true },
  { id: 'layer_outline', name: '外形線', color: '#4fc3f7', lineType: 'continuous', lineWeight: 0.35, visible: true },
  { id: 'layer_center', name: '中心線', color: '#ef5350', lineType: 'center', lineWeight: 0.18, visible: true },
  { id: 'layer_dim', name: '寸法', color: '#81c784', lineType: 'continuous', lineWeight: 0.18, visible: true },
  { id: 'layer_text', name: '文字', color: '#ffd54f', lineType: 'continuous', lineWeight: 0.18, visible: true },
];

export const createEmptyDocument = (title = '無題の図面'): CadDocument => {
  const now = new Date().toISOString();
  return {
    meta: { title, createdAt: now, updatedAt: now },
    settings: { scale: 100, textPaperHeight: 3.5, dimTextPaperHeight: 2.5 },
    layers: createDefaultLayers(),
    currentLayerId: 'layer_0',
    entities: [],
    quantitySettings: structuredClone(DEFAULT_QUANTITY_SETTINGS),
    underlays: [],
    estimate: createEmptyEstimate(),
  };
};
