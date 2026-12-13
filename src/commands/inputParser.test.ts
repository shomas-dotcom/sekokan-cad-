import { describe, expect, it } from 'vitest';
import { normalizeInput, parsePointInput } from './inputParser';

describe('座標入力（mm）', () => {
  const base = { x: 1000, y: 1000 };
  it('絶対座標', () => expect(parsePointInput('2000,500', base, null)).toEqual({ x: 2000, y: 500 }));
  it('相対座標', () => expect(parsePointInput('@3000,-500', base, null)).toEqual({ x: 4000, y: 500 }));
  it('極座標', () => {
    const p = parsePointInput('@2000<90', base, null)!;
    expect(p.x).toBeCloseTo(1000);
    expect(p.y).toBeCloseTo(3000);
  });
  it('直接距離入力（カーソル方向）', () => {
    const p = parsePointInput('500', base, { x: 1000, y: 9999 })!;
    expect(p).toEqual({ x: 1000, y: 1500 });
  });
  it('全角入力', () => {
    expect(normalizeInput('＠１０００，２００')).toBe('@1000,200');
    expect(parsePointInput('＠１０００，２００', base, null)).toEqual({ x: 2000, y: 1200 });
  });
  it('基準点がない相対座標・不正入力は null', () => {
    expect(parsePointInput('@1,1', null, null)).toBeNull();
    expect(parsePointInput('abc', base, base)).toBeNull();
  });
});
