import type { Vec2 } from '../geometry/vec';
import { fitBox, screenLengthToWorld } from '../geometry/viewport';
import { translateEntity } from '../model/entityGeometry';
import { newId } from '../model/factory';
import { applyOrtho, findSnap } from '../model/snap';
import type { Entity, EntityDraft } from '../model/types';
import { useDocumentStore } from '../store/documentStore';
import { DEFAULT_PROMPT, useEditorStore } from '../store/editorStore';
import { findCommand, type CommandDef } from './registry';
import { normalizeInput, parsePointInput } from './inputParser';
import type { Tool, ToolContext, ToolStep } from './tool';
import { fileActions } from '../io/fileActions';
import { pickEntity } from './selection';
import { entitiesIn, spatialIndexOf } from '../model/spatialIndex';
import { EraseTool } from './tools/editTools';
import { GripEditTool } from './tools/annotateTools';
import { gripPoints } from '../model/entityGeometry';

/**
 * コマンド実行の中枢。画面（マウス）・コマンド入力・ボタンのすべてがここを経由する。
 */

let activeTool: Tool | null = null;
let lastCommand: string | null = null;

/** スナップ吸着距離（画面px） */
export const SNAP_APERTURE_PX = 12;
/** 図形をクリックで選ぶときの許容距離（画面px） */
export const PICK_APERTURE_PX = 6;

const editor = () => useEditorStore.getState();
const docState = () => useDocumentStore.getState();

/** 表示中レイヤーの図形。図面が変わらない限り同じ配列を返す（空間索引のキャッシュが効くように） */
let visCache: { entities: Entity[]; layers: unknown; result: Entity[] } | null = null;
export const visibleEntities = (): Entity[] => {
  const { doc } = docState();
  if (visCache && visCache.entities === doc.entities && visCache.layers === doc.layers) return visCache.result;
  const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));
  const result = doc.layers.every((l) => l.visible) ? doc.entities : doc.entities.filter((e) => visible.has(e.layerId));
  visCache = { entities: doc.entities, layers: doc.layers, result };
  return result;
};

export const ctx: ToolContext = {
  addEntities(drafts: EntityDraft[], label) {
    const layerId = docState().doc.currentLayerId;
    const entities = drafts.map((d) => ({ ...d, id: newId(), layerId: d.layerId ?? layerId }) as Entity);
    docState().dispatch([{ op: 'addEntities', entities }], label);
  },
  deleteEntities(ids, label) {
    docState().dispatch([{ op: 'deleteEntities', ids }], label);
    editor().set({ selection: editor().selection.filter((id) => !ids.includes(id)) });
  },
  translateEntities(ids, delta, label) {
    docState().dispatch([{ op: 'translateEntities', ids, delta }], label);
  },
  copyEntities(ids, delta, label) {
    const copies = ctx.getEntities(ids).map((e) => ({ ...translateEntity(e, delta), id: newId() }));
    docState().dispatch([{ op: 'addEntities', entities: copies }], label);
  },
  getEntities(ids) {
    const set = new Set(ids);
    return docState().doc.entities.filter((e) => set.has(e.id));
  },
  visibleEntities: () => visibleEntities(),
  pickEntity(p, filter) {
    const tol = screenLengthToWorld(editor().viewport, PICK_APERTURE_PX);
    if (!filter) return pickEntity(visibleEntities(), p, tol);
    const near = entitiesIn(visibleEntities(), { minX: p.x - tol, minY: p.y - tol, maxX: p.x + tol, maxY: p.y + tol });
    return pickEntity(near.filter(filter), p, tol);
  },
  replaceEntities(entities, label) {
    docState().dispatch([{ op: 'replaceEntities', entities }], label);
  },
  replaceWithDrafts(removeIds, drafts, label) {
    const layerOf = new Map(docState().doc.entities.map((e) => [e.id, e.layerId]));
    const fallback = layerOf.get(removeIds[0]) ?? docState().doc.currentLayerId;
    const entities = drafts.map((d) => ({ ...d, id: newId(), layerId: d.layerId ?? fallback }) as Entity);
    docState().dispatch([{ op: 'deleteEntities', ids: removeIds }, { op: 'addEntities', entities }], label);
    editor().set({ selection: editor().selection.filter((id) => !removeIds.includes(id)) });
  },
  setSelection: (ids) => editor().set({ selection: ids }),
  getSelection: () => editor().selection,
  clearSelection: () => editor().set({ selection: [] }),
  settings: () => docState().doc.settings,
  message: (t) => editor().appendLog(t),
};

