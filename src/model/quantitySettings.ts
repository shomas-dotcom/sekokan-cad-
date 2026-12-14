/**
 * 数量計算の設定値（図面ごとに保存・変更可能）。
 * 率はすべて小数（0.05 = 5%）。
 */
export interface QuantitySettings {
  concrete: { lossRate: number };
  /** 砕石：締固め率 = 締固め後体積 ÷ 締固め前（ルーズ）体積、密度は締固め後(t/m³) */
  crushedStone: { lossRate: number; compactionRate: number; density: number };
  /** アスファルト：密度(t/m³) */
  asphalt: { lossRate: number; density: number };
  /** ブロック：1個あたりの割付寸法（目地込み、mm） */
  block: { lossRate: number; pitchLength: number; pitchHeight: number };
  /** 排水管：定尺(mm) */
  pipe: { lossRate: number; unitLength: number };
}

export const DEFAULT_QUANTITY_SETTINGS: QuantitySettings = {
  concrete: { lossRate: 0.05 },
  crushedStone: { lossRate: 0.05, compactionRate: 0.83, density: 2.0 },
  asphalt: { lossRate: 0.03, density: 2.35 },
  block: { lossRate: 0.03, pitchLength: 400, pitchHeight: 200 },
  pipe: { lossRate: 0.02, unitLength: 4000 },
};
