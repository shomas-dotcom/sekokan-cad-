/**
 * 体積計算（第1段階では基本式のみ。材料別の数量計算は第2段階で拡張）。
 * 数量はAIの推測ではなく、図形から求めた面積と入力値による計算式で求める。
 */

/** 面積(mm²) × 厚さ(mm) = 体積(mm³) */
export const volumeFromArea = (areaMm2: number, thicknessMm: number): number => {
  if (thicknessMm < 0) throw new Error('厚さは0以上で指定してください');
  return areaMm2 * thicknessMm;
};
