/**
 * 排水管の勾配計算（土木設計）。
 * 管底高（標高）は m、延長は mm で扱う。勾配は % と ‰（パーミル）。
 */

/** 上流・下流の管底高から勾配(%)。下り勾配が正 */
export const slopePercent = (upstreamM: number, downstreamM: number, lengthMm: number): number => {
  if (lengthMm <= 0) throw new Error('延長は0より大きくしてください');
  return ((upstreamM - downstreamM) / (lengthMm / 1000)) * 100;
};

/** 上流管底高と勾配(%)から下流管底高(m) */
export const downstreamElevation = (upstreamM: number, slopePct: number, lengthMm: number): number =>
  upstreamM - (slopePct / 100) * (lengthMm / 1000);

/** 高低差(m) */
export const elevationDrop = (slopePct: number, lengthMm: number): number => (slopePct / 100) * (lengthMm / 1000);

/** % → ‰ */
export const percentToPermille = (p: number): number => p * 10;

/** 勾配を「1/n」表記の n に（0なら Infinity） */
export const slopeRatioN = (slopePct: number): number => (slopePct === 0 ? Infinity : 100 / Math.abs(slopePct));
