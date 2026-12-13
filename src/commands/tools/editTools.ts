import type { Vec2 } from '../../geometry/vec';
import { sub } from '../../geometry/vec';
import { translateEntity } from '../../model/entityGeometry';
import type { EntityDraft } from '../../model/types';
import type { Tool, ToolContext, ToolStep } from '../tool';

/** 対象選択 → 基点 → 目的点 の共通処理（移動・複写） */
abstract class TransformTool implements Tool {
  abstract readonly id: string;
  abstract readonly label: string;
  protected stage: 'select' | 'base' | 'target';
  protected basePt: Vec2 | null = null;
  constructor(hasSelection: boolean) {
    this.stage = hasSelection ? 'base' : 'select';
  }
  prompt() {
    if (this.stage === 'select') return `${this.label}: オブジェクトを選択して Enter`;
    if (this.stage === 'base') return `${this.label}: 基点を指定`;
    return `${this.label}: 目的点を指定（例 @1000,0）`;
  }
  base() { return this.stage === 'target' ? this.basePt : null; }
  selecting() { return this.stage === 'select'; }
  onPoint(p: Vec2, ctx: ToolContext): ToolStep {
    if (this.stage === 'select') return 'invalid';
    if (this.stage === 'base') { this.basePt = p; this.stage = 'target'; return 'continue'; }
    return this.apply(sub(p, this.basePt!), ctx);
  }
  protected abstract apply(delta: Vec2, ctx: ToolContext): ToolStep;
  onEnter(ctx: ToolContext): ToolStep {
    if (this.stage === 'select') {
      if (ctx.getSelection().length === 0) { ctx.message('オブジェクトが選択されていません'); return 'done'; }
      this.stage = 'base';
      return 'continue';
    }
    return 'done';
  }
  preview(c: Vec2, ctx: ToolContext): EntityDraft[] {
    if (this.stage !== 'target' || !this.basePt) return [];
    const d = sub(c, this.basePt);
    return [
      ...ctx.getEntities(ctx.getSelection()).map((e) => translateEntity(e, d)),
      { type: 'line', p1: this.basePt, p2: c },
    ];
  }
}

export class MoveTool extends TransformTool {
  readonly id = 'move';
  readonly label = '移動';
  protected apply(delta: Vec2, ctx: ToolContext): ToolStep {
    ctx.translateEntities(ctx.getSelection(), delta, '移動');
    return 'done';
  }
}

/** 複写：目的点を続けて指定すると複数複写。Enterで終了 */
export class CopyTool extends TransformTool {
  readonly id = 'copy';
  readonly label = '複写';
  protected apply(delta: Vec2, ctx: ToolContext): ToolStep {
    ctx.copyEntities(ctx.getSelection(), delta, '複写');
    return 'continue';
  }
  prompt() {
    return this.stage === 'target' ? '複写: 目的点を指定（Enter=終了）' : super.prompt();
  }
}

/** 削除：選択済みなら即時、未選択なら選択してEnter */
export class EraseTool implements Tool {
  readonly id = 'erase';
  readonly label = '削除';
  prompt() { return '削除: オブジェクトを選択して Enter'; }
  base() { return null; }
  selecting() { return true; }
  onPoint(): ToolStep { return 'invalid'; }
  onEnter(ctx: ToolContext): ToolStep {
    const ids = ctx.getSelection();
    if (ids.length > 0) {
      ctx.deleteEntities(ids, '削除');
      ctx.message(`${ids.length} 個の図形を削除しました`);
    }
    return 'done';
  }
  preview(): EntityDraft[] { return []; }
}
