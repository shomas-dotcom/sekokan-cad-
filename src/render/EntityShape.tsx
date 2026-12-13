import { Group, Line, Circle, Shape, Text } from 'react-konva';
import type { Viewport } from '../geometry/viewport';
import { worldToScreen } from '../geometry/viewport';
import type { Vec2 } from '../geometry/vec';
import { normalize, perp, scale, sub, add, radToDeg } from '../geometry/vec';
import { computeDimension, formatDimension } from '../geometry/dimension';
import type { DrawingSettings, EntityDraft } from '../model/types';
import type { StrokeStyle } from './style';

interface Props {
  entity: EntityDraft;
  viewport: Viewport;
  style: StrokeStyle;
  settings: DrawingSettings;
}

const flat = (v: Viewport, pts: Vec2[]): number[] =>
  pts.flatMap((p) => {
    const s = worldToScreen(v, p);
    return [s.x, s.y];
  });

/** 1つの図形を画面座標に変換して描画する（図面データはmmのまま） */
export const EntityShape = ({ entity: e, viewport: v, style, settings }: Props) => {
  const common = { ...style, listening: false, perfectDrawEnabled: false, lineCap: 'round' as const, lineJoin: 'round' as const };
  switch (e.type) {
    case 'line':
      return <Line points={flat(v, [e.p1, e.p2])} {...common} />;
    case 'polyline':
      return <Line points={flat(v, e.points)} closed={e.closed} {...common} />;
    case 'circle': {
      const c = worldToScreen(v, e.center);
      return <Circle x={c.x} y={c.y} radius={e.radius * v.zoom} {...common} />;
    }
    case 'arc': {
      const c = worldToScreen(v, e.center);
      const r = e.radius * v.zoom;
      return (
        <Shape
          {...common}
          sceneFunc={(ctx, shape) => {
            ctx.beginPath();
            ctx.arc(c.x, c.y, r, -e.startAngle, -e.endAngle, true);
            ctx.strokeShape(shape);
          }}
        />
      );
    }
    case 'text': {
      const p = worldToScreen(v, e.position);
      const fs = e.height * v.zoom;
      return (
        <Text x={p.x} y={p.y} offsetY={fs} text={e.text} fontSize={fs} rotation={-radToDeg(e.rotation)}
          fill={style.stroke} listening={false} fontFamily="'Noto Sans JP', 'Yu Gothic', sans-serif" />
      );
    }
    case 'dimension': {
      const k = settings.scale;
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const g = computeDimension(e.p1, e.p2, e.offset, 1.5 * k, 0.8 * k);
      const arrowLen = 2.5 * k;
      const arrowW = 0.6 * k;
      const dir = normalize(sub(g.dimEnd, g.dimStart));
      const n = perp(dir);
      const arrow = (tip: Vec2, d: Vec2) => {
        const back = sub(tip, scale(d, arrowLen));
        return flat(v, [tip, add(back, scale(n, arrowW)), sub(back, scale(n, arrowW))]);
      };
      const tp = worldToScreen(v, g.textPosition);
      const fs = textH * v.zoom;
      const label = formatDimension(g.value);
      const approxW = label.length * fs * 0.6;
      return (
        <Group listening={false}>
          <Line points={flat(v, g.ext1)} {...common} dash={undefined} />
          <Line points={flat(v, g.ext2)} {...common} dash={undefined} />
          <Line points={flat(v, [g.dimStart, g.dimEnd])} {...common} dash={undefined} />
          {g.value > 0 && (
            <>
              <Line points={arrow(g.dimStart, scale(dir, -1))} closed fill={style.stroke} stroke={style.stroke} strokeWidth={1} listening={false} />
              <Line points={arrow(g.dimEnd, dir)} closed fill={style.stroke} stroke={style.stroke} strokeWidth={1} listening={false} />
            </>
          )}
          <Text x={tp.x} y={tp.y} offsetX={approxW / 2} offsetY={fs} width={approxW} align="center" text={label}
            fontSize={fs} rotation={-radToDeg(g.textAngle)} fill={style.stroke} listening={false} />
        </Group>
      );
    }
  }
};
