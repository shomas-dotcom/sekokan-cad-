import type { Tool } from './tool';
import { ArcTool, CircleTool, DimensionTool, LineTool, PolygonTool, PolylineTool, RectTool, TextTool } from './tools/drawTools';
import { CopyTool, MoveTool } from './tools/editTools';
import { ExtendTool, OffsetTool, RotateTool, TrimTool } from './tools/modifyTools';
import { DimAngularTool, DimLinearTool, DimRadialTool, HatchTool } from './tools/annotateTools';
import { useEditorStore } from '../store/editorStore';
import { useDocumentStore } from '../store/documentStore';
import { ScaleTool, UnderlayMoveTool, UnderlayScaleTool, type UnderlayContext } from './tools/scaleTools';

const underlayCtx: UnderlayContext = {
  underlays: () => useDocumentStore.getState().doc.underlays,
  updateUnderlay: (id, patch, label) => useDocumentStore.getState().dispatch([{ op: 'updateUnderlay', id, patch }], label),
};

export interface ToolCommand {
  kind: 'tool';
  name: string;
  label: string;
  create: (hasSelection: boolean) => Tool;
}
export interface ActionCommand {
  kind: 'action';
  name: string;
  label: string;
  action: 'undo' | 'redo' | 'zoomExtents' | 'erase' | 'save' | 'open' | 'new' | 'dxfIn' | 'dxfOut' | 'cadIn' | 'dwgOut' | 'jwwOut' | 'pdfOut' | 'pdfIn' | 'ai' | 'estimate' | 'view3d';
}
export type CommandDef = ToolCommand | ActionCommand;

