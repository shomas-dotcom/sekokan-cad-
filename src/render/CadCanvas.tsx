import { useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Line, Rect, Circle, Text, Group } from 'react-konva';
import type Konva from 'konva';
import type { Vec2 } from '../geometry/vec';
import { pan, screenLengthToWorld, screenToWorld, worldToScreen, zoomAt } from '../geometry/viewport';
import { gripPoints } from '../model/entityGeometry';
import { SNAP_LABELS } from '../model/snap';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { tryStartGripEdit, zoomExtents, visibleEntities as visibleOf, isSelectingMode, onCanvasEnter, onCanvasPoint, onCursorMove } from '../commands/controller';
import { boxSelect, pickEntity } from '../commands/selection';
import { EntityShape } from './EntityShape';
import { FastEntityLayer, FAST_TYPES } from './FastEntityLayer';
import { GridLayer } from './GridLayer';
import { UnderlayLayer } from './UnderlayLayer';
import { COLORS, layerStroke } from './style';

const PICK_PX = 6;
const DRAG_THRESHOLD_PX = 4;

/** 中央の図面作成エリア */
export const CadCanvas = () => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const doc = useDocumentStore((s) => s.doc);
  const { viewport, canvasSize, selection, preview, snapHit, cursor, selectionBox, gridVisible, aiPreview, set } = useEditorStore();
  const [panning, setPanning] = useState<Vec2 | null>(null);
  const downRef = useRef<{ screen: Vec2; shift: boolean } | null>(null);
  const [hoverScreen, setHoverScreen] = useState<Vec2 | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      useEditorStore.getState().set({ canvasSize: { width: Math.floor(r.width), height: Math.floor(r.height) } });
      // 初回のサイズ確定時に全体表示
      if (first && r.width > 0) { first = false; zoomExtents(); }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layerMap = useMemo(() => new Map(doc.layers.map((l) => [l.id, l])), [doc.layers]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const visibleEntities = useMemo(() => visibleOf(), [doc.entities, doc.layers]);
  const selSet = useMemo(() => new Set(selection), [selection]);
  /** 一括描画しない図形（寸法）。数が少ない */
  const otherEntities = useMemo(() => visibleEntities.filter((e) => !FAST_TYPES.has(e.type)), [visibleEntities]);
  /** グリップを出す選択図形（多すぎるときは出さない） */
  const selected = useMemo(() => {
    if (selection.length === 0 || selection.length > 300) return [];
    const byId = new Map(visibleEntities.map((e) => [e.id, e]));
    return selection.map((id) => byId.get(id)).filter((e): e is NonNullable<typeof e> => !!e);
  }, [selection, visibleEntities]);

  const pointerOf = (evt: Konva.KonvaEventObject<MouseEvent | WheelEvent>): Vec2 | null => {
    const p = evt.target.getStage()?.getPointerPosition();
    return p ? { x: p.x, y: p.y } : null;
  };

  const handleWheel = (evt: Konva.KonvaEventObject<WheelEvent>) => {
    evt.evt.preventDefault();
    const p = pointerOf(evt);
    if (!p) return;
    const factor = evt.evt.deltaY < 0 ? 1.2 : 1 / 1.2;
    const v = zoomAt(useEditorStore.getState().viewport, p, factor);
    set({ viewport: v });
    onCursorMove(screenToWorld(v, p));
  };

  const handleDown = (evt: Konva.KonvaEventObject<MouseEvent>) => {
    const p = pointerOf(evt);
    if (!p) return;
    if (evt.evt.button === 1) {
      evt.evt.preventDefault();
      setPanning(p);
      return;
    }
    if (evt.evt.button !== 0) return;
    if (!isSelectingMode()) {
      const c = useEditorStore.getState().cursor;
      if (c) onCanvasPoint(c);
      return;
    }
    if (!evt.evt.shiftKey && tryStartGripEdit(screenToWorld(useEditorStore.getState().viewport, p))) return;
    downRef.current = { screen: p, shift: evt.evt.shiftKey };
  };

  const handleMove = (evt: Konva.KonvaEventObject<MouseEvent>) => {
    const p = pointerOf(evt);
    if (!p) return;
    setHoverScreen(p);
    const st = useEditorStore.getState();
    if (panning) {
      set({ viewport: pan(st.viewport, p.x - panning.x, p.y - panning.y) });
      setPanning(p);
      return;
    }
    onCursorMove(screenToWorld(st.viewport, p));
    const d = downRef.current;
    if (d && Math.hypot(p.x - d.screen.x, p.y - d.screen.y) > DRAG_THRESHOLD_PX) {
      set({ selectionBox: { start: d.screen, end: p } });
    }
  };

  const handleUp = (evt: Konva.KonvaEventObject<MouseEvent>) => {
    if (evt.evt.button === 1) { setPanning(null); return; }
    if (evt.evt.button === 2) return;
    const d = downRef.current;
    downRef.current = null;
    if (!d) return;
    const st = useEditorStore.getState();
    const v = st.viewport;
    if (st.selectionBox) {
      const ids = boxSelect(visibleEntities, screenToWorld(v, st.selectionBox.start), screenToWorld(v, st.selectionBox.end));
      const next = d.shift ? st.selection.filter((id) => !ids.includes(id)) : Array.from(new Set([...st.selection, ...ids]));
      set({ selectionBox: null, selection: next });
      return;
    }
    const hit = pickEntity(visibleEntities, screenToWorld(v, d.screen), screenLengthToWorld(v, PICK_PX));
    if (!hit) {
      if (!d.shift) set({ selection: [] });
      return;
    }
    const has = st.selection.includes(hit.id);
    if (d.shift) set({ selection: has ? st.selection.filter((id) => id !== hit.id) : [...st.selection, hit.id] });
    else if (!has) set({ selection: [...st.selection, hit.id] });
  };

  const { width, height } = canvasSize;
  const cs = cursor ? worldToScreen(viewport, cursor) : hoverScreen;

  return (
    <div
      ref={wrapRef}
      className="cad-canvas"
      onContextMenu={(e) => { e.preventDefault(); onCanvasEnter(); }}
      onMouseLeave={() => { setHoverScreen(null); setPanning(null); useEditorStore.getState().set({ cursor: null }); }}
      data-testid="cad-canvas"
    >
      <Stage width={width} height={height} onWheel={handleWheel} onMouseDown={handleDown} onMouseMove={handleMove} onMouseUp={handleUp}>
        <GridLayer viewport={viewport} width={width} height={height} visible={gridVisible} />
        {doc.underlays.length > 0 && <UnderlayLayer underlays={doc.underlays} viewport={viewport} />}
        <FastEntityLayer entities={visibleEntities} layerMap={layerMap} viewport={viewport} width={width} height={height} selSet={selSet} settings={doc.settings} />
        <Layer listening={false}>
          {otherEntities.map((e) => (
            <EntityShape
              key={e.id}
              entity={e}
              viewport={viewport}
              settings={doc.settings}
              style={selSet.has(e.id) ? { stroke: COLORS.selection, strokeWidth: 2, dash: [6, 4] } : { ...layerStroke(layerMap.get(e.layerId)), ...(e.color ? { stroke: e.color } : {}) }}
            />
          ))}
        </Layer>
        <Layer listening={false}>
          {selected.flatMap((e) =>
            gripPoints(e).map((g, i) => {
              const s = worldToScreen(viewport, g);
              return <Rect key={`${e.id}-g${i}`} x={s.x - 4} y={s.y - 4} width={8} height={8} fill={COLORS.grip} listening={false} />;
            }),
          )}
          {aiPreview.map((e) => (
            <EntityShape key={`ai-${e.id}`} entity={e} viewport={viewport} settings={doc.settings}
              style={{ stroke: COLORS.aiPreview, strokeWidth: 2 }} />
          ))}
          {preview.map((e, i) => (
            <EntityShape key={`pv${i}`} entity={e} viewport={viewport} settings={doc.settings}
              style={{ stroke: COLORS.preview, strokeWidth: 1, dash: [6, 4] }} />
          ))}
          {selectionBox && (
            <Rect
              x={Math.min(selectionBox.start.x, selectionBox.end.x)}
              y={Math.min(selectionBox.start.y, selectionBox.end.y)}
              width={Math.abs(selectionBox.end.x - selectionBox.start.x)}
              height={Math.abs(selectionBox.end.y - selectionBox.start.y)}
              fill={selectionBox.end.x >= selectionBox.start.x ? COLORS.windowSelect : COLORS.crossingSelect}
              stroke={selectionBox.end.x >= selectionBox.start.x ? '#42a5f5' : '#66bb6a'}
              dash={selectionBox.end.x >= selectionBox.start.x ? undefined : [6, 4]}
              strokeWidth={1}
              listening={false}
            />
          )}
          {snapHit && <SnapMarker p={worldToScreen(viewport, snapHit.point)} kind={snapHit.kind} />}
          {cs && (
            <Group listening={false}>
              <Line points={[cs.x - 2000, cs.y, cs.x + 2000, cs.y]} stroke={COLORS.crosshair} strokeWidth={0.6} opacity={0.6} />
              <Line points={[cs.x, cs.y - 2000, cs.x, cs.y + 2000]} stroke={COLORS.crosshair} strokeWidth={0.6} opacity={0.6} />
              <Rect x={cs.x - 5} y={cs.y - 5} width={10} height={10} stroke={COLORS.crosshair} strokeWidth={1} />
            </Group>
          )}
        </Layer>
      </Stage>
    </div>
  );
};

const SnapMarker = ({ p, kind }: { p: Vec2; kind: keyof typeof SNAP_LABELS }) => {
  const s = 7;
  const common = { stroke: COLORS.snap, strokeWidth: 2, listening: false };
  return (
    <Group listening={false}>
      {kind === 'endpoint' && <Rect x={p.x - s} y={p.y - s} width={s * 2} height={s * 2} {...common} />}
      {kind === 'midpoint' && <Line points={[p.x, p.y - s, p.x + s, p.y + s, p.x - s, p.y + s]} closed {...common} />}
      {kind === 'center' && <Circle x={p.x} y={p.y} radius={s} {...common} />}
      {kind === 'intersection' && <Line points={[p.x - s, p.y - s, p.x + s, p.y + s, p.x, p.y, p.x + s, p.y - s, p.x - s, p.y + s]} {...common} />}
      <Text x={p.x + 10} y={p.y + 8} text={SNAP_LABELS[kind]} fill={COLORS.snap} fontSize={12} />
    </Group>
  );
};
