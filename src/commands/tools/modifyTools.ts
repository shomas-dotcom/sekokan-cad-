import type { Vec2 } from '../../geometry/vec';
import { angleOf, degToRad, distance, sub } from '../../geometry/vec';
import { offsetPolyline } from '../../geometry/offset';
import { signedDistanceToLine } from '../../geometry/measure';
import { extendCurve, trimCurve } from '../../geometry/curve';
import { curveToDraft, entityToCurve, polylineSegments, rotateEntity, toPrimitives } from '../../model/entityGeometry';
import type { Entity, EntityDraft } from '../../model/types';
import type { Tool, ToolContext, ToolStep } from '../tool';
import { parseNumber } from '../inputParser';

/** 回転（ROTATE）：対象選択 → 基点 → 回転角（度、数値 or 点） */
export class RotateTool implements Tool {
  readonly id = 'rotate';
  readonly label = '回転';
  private stage: 'select' | 'base' | 'angle';
  private basePt: Vec2 | null = null;
  constructor(hasSelection: boolean) {
    this.stage = hasSelection ? 'base' : 'select';
  }
  prompt() {
    if (this.stage === 'select') return '回転: オブジェクトを選択して Enter';
    if (this.stage === 'base') return '回転: 基点を指定';
    return '回転: 回転角度（度、反時計回り）を入力 または 点を指定';
  }
  base() { return this.stage === 'angle' ? this.basePt : null; }
  selecting() { return this.stage === 'select'; }
  expectsValue() { return this.stage === 'angle'; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.stage === 'select') return 'invalid';
    if (this.stage === 'base') { this.basePt = p; this.stage = 'angle'; return 'continue'; }
    if (distance(p, this.basePt!) < 1e-9) return 'invalid';
    return this.apply(angleOf(sub(p, this.basePt!)), ctx);
  }
  onValue(text: string, ctx: ToolContext): ToolStep {
    const n = parseNumber(text);
    return n === null ? 'invalid' : this.apply(degToRad(n), ctx);
  }
  private apply(angle: number, ctx: ToolContext): ToolStep {
    const ents = ctx.getEntities(ctx.getSelection()).map((e) => rotateEntity(e, this.basePt!, angle));
    ctx.replaceEntities(ents, '回転');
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
  preview(c: Vec2, ctx: ToolContext): EntityDraft[] {
    if (this.stage !== 'angle' || !this.basePt || distance(c, this.basePt) < 1e-9) return [];
    const a = angleOf(sub(c, this.basePt));
    return [...ctx.getEntities(ctx.getSelection()).map((e) => rotateEntity(e, this.basePt!, a)), { type: 'line', p1: this.basePt, p2: c }];
  }
}

const offsetable = (e: Entity) => e.type === 'line' || e.type === 'polyline' || e.type === 'circle' || e.type === 'arc';

/** 指定側へ距離 d だけオフセットした図形。作れなければ null */
export const offsetEntity = (e: Entity, d: number, side: Vec2): EntityDraft | null => {
  switch (e.type) {
    case 'line': {
      const s = Math.sign(signedDistanceToLine(side, e.p1, e.p2)) || 1;
      const [p1, p2] = offsetPolyline([e.p1, e.p2], false, d * s);
      return { type: 'line', p1, p2 };
    }
    case 'polyline': {
      // クリック側に最も近い辺を基準に左右を決める
      const segs = polylineSegments(e.points, e.closed);
      let best = segs[0];
      let bestD = Infinity;
      for (const sg of segs) {
        const ab = sub(sg[1], sg[0]);
        const t = Math.max(0, Math.min(1, ((side.x - sg[0].x) * ab.x + (side.y - sg[0].y) * ab.y) / (ab.x * ab.x + ab.y * ab.y || 1)));
        const dd = distance(side, { x: sg[0].x + ab.x * t, y: sg[0].y + ab.y * t });
        if (dd < bestD) { bestD = dd; best = sg; }
      }
      const s = Math.sign(signedDistanceToLine(side, best[0], best[1])) || 1;
      return { type: 'polyline', points: offsetPolyline(e.points, e.closed, d * s), closed: e.closed, shape: e.shape };
    }
    case 'circle':
    case 'arc': {
      const r = distance(side, e.center) < e.radius ? e.radius - d : e.radius + d;
      if (r <= 0) return null;
      return { ...e, radius: r } as EntityDraft;
    }
    default:
      return null;
  }
};

