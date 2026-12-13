import { mm2ToM2, mm3ToM3, mmToM, roundTo } from '../quantity/units';

export const fmtNum = (v: number, digits = 1): string =>
  roundTo(v, digits).toLocaleString('ja-JP', { maximumFractionDigits: digits });
export const fmtMm = (v: number): string => `${fmtNum(v, 1)} mm`;
export const fmtM = (mm: number): string => `${fmtNum(mmToM(mm), 3)} m`;
export const fmtM2 = (mm2: number): string => `${fmtNum(mm2ToM2(mm2), 3)} m²`;
export const fmtM3 = (mm3: number): string => `${fmtNum(mm3ToM3(mm3), 3)} m³`;
export const fmtPt = (p: { x: number; y: number }): string => `${fmtNum(p.x, 1)}, ${fmtNum(p.y, 1)}`;
export const fmtDeg = (rad: number): string => `${fmtNum((rad * 180) / Math.PI, 2)}°`;
