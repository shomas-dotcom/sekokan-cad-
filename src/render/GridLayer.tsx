import type { ReactElement } from 'react';
import { Layer, Line } from 'react-konva';
import type { Viewport } from '../geometry/viewport';
import { screenToWorld, worldToScreen } from '../geometry/viewport';
import { COLORS } from './style';

/** 画面上で最低 minPx 間隔になるグリッド間隔(mm)を 1,2,5×10^n から選ぶ */
export const gridStep = (zoom: number, minPx = 16): number => {
  const target = minPx / zoom;
  const p = 10 ** Math.floor(Math.log10(target));
  for (const m of [1, 2, 5, 10]) if (m * p >= target) return m * p;
  return 10 * p;
};

export const GridLayer = ({ viewport: v, width, height, visible }: { viewport: Viewport; width: number; height: number; visible: boolean }) => {
  const lines: ReactElement[] = [];
  if (visible) {
    const step = gridStep(v.zoom);
    const tl = screenToWorld(v, { x: 0, y: 0 });
    const br = screenToWorld(v, { x: width, y: height });
    const x0 = Math.floor(tl.x / step);
    const x1 = Math.ceil(br.x / step);
    const y0 = Math.floor(br.y / step);
    const y1 = Math.ceil(tl.y / step);
    if ((x1 - x0) + (y1 - y0) < 600) {
      for (let i = x0; i <= x1; i++) {
        const sx = worldToScreen(v, { x: i * step, y: 0 }).x;
        lines.push(<Line key={`x${i}`} points={[sx, 0, sx, height]} stroke={i % 5 === 0 ? COLORS.gridMajor : COLORS.gridMinor} strokeWidth={1} listening={false} />);
      }
      for (let j = y0; j <= y1; j++) {
        const sy = worldToScreen(v, { x: 0, y: j * step }).y;
        lines.push(<Line key={`y${j}`} points={[0, sy, width, sy]} stroke={j % 5 === 0 ? COLORS.gridMajor : COLORS.gridMinor} strokeWidth={1} listening={false} />);
      }
    }
  }
  const o = worldToScreen(v, { x: 0, y: 0 });
  lines.push(<Line key="ax" points={[0, o.y, width, o.y]} stroke={COLORS.axisX} strokeWidth={1} listening={false} />);
  lines.push(<Line key="ay" points={[o.x, 0, o.x, height]} stroke={COLORS.axisY} strokeWidth={1} listening={false} />);
  return <Layer listening={false}>{lines}</Layer>;
};
