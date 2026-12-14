import { create } from 'zustand';
import type { Vec2 } from '../geometry/vec';
import type { Viewport } from '../geometry/viewport';
import type { Entity, EntityDraft, EntityId } from '../model/types';
import type { SnapCandidate } from '../model/entityGeometry';
import { DEFAULT_SNAP, type SnapSettings } from '../model/snap';
import type { HatchOptions } from '../commands/tools/annotateTools';

/** 画面・操作状態（図面データとは分離。保存対象外） */
export interface EditorState {
  viewport: Viewport;
  canvasSize: { width: number; height: number };
  selection: EntityId[];
  /** 現在のカーソル位置（スナップ・直交適用後、mm） */
  cursor: Vec2 | null;
  snapHit: SnapCandidate | null;
  snapEnabled: boolean;
  snapSettings: SnapSettings;
  orthoEnabled: boolean;
  gridVisible: boolean;
  /** 作図中の仮図形 */
  preview: EntityDraft[];
  /** 範囲選択の矩形（画面座標） */
  selectionBox: { start: Vec2; end: Vec2 } | null;
  /** 実行中のコマンド名（表示用） */
  activeCommand: string | null;
  prompt: string;
  log: string[];
  /** 表示中のダイアログ */
  dialog: null | 'pdfExport' | 'pdfImport' | 'estimate';
  /** ハッチングの既定値 */
  hatchDefaults: HatchOptions;
  /** AI作図パネルの表示 */
  aiOpen: boolean;
  /** AI作図の提案（適用前のプレビュー。図面には入っていない） */
  aiPreview: Entity[];
  /** 3D表示 */
  view3d: boolean;
  /** コマンド入力欄の文字列 */
  commandText: string;
  set: (patch: Partial<EditorState>) => void;
  appendLog: (line: string) => void;
}

export const DEFAULT_PROMPT = 'コマンド:';

export const useEditorStore = create<EditorState>((set) => ({
  viewport: { originX: 80, originY: 600, zoom: 0.05 },
  canvasSize: { width: 800, height: 600 },
  selection: [],
  cursor: null,
  snapHit: null,
  snapEnabled: true,
  snapSettings: DEFAULT_SNAP,
  orthoEnabled: false,
  gridVisible: true,
  preview: [],
  selectionBox: null,
  activeCommand: null,
  prompt: DEFAULT_PROMPT,
  commandText: '',
  dialog: null,
  aiOpen: false,
  aiPreview: [],
  view3d: false,
  hatchDefaults: { pattern: 'lines', spacing: 3, angle: Math.PI / 4 },
  log: ['SEKONO CAD へようこそ。コマンド（例: LINE, L, RECT, CIRCLE, MOVE）を入力するか、上の「AI作図」で日本語の指示から作図できます。'],
  set: (patch) => set(patch),
  appendLog: (line) => set((s) => ({ log: [...s.log, line].slice(-200) })),
}));
