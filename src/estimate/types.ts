import type { EntityId } from '../model/types';
import type { WorkParams, WorkType } from '../quantity/work';

/**
 * 見積・実行予算のデータ（図面ファイルに保存）。
 * 数量は図面の図形と計算式から求めた値（source）。手入力の行は source なし。
 */
export interface EstimateItem {
  id: string;
  /** 名称（工種） */
  name: string;
  /** 規格・仕様 */
  spec: string;
  /** 数量（表示単位） */
  quantity: number;
  unit: string;
  /** 見積単価（円） */
  unitPrice: number;
  /** 実行単価（原価・円） */
  costPrice: number;
  /** 数量の根拠（計算式） */
  basis: string;
  /** 図面との連携情報（再計算用）。手入力の行は undefined */
  source?: { work: WorkType; params: WorkParams; line: string; entityIds: EntityId[] };
}

export interface Estimate {
  /** 件名・現場名 */
  title: string;
  /** 宛先 */
  client: string;
  /** 諸経費率（直接工事費に対する割合。0.1 = 10%） */
  overheadRate: number;
  /** 消費税率 */
  taxRate: number;
  items: EstimateItem[];
}

export const createEmptyEstimate = (): Estimate => ({ title: '', client: '', overheadRate: 0, taxRate: 0.1, items: [] });
