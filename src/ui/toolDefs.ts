/** ツールボタン定義（すべて実装済みのコマンドに対応） */
export const DRAW_TOOLS = [
  { command: 'LINE', label: '直線', icon: '╱' },
  { command: 'PLINE', label: '連続線', icon: '⟋' },
  { command: 'RECTANG', label: '長方形', icon: '▭' },
  { command: 'CIRCLE', label: '円', icon: '○' },
  { command: 'ARC', label: '円弧', icon: '◜' },
  { command: 'POLYGON', label: '多角形', icon: '⬡' },
  { command: 'TEXT', label: '文字', icon: 'A' },
  { command: 'HATCH', label: 'ハッチング', icon: '▨' },
] as const;

export const DIM_TOOLS = [
  { command: 'DIMALIGNED', label: '平行寸法', icon: '↗' },
  { command: 'DIMLINEAR', label: '水平・垂直寸法', icon: '↔' },
  { command: 'DIMANGULAR', label: '角度寸法', icon: '∠' },
  { command: 'DIMRADIUS', label: '半径寸法', icon: 'R' },
  { command: 'DIMDIAMETER', label: '直径寸法', icon: 'φ' },
] as const;

export const EDIT_TOOLS = [
  { command: 'MOVE', label: '移動', icon: '✥' },
  { command: 'COPY', label: '複写', icon: '⧉' },
  { command: 'ROTATE', label: '回転', icon: '⟳' },
  { command: 'SCALE', label: '尺度', icon: '⤡' },
  { command: 'OFFSET', label: 'オフセット', icon: '⫽' },
  { command: 'TRIM', label: 'トリム', icon: '✂' },
  { command: 'EXTEND', label: '延長', icon: '⇥' },
  { command: 'ERASE', label: '削除', icon: '✕' },
] as const;
