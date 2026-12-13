/** ツールボタン定義（すべて実装済みのコマンドに対応） */
export const DRAW_TOOLS = [
  { command: 'LINE', label: '直線', icon: '╱' },
  { command: 'PLINE', label: '連続線', icon: '⟋' },
  { command: 'RECTANG', label: '長方形', icon: '▭' },
  { command: 'CIRCLE', label: '円', icon: '○' },
  { command: 'ARC', label: '円弧', icon: '◜' },
  { command: 'POLYGON', label: '多角形', icon: '⬡' },
  { command: 'TEXT', label: '文字', icon: 'A' },
  { command: 'DIMALIGNED', label: '寸法', icon: '↔' },
] as const;

export const EDIT_TOOLS = [
  { command: 'MOVE', label: '移動', icon: '✥' },
  { command: 'COPY', label: '複写', icon: '⧉' },
  { command: 'ERASE', label: '削除', icon: '✕' },
] as const;
