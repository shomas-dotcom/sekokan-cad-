import type { Vec2 } from '../../geometry/vec';
import { distance, vecAlmostEqual } from '../../geometry/vec';
import { scaleEntity } from '../../model/entityGeometry';
import type { EntityDraft, Underlay } from '../../model/types';
import type { Tool, ToolContext, ToolStep } from '../tool';
import { normalizeInput, parseNumber } from '../inputParser';

/** 尺度変更（SCALE）：対象選択 → 基点 → 倍率 または R（参照：現在の長さ→新しい長さ） */
export class ScaleTool implements Tool {
  readonly id = 'scale';
  readonly label = '尺度変更';
  private stage: 'select' | 'base' | 'factor' | 'ref1' | 'ref2' | 'newLength';
  private basePt: Vec2 | null = null;
  private ref1: Vec2 | null = null;
  private refLen = 0;
  constructor(hasSelection: boolean) { this.stage = hasSelection ? 'base' : 'select'; }
  prompt() {
    switch (this.stage) {
      case 'select': return '尺度変更: オブジェクトを選択して Enter';
      case 'base': return '尺度変更: 基点を指定';
      case 'factor': return '尺度変更: 倍率を入力 [R=参照（実際の長さに合わせる）]';
      case 'ref1': return '尺度変更（参照）: 長さを測る1点目を指定';
      case 'ref2': return '尺度変更（参照）: 2点目を指定 または 現在の長さを入力';
      case 'newLength': return `尺度変更（参照）: 新しい長さ(mm)を入力（現在 ${Math.round(this.refLen * 1000) / 1000}mm）`;
    }
  }
  base() { return this.stage === 'factor' ? this.basePt : this.stage === 'ref2' ? this.ref1 : null; }
  selecting() { return this.stage === 'select'; }
  expectsValue() { return this.stage === 'factor' || this.stage === 'ref2' || this.stage === 'newLength'; }
  onValue(text: string, ctx: ToolContext): ToolStep {
    if (this.stage === 'factor' && normalizeInput(text).toUpperCase() === 'R') { this.stage = 'ref1'; return 'continue'; }
    const n = parseNumber(text);
    if (n === null || n <= 0) return 'invalid';
    if (this.stage === 'factor') return this.apply(n, ctx);
    if (this.stage === 'ref2') { this.refLen = n; this.stage = 'newLength'; return 'continue'; }
    if (this.stage === 'newLength') return this.apply(n / this.refLen, ctx);
    return 'invalid';
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    switch (this.stage) {
      case 'base': this.basePt = p; this.stage = 'factor'; return 'continue';
      case 'factor': {
        const d = distance(p, this.basePt!);
        return d > 0 ? this.apply(d / 1000, ctx) : 'invalid';
      }
      case 'ref1': this.ref1 = p; this.stage = 'ref2'; return 'continue';
      case 'ref2': {
        if (vecAlmostEqual(p, this.ref1!)) return 'invalid';
        this.refLen = distance(p, this.ref1!);
        this.stage = 'newLength';
        return 'continue';
      }
      default: return 'invalid';
    }
  }
  private apply(f: number, ctx: ToolContext): ToolStep {
    ctx.replaceEntities(ctx.getEntities(ctx.getSelection()).map((e) => scaleEntity(e, this.basePt!, f)), '尺度変更');
    ctx.message(`倍率 ${Math.round(f * 1e6) / 1e6} で尺度変更しました`);
    return 'done';
  }
  onEnter(ctx: ToolContext): ToolStep {
    if (this.stage === 'select') {
      if (ctx.getSelection().length === 0) { ctx.message('オブジェクトが選択されていません'); return 'done'; }
      this.stage = 'base';
      return 'continue';
    }
    return 'done';
  }
  preview(c: Vec2): EntityDraft[] {
    if (this.stage === 'ref2' && this.ref1) return [{ type: 'line', p1: this.ref1, p2: c }];
    return [];
  }
}

const underlayAt = (list: Underlay[], p: Vec2): Underlay | null =>
  [...list].reverse().find((u) => u.visible && p.x >= u.x && p.x <= u.x + u.width && p.y >= u.y && p.y <= u.y + u.height) ?? null;

export interface UnderlayContext {
  underlays(): Underlay[];
  updateUnderlay(id: string, patch: Partial<Underlay>, label: string): void;
}

/** 下図の縮尺合わせ：下図上の2点 → 実際の長さ(mm)。1点目を中心に下図を拡大縮小 */
export class UnderlayScaleTool implements Tool {
  readonly id = 'underlayscale';
  readonly label = '下図縮尺合わせ';
  private pts: Vec2[] = [];
  private target: Underlay | null = null;
  constructor(private uc: UnderlayContext) {}
  prompt() {
    if (this.pts.length === 0) return '下図縮尺合わせ: 長さが分かっている区間の1点目を下図上で指定';
    if (this.pts.length === 1) return '下図縮尺合わせ: 2点目を指定';
    return `下図縮尺合わせ: その区間の実際の長さ(mm)を入力（現在 ${Math.round(distance(this.pts[0], this.pts[1]))}mm）`;
  }
  base() { return this.pts[0] ?? null; }
  expectsValue() { return this.pts.length === 2; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.pts.length === 0) {
      this.target = underlayAt(this.uc.underlays(), p);
      if (!this.target) { ctx.message('下図の上をクリックしてください'); return 'invalid'; }
    }
    if (this.pts.length >= 2) return 'invalid';
    if (this.pts.length === 1 && vecAlmostEqual(this.pts[0], p)) return 'invalid';
    this.pts.push(p);
    return 'continue';
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    const n = parseNumber(text);
    if (n === null || n <= 0 || !this.target) return 'invalid';
    const f = n / distance(this.pts[0], this.pts[1]);
    const a = this.pts[0];
    const u = this.target;
    this.uc.updateUnderlay(u.id, { x: a.x + (u.x - a.x) * f, y: a.y + (u.y - a.y) * f, width: u.width * f, height: u.height * f }, '下図縮尺合わせ');
    ctx.message(`下図を ${Math.round(f * 1e6) / 1e6} 倍にしました`);
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    return this.pts.length === 1 ? [{ type: 'line', p1: this.pts[0], p2: c }] : this.pts.length === 2 ? [{ type: 'line', p1: this.pts[0], p2: this.pts[1] }] : [];
  }
}

/** 下図の移動：下図上の基点 → 目的点 */
export class UnderlayMoveTool implements Tool {
  readonly id = 'underlaymove';
  readonly label = '下図移動';
  private from: Vec2 | null = null;
  private target: Underlay | null = null;
  constructor(private uc: UnderlayContext) {}
  prompt() { return this.from ? '下図移動: 目的点を指定' : '下図移動: 下図上の基点を指定'; }
  base() { return this.from; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (!this.from) {
      this.target = underlayAt(this.uc.underlays(), p);
      if (!this.target) { ctx.message('下図の上をクリックしてください'); return 'invalid'; }
      this.from = p;
      return 'continue';
    }
    const u = this.target!;
    this.uc.updateUnderlay(u.id, { x: u.x + p.x - this.from.x, y: u.y + p.y - this.from.y }, '下図移動');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] { return this.from ? [{ type: 'line', p1: this.from, p2: c }] : []; }
}
