import type { AiAction } from './actions';

/**
 * AI作図の提案。
 * 流れ: 日本語/音声の指示 → AI指示解析（ルール解析 or Claude）→ AiProposal（AiAction 列）
 * → 確認（一覧＋図面上のプレビュー）→ 適用（CadOperation として1回で dispatch）→「元に戻す」1回で取り消し。
 */
export interface AiProposal {
  /** 元の指示（例:「幅3mの駐車場を描いて」） */
  instruction: string;
  /** 解析方法 */
  source: 'rule' | 'claude';
  /** 利用者に見せる変更内容の説明 */
  summary: string;
  actions: AiAction[];
  /** 仮定・注記 */
  notes: string[];
  /** 解釈できなかった文・除外した図形 */
  warnings: string[];
}
