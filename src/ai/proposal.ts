import type { CadOperation } from '../model/operations';

/**
 * 【第1段階: 型定義のみ・未実装】AI作図
 * AIは画像ではなく、編集可能なCAD操作列（CadOperation）を提案する。
 * 流れ: 日本語/音声の指示 → AI指示解析 → AiProposal → 利用者が内容を確認 → 適用（documentStore.dispatch）
 * → 1回の「元に戻す」で取り消し可能。
 */
export interface AiProposal {
  /** 元の指示（例:「幅3mの駐車場を描いて」） */
  instruction: string;
  /** 利用者に見せる変更内容の説明 */
  summary: string;
  operations: CadOperation[];
}