/** コマンド一覧。aliases は AutoCAD 互換の短縮名と日本語名 */
const DEFS: (CommandDef & { aliases: string[] })[] = [
  { kind: 'tool', name: 'LINE', label: '直線', aliases: ['L', '直線'], create: () => new LineTool() },
  { kind: 'tool', name: 'PLINE', label: '連続線', aliases: ['PL', '連続線'], create: () => new PolylineTool() },
  { kind: 'tool', name: 'RECTANG', label: '長方形', aliases: ['REC', 'RECT', '長方形', '矩形'], create: () => new RectTool() },
  { kind: 'tool', name: 'CIRCLE', label: '円', aliases: ['C', '円'], create: () => new CircleTool() },
  { kind: 'tool', name: 'ARC', label: '円弧', aliases: ['A', '円弧'], create: () => new ArcTool() },
  { kind: 'tool', name: 'POLYGON', label: '多角形', aliases: ['POL', '多角形'], create: () => new PolygonTool() },
  { kind: 'tool', name: 'TEXT', label: '文字', aliases: ['T', 'DT', 'DTEXT', '文字'], create: () => new TextTool() },
  { kind: 'tool', name: 'DIMALIGNED', label: '寸法', aliases: ['DIM', 'DAL', '寸法'], create: () => new DimensionTool() },
  { kind: 'tool', name: 'MOVE', label: '移動', aliases: ['M', '移動'], create: (sel) => new MoveTool(sel) },
  { kind: 'tool', name: 'COPY', label: '複写', aliases: ['CO', 'CP', '複写', 'コピー'], create: (sel) => new CopyTool(sel) },
  { kind: 'tool', name: 'ROTATE', label: '回転', aliases: ['RO', '回転'], create: (sel) => new RotateTool(sel) },
  { kind: 'tool', name: 'OFFSET', label: 'オフセット', aliases: ['O', 'オフセット', '複線'], create: () => new OffsetTool() },
  { kind: 'tool', name: 'TRIM', label: 'トリム', aliases: ['TR', 'トリム', '切断'], create: () => new TrimTool() },
  { kind: 'tool', name: 'EXTEND', label: '延長', aliases: ['EX', '延長', '伸縮'], create: () => new ExtendTool() },
  { kind: 'tool', name: 'SCALE', label: '尺度変更', aliases: ['SC', '尺度', '拡大縮小'], create: (sel) => new ScaleTool(sel) },
  { kind: 'tool', name: 'UNDERLAYSCALE', label: '下図縮尺合わせ', aliases: ['US', '下図縮尺'], create: () => new UnderlayScaleTool(underlayCtx) },
  { kind: 'tool', name: 'UNDERLAYMOVE', label: '下図移動', aliases: ['UM', '下図移動'], create: () => new UnderlayMoveTool(underlayCtx) },
  { kind: 'tool', name: 'HATCH', label: 'ハッチング', aliases: ['H', 'BH', 'ハッチ', 'ハッチング'], create: () => new HatchTool(useEditorStore.getState().hatchDefaults) },
  { kind: 'tool', name: 'DIMLINEAR', label: '水平・垂直寸法', aliases: ['DLI', '水平寸法', '垂直寸法'], create: () => new DimLinearTool() },
  { kind: 'tool', name: 'DIMANGULAR', label: '角度寸法', aliases: ['DAN', '角度寸法'], create: () => new DimAngularTool() },
  { kind: 'tool', name: 'DIMRADIUS', label: '半径寸法', aliases: ['DRA', '半径寸法'], create: () => new DimRadialTool(false) },
  { kind: 'tool', name: 'DIMDIAMETER', label: '直径寸法', aliases: ['DDI', '直径寸法'], create: () => new DimRadialTool(true) },
  { kind: 'action', name: 'ERASE', label: '削除', aliases: ['E', 'DEL', '削除'], action: 'erase' },
  { kind: 'action', name: 'UNDO', label: '元に戻す', aliases: ['U', '戻る'], action: 'undo' },
  { kind: 'action', name: 'REDO', label: 'やり直し', aliases: ['進む'], action: 'redo' },
  { kind: 'action', name: 'ZOOM', label: '全体表示', aliases: ['Z', 'ZE', '全体'], action: 'zoomExtents' },
  { kind: 'action', name: 'SAVE', label: '保存', aliases: ['QSAVE', '保存'], action: 'save' },
  { kind: 'action', name: 'OPEN', label: '開く', aliases: ['開く'], action: 'open' },
  { kind: 'action', name: 'NEW', label: '新規', aliases: ['新規'], action: 'new' },
  { kind: 'action', name: 'DXFIN', label: 'DXF読込', aliases: ['DXF読込'], action: 'dxfIn' },
  { kind: 'action', name: 'DXFOUT', label: 'DXF書出', aliases: ['DXF書出'], action: 'dxfOut' },
  { kind: 'action', name: 'IMPORT', label: '図面読込（DXF・DWG・JWW）', aliases: ['DWGIN', 'JWWIN', '読込', 'DWG読込', 'JWW読込'], action: 'cadIn' },
  { kind: 'action', name: 'DWGOUT', label: 'DWG書出（AutoCAD）', aliases: ['DWG書出'], action: 'dwgOut' },
  { kind: 'action', name: 'JWWOUT', label: 'JWW書出（Jw_cad）', aliases: ['JWW書出'], action: 'jwwOut' },
  { kind: 'action', name: 'PLOT', label: 'PDF出力', aliases: ['PRINT', 'PDF出力', '印刷'], action: 'pdfOut' },
  { kind: 'action', name: 'ESTIMATE', label: '見積・実行予算', aliases: ['MITSUMORI', '見積', '実行予算'], action: 'estimate' },
  { kind: 'action', name: '3D', label: '3D表示', aliases: ['VIEW3D', '3D表示'], action: 'view3d' },
  { kind: 'action', name: 'AI', label: 'AI作図', aliases: ['AI作図', 'AIDRAW'], action: 'ai' },
  { kind: 'action', name: 'PDFIN', label: 'PDF取込', aliases: ['PDFIMPORT', 'PDF取込'], action: 'pdfIn' },
];

const MAP = new Map<string, CommandDef>();
for (const d of DEFS) for (const k of [d.name, ...d.aliases]) MAP.set(k.toUpperCase(), d);

export const findCommand = (input: string): CommandDef | null => MAP.get(input.trim().toUpperCase()) ?? null;

export const listCommands = (): { name: string; label: string; aliases: string[] }[] =>
  DEFS.map(({ name, label, aliases }) => ({ name, label, aliases }));
