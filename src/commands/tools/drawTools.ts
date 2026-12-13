import type { Vec2 } from '../../geometry/vec';
import { add, angleOf, distance, fromPolar, sub, vecAlmostEqual } from '../../geometry/vec';
import { arcFrom3Points, signedDistanceToLine } from '../../geometry/measure';
import type { EntityDraft } from '../../model/types';
import type { Tool, ToolContext, ToolStep } from '../tool';
import { normalizeInput, parseNumber } from '../inputParser';

/** 直線（LINE）：連続してクリックした点を個別の線分で結ぶ。Enterで終了、Cで閉じる */
export class LineTool implements Tool {
  readonly id = 'line';
  readonly label = '直線';
  private pts: Vec2[] = [];
  prompt() {
    if (this.pts.length === 0) return '直線: 始点を指定';
    return this.pts.length >= 3 ? '直線: 次の点を指定 [C=閉じる / Enter=終了]' : '直線: 次の点を指定 [Enter=終了]';
  }
  base() { return this.pts[this.pts.length - 1] ?? null; }
  expectsValue() { return this.pts.length >= 3; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    const last = this.base();
    if (last) {
      if (vecAlmostEqual(last, p)) return 'invalid';
      ctx.addEntities([{ type: 'line', p1: last, p2: p }], '直線');
    }
    this.pts.push(p);
    return 'continue';
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    if (normalizeInput(text).toUpperCase() !== 'C') return 'invalid';
    ctx.addEntities([{ type: 'line', p1: this.pts[this.pts.length - 1], p2: this.pts[0] }], '直線');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    const b = this.base();
    return b ? [{ type: 'line', p1: b, p2: c }] : [];
  }
}

/** 連続線（PLINE）：1つの図形として頂点列を作る。Enterで確定、Cで閉じる */
export class PolylineTool implements Tool {
  readonly id = 'polyline';
  readonly label = '連続線';
  private pts: Vec2[] = [];
  prompt() {
    if (this.pts.length === 0) return '連続線: 始点を指定';
    return this.pts.length >= 3 ? '連続線: 次の点 [C=閉じる / Enter=確定]' : '連続線: 次の点 [Enter=確定]';
  }
  base() { return this.pts[this.pts.length - 1] ?? null; }
  expectsValue() { return this.pts.length >= 3; }
  onPoint(p: Vec2): ToolStep {
    const last = this.base();
    if (last && vecAlmostEqual(last, p)) return 'invalid';
    this.pts.push(p);
    return 'continue';
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    if (normalizeInput(text).toUpperCase() !== 'C') return 'invalid';
    ctx.addEntities([{ type: 'polyline', points: this.pts, closed: true, shape: 'polyline' }], '連続線');
    return 'done';
  }
  onEnter(ctx: ToolContext): ToolStep {
    if (this.pts.length >= 2) ctx.addEntities([{ type: 'polyline', points: this.pts, closed: false, shape: 'polyline' }], '連続線');
    return 'done';
  }
  preview(c: Vec2): EntityDraft[] {
    if (this.pts.length === 0) return [];
    return [{ type: 'polyline', points: [...this.pts, c], closed: false }];
  }
}

const rectPoints = (a: Vec2, b: Vec2): Vec2[] => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];

/** 長方形（RECTANG）：対角の2点。2点目は @幅,高さ でも指定可 */
export class RectTool implements Tool {
  readonly id = 'rect';
  readonly label = '長方形';
  private first: Vec2 | null = null;
  prompt() { return this.first ? '長方形: 対角の点を指定（例 @2000,1000）' : '長方形: 1点目を指定'; }
  base() { return this.first; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (!this.first) { this.first = p; return 'continue'; }
    if (Math.abs(p.x - this.first.x) < 1e-9 || Math.abs(p.y - this.first.y) < 1e-9) return 'invalid';
    ctx.addEntities([{ type: 'polyline', points: rectPoints(this.first, p), closed: true, shape: 'rectangle' }], '長方形');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    return this.first ? [{ type: 'polyline', points: rectPoints(this.first, c), closed: true }] : [];
  }
}

/** 円（CIRCLE）：中心と半径（点または数値） */
export class CircleTool implements Tool {
  readonly id = 'circle';
  readonly label = '円';
  private center: Vec2 | null = null;
  prompt() { return this.center ? '円: 半径を入力 または 円周上の点を指定' : '円: 中心点を指定'; }
  base() { return this.center; }
  expectsValue() { return !!this.center; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (!this.center) { this.center = p; return 'continue'; }
    return this.create(distance(this.center, p), ctx);
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    const r = parseNumber(text);
    return r === null ? 'invalid' : this.create(r, ctx);
  }
  private create(r: number, ctx: ToolContext): ToolStep {
    if (!(r > 0) || !this.center) return 'invalid';
    ctx.addEntities([{ type: 'circle', center: this.center, radius: r }], '円');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    if (!this.center) return [];
    const r = distance(this.center, c);
    return r > 0 ? [{ type: 'circle', center: this.center, radius: r }, { type: 'line', p1: this.center, p2: c }] : [];
  }
}

