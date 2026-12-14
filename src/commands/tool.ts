import type { Vec2 } from '../geometry/vec';
import type { DrawingSettings, Entity, EntityDraft, EntityId } from '../model/types';

/** ツールが図面や画面を操作するための窓口（ストアに直接依存しない） */
export interface ToolContext {
  addEntities(drafts: EntityDraft[], label: string): void;
  deleteEntities(ids: EntityId[], label: string): void;
  translateEntities(ids: EntityId[], delta: Vec2, label: string): void;
  copyEntities(ids: EntityId[], delta: Vec2, label: string): void;
  getEntities(ids: EntityId[]): Entity[];
  /** 表示中のすべての図形 */
  visibleEntities(): Entity[];
  /** 点の近く（画面上数px以内）の図形。filter で対象を絞れる */
  pickEntity(p: Vec2, filter?: (e: Entity) => boolean): Entity | null;
  replaceEntities(entities: Entity[], label: string): void;
  /** 1つの履歴として、図形の削除と追加を同時に行う */
  replaceWithDrafts(removeIds: EntityId[], drafts: EntityDraft[], label: string): void;
  setSelection(ids: EntityId[]): void;
  getSelection(): EntityId[];
  clearSelection(): void;
  settings(): DrawingSettings;
  message(text: string): void;
}

/** 'invalid' は入力を受け付けなかったことを表す */
export type ToolStep = 'continue' | 'done' | 'invalid';

export interface Tool {
  readonly id: string;
  readonly label: string;
  /** コマンドラインに表示する指示文 */
  prompt(): string;
  /** 相対座標・直交モード・ラバーバンドの基準点 */
  base(): Vec2 | null;
  /** true の間はキャンバスのクリックが図形選択として扱われる */
  selecting?(): boolean;
  /** true の間はコマンド入力の文字列をまず onValue に渡す */
  expectsValue?(): boolean;
  /** false の間はスナップしない（図形をクリックで選ぶ段階など） */
  snaps?(): boolean;
  /** true の間はスペースで確定しない（文字入力用） */
  allowsSpaces?(): boolean;
  onPoint(p: Vec2, ctx: ToolContext): ToolStep;
  onValue?(text: string, ctx: ToolContext): ToolStep;
  /** Enter（空入力）・右クリック */
  onEnter(ctx: ToolContext): ToolStep;
  /** カーソル位置に応じた仮表示 */
  preview(cursor: Vec2, ctx: ToolContext): EntityDraft[];
}