export const getActiveTool = (): Tool | null => activeTool;

const refresh = () => {
  const e = editor();
  e.set({
    prompt: activeTool ? activeTool.prompt() : DEFAULT_PROMPT,
    activeCommand: activeTool ? activeTool.label : null,
    preview: activeTool && e.cursor ? activeTool.preview(e.cursor, ctx) : [],
  });
};

const finishTool = () => {
  activeTool = null;
  editor().set({ snapHit: null });
  refresh();
};

const handleStep = (step: ToolStep) => {
  if (step === 'invalid') editor().appendLog('無効な入力です');
  if (step === 'done') finishTool();
  else refresh();
};

export const cancelCommand = (): void => {
  if (activeTool) editor().appendLog('*キャンセル*');
  else editor().set({ selection: [] });
  finishTool();
};

export const zoomExtents = (): void => {
  const ents = visibleEntities();
  const box = spatialIndexOf(ents).extents;
  const { width, height } = editor().canvasSize;
  editor().set({ viewport: fitBox(box ?? { minX: 0, minY: 0, maxX: 20000, maxY: 15000 }, width, height) });
};

export const undo = (): void => {
  const l = docState().undo();
  editor().appendLog(l ? `元に戻す: ${l}` : '元に戻す操作はありません');
  pruneSelection();
};
export const redo = (): void => {
  const l = docState().redo();
  editor().appendLog(l ? `やり直し: ${l}` : 'やり直す操作はありません');
  pruneSelection();
};

const pruneSelection = () => {
  const ids = new Set(docState().doc.entities.map((e) => e.id));
  editor().set({ selection: editor().selection.filter((id) => ids.has(id)) });
};

const runDef = (def: CommandDef) => {
  if (activeTool) cancelCommand();
  lastCommand = def.name;
  editor().appendLog(`コマンド: ${def.name}（${def.label}）`);
  if (def.kind === 'tool') {
    activeTool = def.create(editor().selection.length > 0);
    refresh();
    return;
  }
  switch (def.action) {
    case 'undo': return undo();
    case 'redo': return redo();
    case 'zoomExtents': return zoomExtents();
    case 'save': return void fileActions.save();
    case 'open': return void fileActions.open();
    case 'new': return void fileActions.newDocument();
    case 'dxfIn': return void fileActions.importDxf();
    case 'dxfOut': return void fileActions.exportDxf();
    case 'cadIn': return void fileActions.importCad();
    case 'dwgOut': return void fileActions.exportDwg();
    case 'jwwOut': return void fileActions.exportJww();
    case 'pdfOut': return editor().set({ dialog: 'pdfExport' });
    case 'pdfIn': return editor().set({ dialog: 'pdfImport' });
    case 'ai': return editor().set({ aiOpen: true });
    case 'estimate': return editor().set({ dialog: 'estimate' });
    case 'view3d': return editor().set({ view3d: !editor().view3d });
    case 'erase': {
      const ids = editor().selection;
      if (ids.length > 0) {
        ctx.deleteEntities(ids, '削除');
        editor().appendLog(`${ids.length} 個の図形を削除しました`);
      } else {
        activeTool = new EraseTool();
        refresh();
      }
    }
  }
};

/** コマンド名で実行（ボタン・コマンド入力共通） */
export const runCommand = (name: string): boolean => {
  const def = findCommand(name);
  if (!def) {
    editor().appendLog(`不明なコマンド: ${name}`);
    return false;
  }
  runDef(def);
  return true;
};

