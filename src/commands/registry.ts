import type { Tool } from './tool';
import { ArcTool, CircleTool, DimensionTool, LineTool, PolygonTool, PolylineTool, RectTool, TextTool } from './tools/drawTools';
import { CopyTool, MoveTool } from './tools/editTools';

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
  action: 'undo' | 'redo' | 'zoomExtents' | 'erase' | 'save' | 'open' | 'new';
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
  { kind: 'action', name: 'ERASE', label: '削除', aliases: ['E', 'DEL', '削除'], action: 'erase' },
  { kind: 'action', name: 'UNDO', label: '元に戻す', aliases: ['U', '戻る'], action: 'undo' },
  { kind: 'action', name: 'REDO', label: 'やり直し', aliases: ['進む'], action: 'redo' },
  { kind: 'action', name: 'ZOOM', label: '全体表示', aliases: ['Z', 'ZE', '全体'], action: 'zoomExtents' },
  { kind: 'action', name: 'SAVE', label: '保存', aliases: ['QSAVE', '保存'], action: 'save' },
  { kind: 'action', name: 'OPEN', label: '開く', aliases: ['開く'], action: 'open' },
  { kind: 'action', name: 'NEW', label: '新規', aliases: ['新規'], action: 'new' },
];

const MAP = new Map<string, CommandDef>();
for (const d of DEFS) for (const k of [d.name, ...d.aliases]) MAP.set(k.toUpperCase(), d);

export const findCommand = (input: string): CommandDef | null => MAP.get(input.trim().toUpperCase()) ?? null;

export const listCommands = (): { name: string; label: string; aliases: string[] }[] =>
  DEFS.map(({ name, label, aliases }) => ({ name, label, aliases }));