/** オフセット（OFFSET）：距離 → 図形をクリック → オフセットする側をクリック（繰り返し） */
export class OffsetTool implements Tool {
  readonly id = 'offset';
  readonly label = 'オフセット';
  /** 前回の距離（次回の既定値） */
  static remembered: number | null = null;
  private dist: number | null = null;
  private target: Entity | null = null;
  private lastDistance: number | null = OffsetTool.remembered;
  prompt() {
    if (this.dist === null) return `オフセット: 距離(mm)を入力${this.lastDistance ? ` <${this.lastDistance}>` : ''}`;
    if (!this.target) return `オフセット(${this.dist}mm): 図形を選択 [Enter=終了]`;
    return 'オフセット: オフセットする側の点を指定';
  }
  base() { return null; }
  snaps() { return false; }
  expectsValue() { return this.dist === null; }
  onValue(text: string): ToolStep {
    const n = parseNumber(text);
    if (n === null || n <= 0) return 'invalid';
    this.dist = n;
    OffsetTool.remembered = n;
    return 'continue';
  }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.dist === null) return 'invalid';
    if (!this.target) {
      const hit = ctx.pickEntity(p, offsetable);
      if (!hit) { ctx.message('オフセットできる図形（直線・連続線・円・円弧）をクリックしてください'); return 'invalid'; }
      this.target = hit;
      ctx.setSelection([hit.id]);
      return 'continue';
    }
    const d = offsetEntity(this.target, this.dist, p);
    if (!d) { ctx.message('その距離ではオフセットできません'); return 'invalid'; }
    ctx.addEntities([{ ...d, layerId: this.target.layerId }], 'オフセット');
    this.target = null;
    ctx.setSelection([]);
    return 'continue';
  }
  onEnter(): ToolStep {
    if (this.dist === null && this.lastDistance) { this.dist = this.lastDistance; return 'continue'; }
    return 'done';
  }
  preview(c: Vec2): EntityDraft[] {
    if (!this.target || this.dist === null) return [];
    const d = offsetEntity(this.target, this.dist, c);
    return d ? [d] : [];
  }
}

const curveable = (e: Entity) => e.type === 'line' || e.type === 'polyline' || e.type === 'circle' || e.type === 'arc';

/** 他の図形すべてを切り取りエッジ/境界とする（AutoCAD のクイックモード相当） */
const cuttersFor = (target: Entity, ctx: ToolContext) =>
  ctx.visibleEntities().filter((e) => e.id !== target.id).flatMap(toPrimitives);

/** トリム（TRIM）：切り取る部分をクリック（繰り返し）。他の図形との交点で切る */
export class TrimTool implements Tool {
  readonly id = 'trim';
  readonly label = 'トリム';
  prompt() { return 'トリム: 切り取る部分をクリック [Enter=終了]'; }
  base() { return null; }
  snaps() { return false; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    const target = ctx.pickEntity(p, curveable);
    if (!target) { ctx.message('トリムできる図形（直線・連続線・円・円弧）をクリックしてください'); return 'invalid'; }
    const curve = entityToCurve(target)!;
    const res = trimCurve(curve, cuttersFor(target, ctx), p);
    if (!res) { ctx.message('交差する図形がないためトリムできません'); return 'invalid'; }
    ctx.replaceWithDrafts([target.id], res.map((c) => ({ ...curveToDraft(c, target), layerId: target.layerId })), 'トリム');
    return 'continue';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(): EntityDraft[] { return []; }
}

/** 延長（EXTEND）：延長する端の近くをクリック（繰り返し）。延長方向で最初に交わる図形まで伸ばす */
export class ExtendTool implements Tool {
  readonly id = 'extend';
  readonly label = '延長';
  prompt() { return '延長: 延長する端の近くをクリック [Enter=終了]'; }
  base() { return null; }
  snaps() { return false; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    const target = ctx.pickEntity(p, (e) => e.type === 'line' || e.type === 'arc' || (e.type === 'polyline' && !e.closed));
    if (!target) { ctx.message('延長できる図形（直線・開いた連続線・円弧）をクリックしてください'); return 'invalid'; }
    const res = extendCurve(entityToCurve(target)!, cuttersFor(target, ctx), p);
    if (!res) { ctx.message('延長方向に交わる図形がありません'); return 'invalid'; }
    const d = curveToDraft(res, target);
    ctx.replaceEntities([{ ...target, ...d, id: target.id, layerId: target.layerId } as Entity], '延長');
    return 'continue';
  }
  onEnter(): ToolStep { return 'done'; }
  preview(): EntityDraft[] { return []; }
}
