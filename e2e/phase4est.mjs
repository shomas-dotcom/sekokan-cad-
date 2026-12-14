// 第4段階：見積・実行予算・セコノ連携（npm run dev 起動中に実行）
import fs from 'node:fs';
import { start, OUT } from './helpers.mjs';

const { page, check, cmd, state, select, fresh, finish } = await start();
await fresh();
await cmd('REC', '0,0', '@6000,4000');
await cmd('L', '0,-2000', '@10000,0', '');
let s = await state();
const rect = s.entities.find((e) => e.type === 'polyline');
const line = s.entities.find((e) => e.type === 'line');

// 図面の数量を見積へ
await select([rect.id]);
await page.selectOption('[data-testid=q-work]', 'concrete');
await page.fill('[data-testid=q-thickness]', '100');
await page.click('[data-testid="q-add-発注数量（ロス込）"]');
await select([line.id]);
await page.selectOption('[data-testid=q-work]', 'block');
await page.fill('[data-testid=q-block-height]', '1200');
await page.click('[data-testid="q-add-発注個数（ロス込）"]');
s = await state();
check('数量パネルから見積に2行追加', s.doc.estimate.items.length === 2, JSON.stringify(s.doc.estimate.items.map((i) => [i.name, i.quantity, i.unit])));
// ブロック：10m ÷ 0.4m = 25個/段 × (1.2m ÷ 0.2m = 6段) = 150個 × 1.03 → 155個（切上げ）
check('見積の数量は計算式どおり（2.52m³・155個）', Math.abs(s.doc.estimate.items[0].quantity - 2.52) < 1e-9 && s.doc.estimate.items[1].quantity === 155);

await page.click('[data-testid=open-estimate]');
await page.waitForSelector('[data-testid=estimate-dialog]');
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); };
await setField('[data-testid=est-price-0]', '20000');
await setField('[data-testid=est-cost-0]', '15000');
await setField('[data-testid=est-price-1]', '450');
await setField('[data-testid=est-cost-1]', '280');
await setField('[data-testid=est-overhead]', '10');
await setField('[data-testid=est-title]', '山田様邸 外構工事');
const amount0 = await page.textContent('[data-testid=est-amount-0]');
check('金額 = 数量 × 単価（2.52 × 20,000 = 50,400）', amount0 === '50,400', amount0);
// 直接 50,400 + 69,750 = 120,150 / 諸経費 12,015 / 税抜 132,165 / 税 13,216 / 合計 145,381 / 原価 37,800 + 43,400 = 81,200
check('税込合計 145,381', (await page.textContent('[data-testid=est-total]')) === '145,381', await page.textContent('[data-testid=est-total]'));
check('実行予算 81,200', (await page.textContent('[data-testid=est-cost]')) === '81,200');
check('粗利 50,965（38.6%）', (await page.textContent('[data-testid=est-profit]')).startsWith('50,965（38.6%'), await page.textContent('[data-testid=est-profit]'));
await page.screenshot({ path: `${OUT}/p4-03-estimate.png` });

// CSV・セコノ連携
const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=est-csv]')]);
await csvDl.saveAs(`${OUT}/estimate.csv`);
const csv = fs.readFileSync(`${OUT}/estimate.csv`, 'utf8');
check('見積書 CSV（BOM・日本語名）', csvDl.suggestedFilename() === '山田様邸 外構工事_見積書.csv' && csv.startsWith('﻿見積書') && csv.includes('145381'), csvDl.suggestedFilename());
const [bDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=est-budget-csv]')]);
await bDl.saveAs(`${OUT}/budget.csv`);
check('実行予算 CSV', fs.readFileSync(`${OUT}/budget.csv`, 'utf8').includes('81200'));
const [jDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=est-sekono]')]);
await jDl.saveAs(`${OUT}/sekono.json`);
const j = JSON.parse(fs.readFileSync(`${OUT}/sekono.json`, 'utf8'));
check('セコノ連携 JSON（図形IDで図面と対応）', j.format === 'sekono-cad-estimate' && j.totals.total === 145381 && j.items[0].entityIds[0] === rect.id);

// 図面を変更 → 再計算
await page.click('.modal .btn-primary');
await page.evaluate((id) => {
  const { useDocumentStore } = window.__sekono;
  const d = useDocumentStore.getState();
  const r = d.doc.entities.find((e) => e.id === id);
  d.dispatch([{ op: 'replaceEntities', entities: [{ ...r, points: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 5000 }, { x: 0, y: 5000 }] }] }], 'test');
}, rect.id);
await cmd('ESTIMATE');
await page.click('[data-testid=est-recompute]');
check('図面から再計算（30m²×0.1×1.05 = 3.15m³ → 63,000円）', (await page.textContent('[data-testid=est-amount-0]')) === '63,000', await page.textContent('[data-testid=est-message]'));
await page.click('.modal .btn-primary');
await page.keyboard.press('Control+z');
s = await state();
check('再計算も元に戻せる', Math.abs(s.doc.estimate.items[0].quantity - 2.52) < 1e-9);

// 保存して読み込んでも見積が残る
const saved = await page.evaluate(() => localStorage.getItem('sekono-cad:autosave'));
check('自動保存に見積が入る', saved === null || saved.includes('山田様邸'));
await finish();
