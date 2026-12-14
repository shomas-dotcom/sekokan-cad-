/** AutoCAD Color Index（ACI）の主要色と相互変換（DXF 用） */
const BASE: Record<number, string> = {
  1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#ffffff',
  8: '#808080', 9: '#c0c0c0', 30: '#ff7f00', 40: '#ffbf00', 140: '#00bfff', 150: '#007fff', 210: '#ff00bf', 250: '#333333', 251: '#505050', 252: '#696969', 253: '#828282', 254: '#bebebe', 255: '#ffffff',
};

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** ACI → #RRGGBB（未知の番号は白） */
export const aciToHex = (aci: number): string => BASE[Math.abs(aci)] ?? '#ffffff';

/** #RRGGBB → 最も近い ACI */
export const hexToAci = (hex: string): number => {
  const [r, g, b] = rgb(hex);
  let best = 7;
  let bestD = Infinity;
  for (const [k, v] of Object.entries(BASE)) {
    const [r2, g2, b2] = rgb(v);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) { bestD = d; best = Number(k); }
  }
  return best === 255 ? 7 : best;
};

export const intToHex = (n: number): string => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;
