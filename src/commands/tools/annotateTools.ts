import type { Vec2 } from '../../geometry/vec';
import { angleInArc, angleOf, distance, sub, vecAlmostEqual } from '../../geometry/vec';
import { closedBoundaryOf, moveGrip, pointInBoundary } from '../../model/entityGeometry';
import { entityArea } from '../../quantity/area';
import type { Entity, EntityDraft, HatchPattern } from '../../model/types';
import type { Tool, ToolContext, ToolStep } from '../tool';
import { normalizeInput } from '../inputParser';

export interface HatchOptions {
  pattern: HatchPattern;
  /** 用紙上の間隔(mm) */
  spacing: number;
  /** 角度（ラジアン） */
  angle: number;
}

/** ハッチング（HATCH）：閉じた図形の内側をクリック（繰り返し）。選択済みの閉じた図形があれば Enter で一括 */
export class HatchTool implements Tool {
  readonly id = 'hatch';
  readonly label = 'ハッチング';
  constructor(private opts: HatchOptions) {}
  prompt() { return 'ハッチング: 閉じた図形の内側をクリック [Enter=選択中の閉じた図形に一括 / 終了]'; }
  base() { return null; }
  snaps() { return false; }
  private draftFor(e: Entity): EntityDraft | null {
    const boundary = closedBoundaryOf(e);
    if (!boundary || e.type === 'hatch') return null;
    return { type: 'hatch', boundary, pattern: this.opts.pattern, spacing: this.opts.spacing, angle: this.opts.angle };
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    // クリック点を含む閉じた図形のうち、面積が最小のもの（内側の図形を優先）
    const cands = ctx.visibleEntities().filter((e) => e.type !== 'hatch' && closedBoundaryOf(e) && pointInBoundary(p, closedBoundaryOf(e)!));
    cands.sort((a, b) => (entityArea(a) ?? 0) - (entityArea(b) ?? 0));
    const target = cands[0];
    if (!target) { ctx.message('閉じた図形（長方形・多角形・閉じた連続線・円）の内側をクリックしてください'); return 'invalid'; }
    ctx.addEntities([this.draftFor(target)!], 'ハッチング');
    return 'continue';
  }
  onEnter(ctx: ToolContext): ToolStep {
    const drafts = ctx.getEntities(ctx.getSelection()).map((e) => this.draftFor(e)).filter((d): d is EntityDraft => !!d);
    if (drafts.length > 0) {
      ctx.addEntities(drafts, 'ハッチング');
      ctx.message(`${drafts.length} 個の図形にハッチングしました`);
    }
    return 'done';
  }
  preview(): EntityDraft[] { return []; }
}

type LinearOrientation = 'horizontal' | 'vertical';

/** 水平・垂直寸法の向きを位置点から自動判定 */
export const autoOrientation = (p1: Vec2, p2: Vec2, loc: Vec2): LinearOrientation => {
  const inX = loc.x >= Math.min(p1.x, p2.x) && loc.x <= Math.max(p1.x, p2.x);
  const inY = loc.y >= Math.min(p1.y, p2.y) && loc.y <= Math.max(p1.y, p2.y);
  if (inX && !inY) return 'horizontal';
  if (inY && !inX) return 'vertical';
  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  return Math.abs(loc.y - mid.y) >= Math.abs(loc.x - mid.x) ? 'horizontal' : 'vertical';
};

/** 長さ寸法（DIMLINEAR）：2点 → 位置。水平/垂直は自動（H/V で固定） */
export class DimLinearTool implements Tool {
  readonly id = 'dimlinear';
  readonly label = '水平・垂直寸法';
  private pts: Vec2[] = [];
  private forced: LinearOrientation | null = null;
  prompt() {
    if (this.pts.length === 0) return '水平・垂直寸法: 1点目を指定';
    if (this.pts.length === 1) return '水平・垂直寸法: 2点目を指定';
    return `水平・垂直寸法: 寸法線の位置を指定 [H=水平 / V=垂直]${this.forced ? `（${this.forced === 'horizontal' ? '水平' : '垂直'}固定）` : ''}`;
  }
  base() { return this.pts[this.pts.length - 1] ?? null; }
  expectsValue() { return this.pts.length === 2; }
  onValue(text: string): ToolStep {
    const t = normalizeInput(text).toUpperCase();
    if (t === 'H') { this.forced = 'horizontal'; return 'continue'; }
    if (t === 'V') { this.forced = 'vertical'; return 'continue'; }
    return 'invalid';
  }
  private draft(loc: Vec2): EntityDraft {
    const [p1, p2] = this.pts;
    const o = this.forced ?? autoOrientation(p1, p2, loc);
    return { type: 'dimension', p1, p2, orientation: o, offset: o === 'horizontal' ? loc.y - p1.y : loc.x - p1.x };
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.pts.length < 2) {
      if (this.pts.length === 1 && vecAlmostEqual(this.pts[0], p)) return 'invalid';
      this.pts.push(p);
      return 'continue';
    }
    ctx.addEntities([this.draft(p)], '寸法');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    if (this.pts.length === 1) return [{ type: 'line', p1: this.pts[0], p2: c }];
    if (this.pts.length === 2) return [this.draft(c)];
    return [];
  }
}

