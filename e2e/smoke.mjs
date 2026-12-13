// 実ブラウザでの動作確認（npm run dev 起動中に node e2e/smoke.mjs）
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const URL = process.env.URL ?? 'http://localhost:5173/';
const OUT = process.env.OUT ?? '/tmp/sekono-e2e';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'OK ' : 'NG '} ${name} ${detail}`); };
const cmd = async (...lines) => { for (const l of lines) { await page.fill('[data-testid=command-input]', l); await page.press('[data-testid=command-input]', 'Enter'); } };
const state = () => page.evaluate(() => {
  const { useDocumentStore, useEditorStore } = window.__sekono;
  const d = useDocumentStore.getState(); const e = useEditorStore.getState();
  return { entities: d.doc.entities, layers: d.doc.layers, current: d.doc.currentLayerId, selection: e.selection, viewport: e.viewport, prompt: e.prompt, log: e.log, snapHit: e.snapHit, past: d.past.length };
});
const toScreen = async (p) => {
  const s = await state();
  const box = await page.locator('[data-testid=cad-canvas]').boundingBox();
  return { x: box.x + s.viewport.originX + p.x * s.viewport.zoom, y: box.y + s.viewport.originY - p.y * s.viewport.zoom };
};

await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('[data-testid=cad-canvas] canvas');
await page.screenshot({ path: `${OUT}/01-empty.png` });

// 作図（数値入力）
await cmd('REC', '0,0', '@5000,3000');
await cmd('L', '0,0', '@5000,3000', '');
await cmd('C', '2500,1500', '1000');
await cmd('A', '6000,0', '7000,1000', '8000,0');
await cmd('POL', '5', '10000,1500', '1000');
await cmd('PL', '0,4000', '@2000,0', '@0,1000', '');
await cmd('DIM', '0,0', '5000,0', '-800');
await cmd('T', '500,3400');
await page.fill('[data-testid=command-input]', '駐車場 土間コン t=100');
await page.press('[data-testid=command-input]', 'Enter');
let s = await state();
const types = s.entities.map((e) => e.type);
check('8種類の作図', ['polyline', 'line', 'circle', 'arc', 'dimension', 'text'].every((t) => types.includes(t)) && s.entities.length === 8, types.join(','));
const rect = s.entities.find((e) => e.shape === 'rectangle');
check('長方形の座標(mm)', JSON.stringify(rect.points) === JSON.stringify([{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 3000 }, { x: 0, y: 3000 }]));
await cmd('Z');
await page.screenshot({ path: `${OUT}/02-drawn.png` });

// 選択と面積
await page.keyboard.press('Escape');
const edge = await toScreen({ x: 4000, y: 3000 });
await page.mouse.move(edge.x, edge.y);
await page.mouse.down(); await page.mouse.up();
s = await state();
check('クリック選択', s.selection.length === 1 && s.selection[0] === rect.id);
const area = await page.textContent('[data-testid=q-area]');
check('面積表示 15m²', area.includes('15 m²'), area);
const len = await page.textContent('[data-testid=q-length]');
check('延長表示 16m', len.includes('16 m'), len);
await page.screenshot({ path: `${OUT}/03-selected.png` });

// 移動
await cmd('M', '0,0', '@1000,0');
s = await state();
const moved = s.entities.find((e) => e.id === rect.id);
check('移動 @1000,0', moved.points[0].x === 1000 && moved.points[2].x === 6000);
// 元に戻す
await page.keyboard.press('Control+z');
s = await state();
check('元に戻す', s.entities.find((e) => e.id === rect.id).points[0].x === 0);
await page.keyboard.press('Control+y');
s = await state();
check('やり直し', s.entities.find((e) => e.id === rect.id).points[0].x === 1000);
await page.keyboard.press('Control+z');

// 削除（Deleteキー）
await page.mouse.click(10, 10); // フォーカスを外す
await page.evaluate((id) => window.__sekono.useEditorStore.getState().set({ selection: [id] }), rect.id);
await page.keyboard.press('Delete');
s = await state();
check('Deleteで削除', !s.entities.some((e) => e.id === rect.id) && s.entities.length === 7);
await page.keyboard.press('Control+z');
s = await state();
check('削除の取り消し', s.entities.length === 8);

// 窓選択（左→右）で全体
await page.keyboard.press('Escape');
{ const m = await toScreen({ x: 5500, y: 2000 }); await page.mouse.move(m.x, m.y); for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(80); } }
const a = await toScreen({ x: -2000, y: 7000 });
const b = await toScreen({ x: 13000, y: -2000 });
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await page.mouse.move(b.x, b.y); await page.mouse.up();
s = await state();
check('窓選択（左→右）', s.selection.length === 8, String(s.selection.length));
await page.keyboard.press('Escape');
// 交差選択（右→左）：円の一部だけ囲む
{ const r1 = await toScreen({ x: 3700, y: 1700 }); const r2 = await toScreen({ x: 3300, y: 1300 });
  await page.mouse.move(r1.x, r1.y); await page.mouse.down(); await page.mouse.move(r2.x, r2.y, { steps: 3 }); await page.mouse.up(); }
s = await state();
check('交差選択（右→左）', s.selection.length === 1 && s.entities.find((e) => e.id === s.selection[0]).type === 'circle', JSON.stringify(s.selection));
await page.keyboard.press('Escape');
await cmd('Z');

// スナップ（端点・中点・交点・中心）
await page.keyboard.press('Escape');
await cmd('L');
const near = async (p, dx = 4, dy = 3) => { const q = await toScreen(p); await page.mouse.move(q.x + dx, q.y + dy); return (await state()).snapHit; };
let h = await near({ x: 5000, y: 3000 });
check('端点スナップ', h?.kind === 'endpoint' && h.point.x === 5000 && h.point.y === 3000, JSON.stringify(h));
h = await near({ x: 2500, y: 0 });
check('中点スナップ', h?.kind === 'midpoint' && h.point.x === 2500, JSON.stringify(h));
h = await near({ x: 3357, y: 2014 }, 3, 2);
check('交点スナップ（円と斜線）', h?.kind === 'intersection' && Math.abs(h.point.x - (2500 + 5000000 / Math.hypot(5000, 3000))) < 1e-6 && Math.abs(h.point.y - (1500 + 3000000 / Math.hypot(5000, 3000))) < 1e-6, JSON.stringify(h));
h = await near({ x: 2500, y: 1500 }, 3, 2);
check('中心スナップ', h?.kind === 'center' && h.point.x === 2500 && h.point.y === 1500, JSON.stringify(h));
await page.screenshot({ path: `${OUT}/04-snap.png` });
// スナップ点をクリックして線を描く
const p1 = await toScreen({ x: 5000, y: 3000 });
await page.mouse.click(p1.x + 3, p1.y + 3);
const p2 = await toScreen({ x: 0, y: 3000 });
await page.mouse.click(p2.x - 3, p2.y + 2);
await page.keyboard.press('Escape');
s = await state();
const newLine = s.entities[s.entities.length - 1];
check('スナップ点で正確に作図', newLine.type === 'line' && newLine.p1.x === 5000 && newLine.p1.y === 3000 && newLine.p2.x === 0 && newLine.p2.y === 3000, JSON.stringify(newLine));

// 直交モード
await page.keyboard.press('F8');
await page.keyboard.press('F3');
await cmd('L', '7000,4000');
const o = await toScreen({ x: 9000, y: 4600 });
await page.mouse.move(o.x, o.y);
await page.mouse.click(o.x, o.y);
await page.keyboard.press('Escape');
await page.keyboard.press('F8');
await page.keyboard.press('F3');
s = await state();
const ol = s.entities[s.entities.length - 1];
check('直交モード（水平固定）', ol.p1.y === 4000 && ol.p2.y === 4000 && Math.abs(ol.p2.x - 9000) < 50, JSON.stringify(ol));
await page.keyboard.press('Control+z');

// ホイール拡大：寸法値（図面データ）は不変
const before = (await state()).viewport.zoom;
const c = await toScreen({ x: 2500, y: 1500 });
await page.mouse.move(c.x, c.y);
await page.mouse.wheel(0, -300);
await page.waitForTimeout(100);
s = await state();
check('ホイール拡大', s.viewport.zoom > before, `${before} → ${s.viewport.zoom}`);
const dim = s.entities.find((e) => e.type === 'dimension');
check('拡大しても寸法データ不変', dim.p1.x === 0 && dim.p2.x === 5000);
await cmd('Z');

// レイヤー：非表示・追加・現在レイヤー
await page.locator('tr[data-layer="0"] input[type=checkbox]').uncheck();
await page.screenshot({ path: `${OUT}/05-layer-hidden.png` });
s = await state();
check('レイヤー非表示', s.layers.find((l) => l.name === '0').visible === false);
await page.locator('tr[data-layer="0"] input[type=checkbox]').check();
await page.locator('tr[data-layer="外形線"] input[type=radio]').check();
await cmd('C', '0,0', '500');
s = await state();
check('現在レイヤーに作図', s.entities[s.entities.length - 1].layerId === 'layer_outline');
await page.locator('tr[data-layer="外形線"] select').first().selectOption('dashed');
s = await state();
check('線種変更', s.layers.find((l) => l.id === 'layer_outline').lineType === 'dashed');
await page.getByRole('button', { name: '＋追加' }).click();
s = await state();
check('レイヤー追加', s.layers.length === 6);

// 保存（ダウンロード）
const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
const savedPath = `${OUT}/saved.sekono.json`;
await dl.saveAs(savedPath);
const saved = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
check('JSON保存', dl.suggestedFilename().endsWith('.sekono.json') && saved.format === 'sekono-cad' && saved.document.entities.length === s.entities.length, dl.suggestedFilename());

// 自動保存→再読込で復元
await page.waitForTimeout(1300);
const count = s.entities.length;
await page.reload();
await page.waitForSelector('[data-testid=cad-canvas] canvas');
s = await state();
check('自動保存から復元', s.entities.length === count, String(s.entities.length));

// 新規 → 開く
await page.evaluate(() => { window.__sekono.useDocumentStore.getState().markSaved(); });
await cmd('NEW');
s = await state();
check('新規作成', s.entities.length === 0);
const [fc] = await Promise.all([page.waitForEvent('filechooser'), cmd('OPEN')]);
await fc.setFiles(savedPath);
await page.waitForTimeout(300);
s = await state();
check('ファイルを開く', s.entities.length === count && s.layers.length === 6);
await page.screenshot({ path: `${OUT}/06-reopened.png` });

check('コンソールエラーなし', errors.length === 0, errors.join(' | '));
await browser.close();
const ng = results.filter((r) => !r.ok);
console.log(`\n${results.length - ng.length}/${results.length} 合格`);
process.exit(ng.length ? 1 : 0);