/** コマンド入力欄の確定 */
export const submitInput = (raw: string): void => {
  const text = raw.trim();
  if (!activeTool) {
    if (text === '') {
      if (lastCommand) runCommand(lastCommand);
      return;
    }
    runCommand(normalizeInput(text));
    return;
  }
  if (text === '') {
    editor().appendLog(`${activeTool.prompt()} <Enter>`);
    return handleStep(activeTool.onEnter(ctx));
  }
  editor().appendLog(`${activeTool.prompt()} ${text}`);
  if (activeTool.expectsValue?.() && activeTool.onValue) {
    const r = activeTool.onValue(text, ctx);
    if (r !== 'invalid') return handleStep(r);
  }
  if (activeTool.selecting?.()) return handleStep('invalid');
  const base = activeTool.base();
  let p = parsePointInput(text, base, editor().cursor);
  if (!p) {
    // 実行中に別のコマンド名が入力された場合は切り替える
    const def = findCommand(normalizeInput(text));
    if (def) return runDef(def);
    return handleStep('invalid');
  }
  const isDirectDistance = /^[-+]?[\d.]+$/.test(normalizeInput(text));
  if (isDirectDistance && base && editor().orthoEnabled) {
    // 直交モード時の直接距離入力はカーソル方向を水平/垂直に限定
    const c = editor().cursor!;
    const dir = applyOrtho(base, c);
    p = parsePointInput(text, base, dir) ?? p;
  }
  handleStep(activeTool.onPoint(p, ctx));
};

/** カーソル位置をスナップ・直交で補正 */
export const resolveCursor = (raw: Vec2): { point: Vec2; snap: ReturnType<typeof findSnap> } => {
  const e = editor();
  const drawing = !!activeTool && !activeTool.selecting?.();
  if (!drawing) return { point: raw, snap: null };
  if (e.snapEnabled && activeTool!.snaps?.() !== false) {
    const tol = screenLengthToWorld(e.viewport, SNAP_APERTURE_PX);
    const snap = findSnap(visibleEntities(), raw, tol, e.snapSettings);
    if (snap) return { point: snap.point, snap };
  }
  const base = activeTool!.base();
  if (e.orthoEnabled && base) return { point: applyOrtho(base, raw), snap: null };
  return { point: raw, snap: null };
};

export const onCursorMove = (raw: Vec2): void => {
  const { point, snap } = resolveCursor(raw);
  editor().set({
    cursor: point,
    snapHit: snap,
    preview: activeTool ? activeTool.preview(point, ctx) : [],
  });
};

/** キャンバスでクリックされた点（スナップ適用済み）を実行中ツールへ。ツールが選択中なら false */
export const onCanvasPoint = (p: Vec2): boolean => {
  if (!activeTool || activeTool.selecting?.()) return false;
  handleStep(activeTool.onPoint(p, ctx));
  return true;
};

/** 右クリック = Enter */
export const onCanvasEnter = (): void => {
  if (activeTool) handleStep(activeTool.onEnter(ctx));
  else if (lastCommand) runCommand(lastCommand);
};

export const isSelectingMode = (): boolean => !activeTool || !!activeTool.selecting?.();
export const toolAllowsSpaces = (): boolean => !!activeTool?.allowsSpaces?.();


/** 選択図形のグリップ（画面上 GRIP_PX 以内）をクリックしたらグリップ編集を開始。開始したら true */
export const GRIP_PX = 7;
export const tryStartGripEdit = (world: Vec2): boolean => {
  if (activeTool) return false;
  const e = editor();
  const tol = screenLengthToWorld(e.viewport, GRIP_PX);
  const sel = new Set(e.selection);
  for (const ent of visibleEntities()) {
    if (!sel.has(ent.id)) continue;
    const grips = gripPoints(ent);
    for (let i = 0; i < grips.length; i++) {
      if (Math.hypot(grips[i].x - world.x, grips[i].y - world.y) <= tol) {
        activeTool = new GripEditTool(ent, i, grips[i]);
        refresh();
        return true;
      }
    }
  }
  return false;
};
