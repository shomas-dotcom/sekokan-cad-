import type { Entity } from '../model/types';
import type { QuantitySettings } from '../model/quantitySettings';
import { entityArea, dedupeAreaEntities } from './area';
import { entityLength } from './length';
import { volumeFromArea } from './volume';
import { mm2ToM2, mm3ToM3, mmToM } from './units';
import { asphalt, blockWall, concreteByArea, concreteByLength, crushedStone, drainPipe, type QuantityLine } from './materials';

/** 工種（数量計算の種類） */
export type WorkType = 'basic' | 'concrete' | 'concreteStrip' | 'crushedStone' | 'asphalt' | 'block' | 'pipe';

export const WORK_LABELS: Record<WorkType, string> = {
  basic: '基本（延長・面積・体積）',
  concrete: 'コンクリート（面積×厚さ）',
  concreteStrip: 'コンクリート（延長×幅×高さ）',
  crushedStone: '砕石',
  asphalt: 'アスファルト舗装',
  block: 'ブロック積み',
  pipe: '排水管（延長・勾配）',
};

/** 見積の名称に使う短い工種名 */
export const WORK_ITEM_NAMES: Record<WorkType, string> = {
  basic: '数量',
  concrete: 'コンクリート',
  concreteStrip: 'コンクリート',
  crushedStone: '砕石',
  asphalt: 'アスファルト舗装',
  block: 'コンクリートブロック',
  pipe: '排水管',
};

/** 計算に使う入力値（mm） */
export interface WorkParams { thickness?: number; width?: number; height?: number }

export interface Measured { length: number; lengthCount: number; area: number; areaCount: number; skippedHatch: number }

/** 図形の延長・面積の合計（mm, mm²）。ハッチングと境界の重複は除く */
export const measure = (entities: Entity[]): Measured => {
  let length = 0, lengthCount = 0, area = 0, areaCount = 0;
  for (const e of entities) {
    const l = entityLength(e);
    if (l !== null) { length += l; lengthCount++; }
  }
  const { entities: areaEnts, skipped } = dedupeAreaEntities(entities);
  for (const e of areaEnts) {
    const a = entityArea(e);
    if (a !== null) { area += a; areaCount++; }
  }
  return { length, lengthCount, area, areaCount, skippedHatch: skipped };
};

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * 工種ごとの数量（計算式付き）。必要な図形・入力値が無いときは理由を返す。
 * 画面（数量パネル）と見積の「図面から再計算」が同じ関数を使う。
 */
export const workLines = (work: WorkType, p: WorkParams, entities: Entity[], s: QuantitySettings): { lines: QuantityLine[]; reason?: string } => {
  const m = measure(entities);
  const t = p.thickness, w = p.width, h = p.height;
  switch (work) {
    case 'basic': {
      const lines: QuantityLine[] = [];
      if (m.lengthCount) lines.push({ label: '延長', value: mmToM(m.length), unit: 'm', formula: `図形の延長の合計（${m.lengthCount}本）` });
      if (m.areaCount) {
        lines.push({ label: '面積', value: mm2ToM2(m.area), unit: 'm²', formula: `図形の面積の合計（${m.areaCount}図形）` });
        if (pos(t)) lines.push({ label: '体積', value: mm3ToM3(volumeFromArea(m.area, t)), unit: 'm³', formula: `面積 × 厚さ${t / 1000}m` });
      }
      return lines.length ? { lines } : { lines, reason: '延長・面積を測れる図形がありません' };
    }
    case 'concrete': case 'crushedStone': case 'asphalt': {
      if (!m.areaCount) return { lines: [], reason: '閉じた図形（またはハッチング）を選択してください' };
      if (!pos(t)) return { lines: [], reason: '厚さを入力してください' };
      const fn = work === 'concrete' ? concreteByArea : work === 'crushedStone' ? crushedStone : asphalt;
      return { lines: fn(m.area, t, s) };
    }
    case 'concreteStrip':
      if (!m.lengthCount) return { lines: [], reason: '線を選択してください' };
      if (!pos(w) || !pos(h)) return { lines: [], reason: '幅・高さを入力してください' };
      return { lines: concreteByLength(m.length, w, h, s) };
    case 'block':
      if (!m.lengthCount) return { lines: [], reason: 'ブロックの通り芯（線）を選択してください' };
      if (!pos(h)) return { lines: [], reason: '高さを入力してください' };
      return { lines: blockWall(m.length, h, s) };
    case 'pipe':
      if (!m.lengthCount) return { lines: [], reason: '排水管の線を選択してください' };
      return { lines: drainPipe(m.length, s) };
  }
};

/** 見積の規格欄（例: t=100mm） */
export const workSpec = (work: WorkType, p: WorkParams): string => {
  switch (work) {
    case 'concrete': case 'crushedStone': case 'asphalt': return p.thickness ? `t=${p.thickness}mm` : '';
    case 'concreteStrip': return `${p.width ?? '?'}×${p.height ?? '?'}mm`;
    case 'block': return `H=${p.height ?? '?'}mm`;
    default: return '';
  }
};
