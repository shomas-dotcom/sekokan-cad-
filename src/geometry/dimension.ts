import type { Vec2 } from './vec';
import { add, distance, normalize, perp, scale, sub, angleOf, midpoint } from './vec';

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

/**
 * 平行寸法の形状を計算する。
 * @param offset 測定線から寸法線までの距離（左側が正）
 * @param extOvershoot 補助線の寸法線からのはみ出し量(mm)
 * @param textGap 寸法線から文字までの距離(mm)
 */
export const computeDimension = (
  p1: Vec2,
  p2: Vec2,
  offset: number,
  extOvershoot = 0,
  textGap = 0,
): DimensionGeometry => {
  const value = distance(p1, p2);
  const dir = normalize(sub(p2, p1));
  const n = perp(dir);
  const off = scale(n, offset);
  const dimStart = add(p1, off);
  const dimEnd = add(p2, off);
  const sign = offset >= 0 ? 1 : -1;
  const over = scale(n, sign * extOvershoot);
  let textAngle = angleOf(dir);
  if (textAngle > Math.PI / 2 + 1e-9) textAngle -= Math.PI;
  if (textAngle <= -Math.PI / 2 + 1e-9) textAngle += Math.PI;
  // 文字は読める向きの「上側」へ寄せる
  const up = { x: -Math.sin(textAngle), y: Math.cos(textAngle) };
  return {
    value,
    dimStart,
    dimEnd,
    ext1: [p1, add(dimStart, over)],
    ext2: [p2, add(dimEnd, over)],
    textPosition: add(midpoint(dimStart, dimEnd), scale(up, textGap)),
    textAngle,
  };
};

/** 寸法値の表示文字列（mm、整数。小数が必要な場合は小数1桁） */
export const formatDimension = (valueMm: number): string => {
  const r = Math.round(valueMm * 10) / 10;
  return Number.isInteger(r) ? r.toLocaleString('ja-JP') : r.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};
