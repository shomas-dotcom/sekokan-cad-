import type { Vec2 } from './vec';
import { add, distance, normalize, perp, scale, sub, angleOf, midpoint, fromPolar, ccwSweep } from './vec';

export interface DimensionGeometry {
  /** 実測値(mm) */
  value: number;
  /** 寸法線の両端 */
  dimStart: Vec2;
  dimEnd: Vec2;
  /** 寸法補助線（測定点→寸法線の少し先） */
  ext1: [Vec2, Vec2];
  ext2: [Vec2, Vec2];
  /** 寸法文字の基準位置（寸法線の中点から少し離した位置） */
  textPosition: Vec2;
  /** 文字の回転角（ラジアン。常に読める向き -90°〜+90°） */
  textAngle: number;
}

export type LinearOrientation = 'aligned' | 'horizontal' | 'vertical';

const readableAngle = (a: number): number => {
  let t = a;
  if (t > Math.PI / 2 + 1e-9) t -= Math.PI;
  if (t <= -Math.PI / 2 + 1e-9) t += Math.PI;
  return t;
};

/**
 * 長さ寸法の形状を計算する。
 * - aligned: 2点を結ぶ方向。offset は測定線から寸法線までの距離（左側が正）
 * - horizontal: 寸法線は y = p1.y + offset の水平線、値は X 方向の距離
 * - vertical: 寸法線は x = p1.x + offset の垂直線、値は Y 方向の距離
 * @param extOvershoot 補助線の寸法線からのはみ出し量(mm)
 * @param textGap 寸法線から文字までの距離(mm)
 */
export const computeDimension = (
  p1: Vec2,
  p2: Vec2,
  offset: number,
  extOvershoot = 0,
  textGap = 0,
  orientation: LinearOrientation = 'aligned',
): DimensionGeometry => {
  let dimStart: Vec2;
  let dimEnd: Vec2;
  let value: number;
  if (orientation === 'horizontal') {
    const y = p1.y + offset;
    dimStart = { x: p1.x, y };
    dimEnd = { x: p2.x, y };
    value = Math.abs(p2.x - p1.x);
  } else if (orientation === 'vertical') {
    const x = p1.x + offset;
    dimStart = { x, y: p1.y };
    dimEnd = { x, y: p2.y };
    value = Math.abs(p2.y - p1.y);
  } else {
    const n = perp(normalize(sub(p2, p1)));
    dimStart = add(p1, scale(n, offset));
    dimEnd = add(p2, scale(n, offset));
    value = distance(p1, p2);
  }
  const extOf = (p: Vec2, d: Vec2): [Vec2, Vec2] => {
    const v = sub(d, p);
    const l = Math.hypot(v.x, v.y);
    return l < 1e-9 ? [p, d] : [p, add(d, scale(v, extOvershoot / l))];
  };
  const dirVec = sub(dimEnd, dimStart);
  const textAngle = readableAngle(Math.hypot(dirVec.x, dirVec.y) < 1e-9 ? 0 : angleOf(dirVec));
  const up = { x: -Math.sin(textAngle), y: Math.cos(textAngle) };
  return {
    value,
    dimStart,
    dimEnd,
    ext1: extOf(p1, dimStart),
    ext2: extOf(p2, dimEnd),
    textPosition: add(midpoint(dimStart, dimEnd), scale(up, textGap)),
    textAngle,
  };
};

/** 寸法値の表示文字列（mm、整数。小数が必要な場合は小数1桁） */
export const formatDimension = (valueMm: number): string => {
  const r = Math.round(valueMm * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString('ja-JP') : r.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

/** 角度寸法の値（度） */
export const angularValueDeg = (startAngle: number, endAngle: number): number =>
  (ccwSweep(startAngle, endAngle) * 180) / Math.PI;

export const formatAngle = (deg: number): string => {
  const r = Math.round(deg * 100) / 100;
  return `${r}°`;
};

/** 半径・直径寸法の形状 */
export const computeRadialDimension = (center: Vec2, radius: number, angle: number, diameter: boolean) => {
  const tip = add(center, fromPolar(radius, angle));
  const tail = diameter ? add(center, fromPolar(radius, angle + Math.PI)) : center;
  const value = diameter ? radius * 2 : radius;
  return { tip, tail, value, label: `${diameter ? 'φ' : 'R'}${formatDimension(value)}`, textAngle: readableAngle(angle) };
};
