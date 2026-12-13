/** 単位換算（内部はすべてmm） */
export const mmToM = (mm: number): number => mm / 1000;
export const mm2ToM2 = (mm2: number): number => mm2 / 1_000_000;
export const mm3ToM3 = (mm3: number): number => mm3 / 1_000_000_000;

/** 表示用に小数 digits 桁で丸める（四捨五入） */
export const roundTo = (v: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round((v + Number.EPSILON) * f) / f;
};
