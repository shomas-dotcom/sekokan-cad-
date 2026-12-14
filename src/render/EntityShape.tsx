import type { ReactElement } from 'react';
import type { Context as KonvaContext } from 'konva/lib/Context';
import { Group, Line, Circle, Shape, Text, Rect } from 'react-konva';
import type { Viewport } from '../geometry/viewport';
import { worldToScreen } from '../geometry/viewport';
import type { Vec2 } from '../geometry/vec';
import { normalize, perp, scale, sub, add, radToDeg } from '../geometry/vec';
import { angularValueDeg, computeDimension, computeRadialDimension, formatAngle, formatDimension } from '../geometry/dimension';
import { hatchDots, hatchLines } from '../geometry/hatch';
import { entityBBox } from '../model/entityGeometry';
import { ccwSweep, fromPolar } from '../geometry/vec';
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
      const g = computeDimension(e.p1, e.p2, e.offset, 1.5 * k, 0.8 * k, e.orientation);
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
    case 'angularDim': {
      const k = settings.scale;
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const c = worldToScreen(v, e.center);
      const r = e.radius * v.zoom;
      const sweep = ccwSweep(e.startAngle, e.endAngle);
      const mid = e.startAngle + sweep / 2;
      const tp = worldToScreen(v, add(e.center, fromPolar(e.radius + 0.8 * k, mid)));
      const fs = textH * v.zoom;
      const label = formatAngle(angularValueDeg(e.startAngle, e.endAngle));
      const approxW = label.length * fs * 0.6;
      let ta = mid - Math.PI / 2;
      if (ta > Math.PI / 2) ta -= Math.PI;
      if (ta < -Math.PI / 2) ta += Math.PI;
      const rayEnd = (a: number) => worldToScreen(v, add(e.center, fromPolar(e.radius + 1.5 * k, a)));
      const r1 = rayEnd(e.startAngle);
      const r2 = rayEnd(e.endAngle);
      return (
        <Group listening={false}>
          <Line points={[c.x, c.y, r1.x, r1.y]} {...common} dash={undefined} />
          <Line points={[c.x, c.y, r2.x, r2.y]} {...common} dash={undefined} />
          <Shape {...common} dash={undefined} sceneFunc={(ctx, shape) => { ctx.beginPath(); ctx.arc(c.x, c.y, r, -e.startAngle, -e.endAngle, true); ctx.strokeShape(shape); }} />
          <Text x={tp.x} y={tp.y} offsetX={approxW / 2} offsetY={fs / 2} width={approxW} align="center" text={label}
            fontSize={fs} rotation={-radToDeg(ta)} fill={style.stroke} listening={false} />
        </Group>
      );
    }
    case 'radialDim': {
      const k = settings.scale;
      const textH = e.textHeight ?? settings.dimTextPaperHeight * k;
      const g = computeRadialDimension(e.center, e.radius, e.angle, e.diameter);
      const dir = { x: Math.cos(e.angle), y: Math.sin(e.angle) };
      const n = perp(dir);
      const arrowLen = 2.5 * k;
      const arrowW = 0.6 * k;
      const arrowAt = (tip: Vec2, d: Vec2) => {
        const back = sub(tip, scale(d, arrowLen));
        return flat(v, [tip, add(back, scale(n, arrowW)), sub(back, scale(n, arrowW))]);
      };
      const fs = textH * v.zoom;
      const approxW = g.label.length * fs * 0.6;
      const mid = worldToScreen(v, add(e.center, scale(dir, e.diameter ? 0 : e.radius / 2)));
      return (
        <Group listening={false}>
          <Line points={flat(v, [g.tail, g.tip])} {...common} dash={undefined} />
          <Line points={arrowAt(g.tip, dir)} closed fill={style.stroke} stroke={style.stroke} strokeWidth={1} listening={false} />
          {e.diameter && <Line points={arrowAt(g.tail, scale(dir, -1))} closed fill={style.stroke} stroke={style.stroke} strokeWidth={1} listening={false} />}
          <Text x={mid.x} y={mid.y} offsetX={approxW / 2} offsetY={fs + 2} width={approxW} align="center" text={g.label}
            fontSize={fs} rotation={-radToDeg(g.textAngle)} fill={style.stroke} listening={false} />
        </Group>
      );
    }
    case 'hatch': {
      const b = e.boundary;
      const box = entityBBox(e);
      if (!box) return null;
      const clip = (ctx: KonvaContext) => {
        ctx.beginPath();
        if (b.kind === 'circle') {
          const c = worldToScreen(v, b.center);
          ctx.arc(c.x, c.y, b.radius * v.zoom, 0, Math.PI * 2);
        } else {
          b.points.forEach((p, i) => {
            const s = worldToScreen(v, p);
            if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
          });
          ctx.closePath();
        }
      };
      const color = e.color ?? style.stroke;
      const sp = e.spacing * settings.scale;
      // 画面上で線が細かくなりすぎないよう、表示上の最小間隔を 3px にする
      const spDraw = Math.max(sp, 3 / v.zoom);
      const children: ReactElement[] = [];
      if (e.pattern === 'solid') {
        const tl = worldToScreen(v, { x: box.minX, y: box.maxY });
        children.push(<Rect key="f" x={tl.x} y={tl.y} width={(box.maxX - box.minX) * v.zoom} height={(box.maxY - box.minY) * v.zoom} fill={color} opacity={0.35} listening={false} />);
      } else if (e.pattern === 'dots') {
        hatchDots(box, spDraw).forEach((p, i) => {
          const s = worldToScreen(v, p);
          children.push(<Circle key={i} x={s.x} y={s.y} radius={Math.max(1, spDraw * v.zoom * 0.12)} stroke={color} strokeWidth={1} listening={false} />);
        });
      } else {
        const angles = e.pattern === 'cross' ? [e.angle, e.angle + Math.PI / 2] : [e.angle];
        angles.forEach((a, k) => hatchLines(box, a, spDraw).forEach(([p, q], i) => {
          children.push(<Line key={`${k}-${i}`} points={flat(v, [p, q])} stroke={color} strokeWidth={1} listening={false} perfectDrawEnabled={false} />);
        }));
      }
      if (style.stroke !== color) {
        // 選択時などは境界を強調
        children.push(<Shape key="outline" stroke={style.stroke} strokeWidth={style.strokeWidth} dash={style.dash} listening={false}
          sceneFunc={(ctx, shape) => { clip(ctx); ctx.strokeShape(shape); }} />);
      }
      return <Group listening={false} clipFunc={(ctx) => clip(ctx)}>{children}</Group>;
    }
  }
};