/** 円弧（ARC）：始点・通過点・終点の3点 */
export class ArcTool implements Tool {
  readonly id = 'arc';
  readonly label = '円弧';
  private pts: Vec2[] = [];
  prompt() { return ['円弧: 始点を指定', '円弧: 通過点を指定', '円弧: 終点を指定'][this.pts.length]; }
  base() { return this.pts[this.pts.length - 1] ?? null; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.pts.some((q) => vecAlmostEqual(q, p))) return 'invalid';
    if (this.pts.length < 2) { this.pts.push(p); return 'continue'; }
    const arc = arcFrom3Points(this.pts[0], this.pts[1], p);
    if (!arc) { ctx.message('3点が一直線上にあるため円弧を作れません'); return 'invalid'; }
    ctx.addEntities([{ type: 'arc', ...arc }], '円弧');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    if (this.pts.length === 1) return [{ type: 'line', p1: this.pts[0], p2: c }];
    if (this.pts.length === 2) {
      const arc = arcFrom3Points(this.pts[0], this.pts[1], c);
      return arc ? [{ type: 'arc', ...arc }] : [{ type: 'line', p1: this.pts[0], p2: c }];
    }
    return [];
  }
}

export const regularPolygon = (center: Vec2, radius: number, sides: number, startAngle: number): Vec2[] =>
  Array.from({ length: sides }, (_, i) => add(center, fromPolar(radius, startAngle + (2 * Math.PI * i) / sides)));

/** 多角形（POLYGON）：辺の数 → 中心 → 頂点（内接）。半径は数値でも可 */
export class PolygonTool implements Tool {
  readonly id = 'polygon';
  readonly label = '多角形';
  private sides: number | null = null;
  private center: Vec2 | null = null;
  constructor(private defaultSides = 6) {}
  prompt() {
    if (this.sides === null) return `多角形: 辺の数を入力 (3〜64) <${this.defaultSides}>`;
    if (!this.center) return `多角形(${this.sides}角形): 中心点を指定`;
    return '多角形: 頂点を指定 または 半径を入力';
  }
  base() { return this.center; }
  expectsValue() { return this.sides === null || !!this.center; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.sides === null) this.sides = this.defaultSides;
    if (!this.center) { this.center = p; return 'continue'; }
    const r = distance(this.center, p);
    if (!(r > 0)) return 'invalid';
    return this.create(r, angleOf(sub(p, this.center)), ctx);
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    const n = parseNumber(text);
    if (n === null) return 'invalid';
    if (this.sides === null) {
      if (!Number.isInteger(n) || n < 3 || n > 64) { ctx.message('辺の数は3〜64の整数で入力してください'); return 'invalid'; }
      this.sides = n;
      return 'continue';
    }
    if (!(n > 0)) return 'invalid';
    return this.create(n, Math.PI / 2, ctx);
  }
  private create(r: number, a: number, ctx: ToolContext): ToolStep {
    ctx.addEntities([{ type: 'polyline', points: regularPolygon(this.center!, r, this.sides!, a), closed: true, shape: 'polygon' }], '多角形');
    return 'done';
  }
  onEnter(): ToolStep {
    if (this.sides === null) { this.sides = this.defaultSides; return 'continue'; }
    return 'done';
  }
  preview(c: Vec2): EntityDraft[] {
    if (!this.center || this.sides === null) return [];
    const r = distance(this.center, c);
    return r > 0 ? [{ type: 'polyline', points: regularPolygon(this.center, r, this.sides, angleOf(sub(c, this.center))), closed: true }] : [];
  }
}

/** 文字（TEXT）：基準点 → 文字列。高さ = 用紙上の文字高さ × 縮尺 */
export class TextTool implements Tool {
  readonly id = 'text';
  readonly label = '文字';
  private pos: Vec2 | null = null;
  prompt() { return this.pos ? '文字: 文字列を入力して Enter' : '文字: 基準点（左下）を指定'; }
  base() { return null; }
  expectsValue() { return !!this.pos; }
  allowsSpaces() { return !!this.pos; }
  onPoint(p: Vec2): ToolStep {
    if (this.pos) return 'invalid';
    this.pos = p;
    return 'continue';
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    if (!this.pos || text.trim() === '') return 'invalid';
    const s = ctx.settings();
    ctx.addEntities([{ type: 'text', position: this.pos, text, height: s.textPaperHeight * s.scale, rotation: 0 }], '文字');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2, ctx: ToolContext): EntityDraft[] {
    const s = ctx.settings();
    return [{ type: 'text', position: this.pos ?? c, text: this.pos ? '（文字列を入力）' : 'Aa', height: s.textPaperHeight * s.scale, rotation: 0 }];
  }
}

/** 寸法（DIM）：測定する2点 → 寸法線の位置（点または距離） */
export class DimensionTool implements Tool {
  readonly id = 'dimension';
  readonly label = '寸法';
  private pts: Vec2[] = [];
  prompt() {
    return ['寸法: 1点目を指定', '寸法: 2点目を指定', '寸法: 寸法線の位置を指定 または 離れ（mm）を入力'][this.pts.length];
  }
  base() { return this.pts[this.pts.length - 1] ?? null; }
  expectsValue() { return this.pts.length === 2; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.pts.length < 2) {
      if (this.pts.length === 1 && vecAlmostEqual(this.pts[0], p)) return 'invalid';
      this.pts.push(p);
      return 'continue';
    }
    return this.create(signedDistanceToLine(p, this.pts[0], this.pts[1]), ctx);
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    const n = parseNumber(text);
    return n === null ? 'invalid' : this.create(n, ctx);
  }
  private create(offset: number, ctx: ToolContext): ToolStep {
    ctx.addEntities([{ type: 'dimension', p1: this.pts[0], p2: this.pts[1], offset }], '寸法');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    if (this.pts.length === 1) return [{ type: 'line', p1: this.pts[0], p2: c }];
    if (this.pts.length === 2) return [{ type: 'dimension', p1: this.pts[0], p2: this.pts[1], offset: signedDistanceToLine(c, this.pts[0], this.pts[1]) }];
    return [];
  }
}
