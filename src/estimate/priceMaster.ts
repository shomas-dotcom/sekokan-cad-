/**
 * 単価マスタ（会社の単価。図面ではなくこのブラウザに保存し、全図面で共通に使う）。
 * 名称＋単位で引く。見積画面で単価を変更すると自動で更新される。初期値は無し（0円＝未設定）。
 */
export interface PriceEntry { unitPrice: number; costPrice: number }

const KEY = 'sekono-cad:price-master';
const k = (name: string, unit: string) => `${name.trim()}|${unit}`;

export const loadPriceMaster = (): Record<string, PriceEntry> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, PriceEntry>; } catch { return {}; }
};
export const loadPrice = (name: string, unit: string): PriceEntry | null => loadPriceMaster()[k(name, unit)] ?? null;
export const savePrice = (name: string, unit: string, p: PriceEntry) => {
  try {
    const m = loadPriceMaster();
    m[k(name, unit)] = p;
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch { /* 保存できない環境では図面内の単価のみ */ }
};