/** 角度寸法（DIMANGULAR）：頂点 → 1本目の方向の点 → 2本目の方向の点 → 円弧の位置 */
export class DimAngularTool implements Tool {
  readonly id = 'dimangular';
  readonly label = '角度寸法';
  private pts: Vec2[] = [];
  prompt() {
    return ['角度寸法: 頂点を指定', '角度寸法: 1本目の線上の点を指定', '角度寸法: 2本目の線上の点を指定', '角度寸法: 円弧の位置を指定'][this.pts.length];
  }
  base() { return this.pts[0] ?? null; }
  static draftFor(center: Vec2, a: Vec2, b: Vec2, loc: Vec2): EntityDraft {
    const a1 = angleOf(sub(a, center));
    const a2 = angleOf(sub(b, center));
    const al = angleOf(sub(loc, center));
    const [s, e] = angleInArc(al, a1, a2) ? [a1, a2] : [a2, a1];
    return { type: 'angularDim', center, startAngle: s, endAngle: e, radius: Math.max(distance(center, loc), 1e-6) };
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.pts.some((q) => vecAlmostEqual(q, p))) return 'invalid';
    if (this.pts.length < 3) { this.pts.push(p); return 'continue'; }
    ctx.addEntities([DimAngularTool.draftFor(this.pts[0], this.pts[1], this.pts[2], p)], '角度寸法');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    if (this.pts.length === 1 || this.pts.length === 2) return [{ type: 'line', p1: this.pts[0], p2: c }, ...(this.pts[1] ? [{ type: 'line' as const, p1: this.pts[0], p2: this.pts[1] }] : [])];
    if (this.pts.length === 3 && distance(c, this.pts[0]) > 1e-9) return [DimAngularTool.draftFor(this.pts[0], this.pts[1], this.pts[2], c)];
    return [];
  }
}

/** 半径寸法（DIMRADIUS）/ 直径寸法（DIMDIAMETER）：円・円弧をクリック → 寸法の向き */
export class DimRadialTool implements Tool {
  readonly id: string;
  readonly label: string;
  private target: Entity | null = null;
  constructor(private diameter: boolean) {
    this.id = diameter ? 'dimdiameter' : 'dimradius';
    this.label = diameter ? '直径寸法' : '半径寸法';
  }
  prompt() { return this.target ? `${this.label}: 寸法の位置を指定` : `${this.label}: 円または円弧をクリック`; }
  base() { return null; }
  snaps() { return !!this.target; }
  private draft(c: Vec2): EntityDraft | null {
    const t = this.target;
    if (!t || (t.type !== 'circle' && t.type !== 'arc')) return null;
    return { type: 'radialDim', center: t.center, radius: t.radius, angle: angleOf(sub(c, t.center)), diameter: this.diameter };
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (!this.target) {
      const hit = ctx.pickEntity(p, (e) => e.type === 'circle' || e.type === 'arc');
      if (!hit) { ctx.message('円または円弧をクリックしてください'); return 'invalid'; }
      this.target = hit;
      return 'continue';
    }
    ctx.addEntities([this.draft(p)!], this.label);
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    const d = this.draft(c);
    return d ? [d] : [];
  }
}

/** グリップ編集：選択図形のグリップをクリック → 移動先をクリック */
export class GripEditTool implements Tool {
  readonly id = 'grip';
  readonly label = 'グリップ編集';
  constructor(private entity: Entity, private index: number, private from: Vec2) {}
  prompt() { return 'グリップ編集: 移動先を指定（Esc=取消）'; }
  base() { return this.from; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    ctx.replaceEntities([moveGrip(this.entity, this.index, p)], 'グリップ編集');
    return 'done';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(c: Vec2): EntityDraft[] {
    return [moveGrip(this.entity, this.index, c), { type: 'line', p1: this.from, p2: c }];
  }
}
