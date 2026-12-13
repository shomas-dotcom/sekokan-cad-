import type { Vec2 } from '../geometry/vec';
import { add, degToRad, fromPolar, normalize, scale, sub, length } from '../geometry/vec';

/** 全角の数字・記号を半角へ（日本語入力のまま数値を打っても動くように） */
export const normalizeInput = (s: string): string =>
  s
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[，、]/g, ',')
    .replace(/[．。]/g, '.')
    .replace(/＠/g, '@')
    .replace(/[＜]/g, '<')
    .replace(/[－ー−]/g, '-')
    .replace(/＋/g, '+')
    .replace(/　/g, ' ')
    .trim();

const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)';
const RE_XY = new RegExp(`^(@)?\\s*(${NUM})\\s*,\\s*(${NUM})$`);
const RE_POLAR = new RegExp(`^(@)?\\s*(${NUM})\\s*<\\s*(${NUM})$`);
const RE_NUM = new RegExp(`^${NUM}$`);

export const parseNumber = (raw: string): number | null => {
  const s = normalizeInput(raw);
  return RE_NUM.test(s) ? Number(s) : null;
};

/**
 * 座標入力を解析する（すべてmm）。
 * - `x,y` 絶対座標
 * - `@dx,dy` 直前の点からの相対座標
 * - `@距離<角度` 直前の点からの極座標（角度は度、X軸正方向から反時計回り）
 * - `距離` 直前の点からカーソル方向へ指定距離（直接距離入力）
 */
export const parsePointInput = (raw: string, base: Vec2 | null, cursor: Vec2 | null): Vec2 | null => {
  const s = normalizeInput(raw);
  let m = RE_XY.exec(s);
  if (m) {
    const p = { x: Number(m[2]), y: Number(m[3]) };
    if (m[1]) return base ? add(base, p) : null;
    return p;
  }
  m = RE_POLAR.exec(s);
  if (m) {
    const p = fromPolar(Number(m[2]), degToRad(Number(m[3])));
    if (m[1]) return base ? add(base, p) : null;
    return p;
  }
  if (RE_NUM.test(s) && base && cursor) {
    const dir = sub(cursor, base);
    if (length(dir) < 1e-9) return null;
    return add(base, scale(normalize(dir), Number(s)));
  }
  return null;
};
