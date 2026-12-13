/** 図面座標（mm単位、Y軸上向き）の2次元ベクトル */
export interface Vec2 {
  x: number;
  y: number;
}

export const EPS = 1e-9;

export const vec = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const midpoint = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const normalize = (a: Vec2): Vec2 => {
  const l = length(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
/** 左回り90度の法線 */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });
export const angleOf = (a: Vec2): number => Math.atan2(a.y, a.x);
export const fromPolar = (len: number, angleRad: number): Vec2 => ({
  x: len * Math.cos(angleRad),
  y: len * Math.sin(angleRad),
});
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const almostEqual = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;
export const vecAlmostEqual = (a: Vec2, b: Vec2, eps = 1e-6): boolean =>
  almostEqual(a.x, b.x, eps) && almostEqual(a.y, b.y, eps);

export const degToRad = (d: number): number => (d * Math.PI) / 180;
export const radToDeg = (r: number): number => (r * 180) / Math.PI;

/** 角度を [0, 2π) に正規化 */
export const normalizeAngle = (a: number): number => {
  const t = a % (Math.PI * 2);
  return t < 0 ? t + Math.PI * 2 : t;
};

/** start から反時計回りに end までの角度（0〜2π） */
export const ccwSweep = (start: number, end: number): number => {
  const s = normalizeAngle(end - start);
  return s < EPS ? Math.PI * 2 : s;
};

/** 角度 a が start→end（反時計回り）の範囲内か */
export const angleInArc = (a: number, start: number, end: number): boolean => {
  const sweep = ccwSweep(start, end);
  const rel = normalizeAngle(a - start);
  return rel <= sweep + 1e-9;
};
