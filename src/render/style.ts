import type { Layer, LineType } from '../model/types';

/** 画面表示用の線スタイル（図面データには影響しない） */
export const DASH_PATTERNS: Record<LineType, number[] | undefined> = {
  continuous: undefined,
  dashed: [12, 6],
  center: [20, 5, 4, 5],
  hidden: [4, 4],
};

/** 線幅(mm) → 画面px */
export const lineWeightToPx = (mm: number): number => Math.max(1, mm * 4);

export const COLORS = {
  background: '#1b1e23',
  gridMinor: '#262a31',
  gridMajor: '#323844',
  axisX: '#6b2f2f',
  axisY: '#2f5b34',
  selection: '#ffa726',
  preview: '#90caf9',
  /** AI作図の提案（適用前） */
  aiPreview: '#e040fb',
  grip: '#42a5f5',
  snap: '#ffeb3b',
  crosshair: '#c9d1d9',
  windowSelect: 'rgba(66,165,245,0.15)',
  crossingSelect: 'rgba(102,187,106,0.15)',
};

export interface StrokeStyle {
  stroke: string;
  strokeWidth: number;
  dash?: number[];
}

export const layerStroke = (layer: Layer | undefined): StrokeStyle => ({
  stroke: layer?.color ?? '#ffffff',
  strokeWidth: lineWeightToPx(layer?.lineWeight ?? 0.25),
  dash: DASH_PATTERNS[layer?.lineType ?? 'continuous'],
});
