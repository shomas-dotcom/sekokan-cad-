import type { QuantitySettings } from '../model/quantitySettings';
import { mm2ToM2, mm3ToM3, mmToM } from './units';

/**
 * 土木・外構の材料数量（図形から求めた延長・面積と入力値による計算式のみ。推測はしない）。
 * 入力は mm / mm²、出力は m・m²・m³・t・個・本。
 */

export interface QuantityLine {
  label: string;
  value: number;
  unit: string;
  /** 計算式（画面・見積根拠に表示） */
  formula: string;
}

const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** コンクリート（面積×厚さ） */
export const concreteByArea = (areaMm2: number, thicknessMm: number, s: QuantitySettings): QuantityLine[] => {
  const a = mm2ToM2(areaMm2);
  const v = mm3ToM3(areaMm2 * thicknessMm);
  const loss = s.concrete.lossRate;
  return [
    { label: '面積', value: a, unit: 'm²', formula: '図形の面積' },
    { label: '設計数量', value: v, unit: 'm³', formula: `${r3(a)}m² × ${thicknessMm / 1000}m` },
    { label: '発注数量（ロス込）', value: v * (1 + loss), unit: 'm³', formula: `設計数量 × (1 + ロス${pct(loss)})` },
  ];
};

/** コンクリート（延長×幅×高さ：基礎・側溝など線状のもの） */
export const concreteByLength = (lengthMm: number, widthMm: number, heightMm: number, s: QuantitySettings): QuantityLine[] => {
  const l = mmToM(lengthMm);
  const v = mm3ToM3(lengthMm * widthMm * heightMm);
  const loss = s.concrete.lossRate;
  return [
    { label: '延長', value: l, unit: 'm', formula: '図形の延長' },
    { label: '設計数量', value: v, unit: 'm³', formula: `${r3(l)}m × ${widthMm / 1000}m × ${heightMm / 1000}m` },
    { label: '発注数量（ロス込）', value: v * (1 + loss), unit: 'm³', formula: `設計数量 × (1 + ロス${pct(loss)})` },
  ];
};

/** 砕石（路盤・基礎）：仕上がり体積、締固め前の必要量、重量 */
export const crushedStone = (areaMm2: number, thicknessMm: number, s: QuantitySettings): QuantityLine[] => {
  const { lossRate: loss, compactionRate: c, density } = s.crushedStone;
  const a = mm2ToM2(areaMm2);
  const v = mm3ToM3(areaMm2 * thicknessMm);
  return [
    { label: '面積', value: a, unit: 'm²', formula: '図形の面積' },
    { label: '仕上がり体積', value: v, unit: 'm³', formula: `${r3(a)}m² × ${thicknessMm / 1000}m` },
    { label: '必要量（締固め前・ロス込）', value: (v / c) * (1 + loss), unit: 'm³', formula: `仕上がり体積 ÷ 締固め率${c} × (1 + ロス${pct(loss)})` },
    { label: '重量（ロス込）', value: v * density * (1 + loss), unit: 't', formula: `仕上がり体積 × 密度${density}t/m³ × (1 + ロス${pct(loss)})` },
  ];
};

/** アスファルト舗装：面積、体積、合材重量 */
export const asphalt = (areaMm2: number, thicknessMm: number, s: QuantitySettings): QuantityLine[] => {
  const { lossRate: loss, density } = s.asphalt;
  const a = mm2ToM2(areaMm2);
  const v = mm3ToM3(areaMm2 * thicknessMm);
  return [
    { label: '舗装面積', value: a, unit: 'm²', formula: '図形の面積' },
    { label: '体積', value: v, unit: 'm³', formula: `${r3(a)}m² × ${thicknessMm / 1000}m` },
    { label: '合材重量（ロス込）', value: v * density * (1 + loss), unit: 't', formula: `体積 × 密度${density}t/m³ × (1 + ロス${pct(loss)})` },
  ];
};

/** ブロック積み：延長×高さから個数（割付寸法は目地込み） */
export const blockWall = (lengthMm: number, heightMm: number, s: QuantitySettings): QuantityLine[] => {
  const { lossRate: loss, pitchLength, pitchHeight } = s.block;
  const perCourse = Math.ceil(lengthMm / pitchLength - 1e-9);
  const courses = Math.ceil(heightMm / pitchHeight - 1e-9);
  const count = perCourse * courses;
  return [
    { label: '延長', value: mmToM(lengthMm), unit: 'm', formula: '図形の延長' },
    { label: '壁面積', value: mm2ToM2(lengthMm * heightMm), unit: 'm²', formula: `延長 × 高さ${heightMm / 1000}m` },
    { label: '段数', value: courses, unit: '段', formula: `高さ${heightMm}mm ÷ ${pitchHeight}mm（切上げ）` },
    { label: '1段の個数', value: perCourse, unit: '個', formula: `延長 ÷ ${pitchLength}mm（切上げ）` },
    { label: '設計個数', value: count, unit: '個', formula: '1段の個数 × 段数' },
    { label: '発注個数（ロス込）', value: Math.ceil(count * (1 + loss) - 1e-9), unit: '個', formula: `設計個数 × (1 + ロス${pct(loss)})（切上げ）` },
  ];
};

/** 排水管：延長と定尺本数 */
export const drainPipe = (lengthMm: number, s: QuantitySettings): QuantityLine[] => {
  const { lossRate: loss, unitLength } = s.pipe;
  const withLoss = lengthMm * (1 + loss);
  return [
    { label: '管延長', value: mmToM(lengthMm), unit: 'm', formula: '図形の延長' },
    { label: '延長（ロス込）', value: mmToM(withLoss), unit: 'm', formula: `管延長 × (1 + ロス${pct(loss)})` },
    { label: '定尺本数', value: Math.ceil(withLoss / unitLength - 1e-9), unit: '本', formula: `延長（ロス込） ÷ 定尺${unitLength / 1000}m（切上げ）` },
  ];
};
