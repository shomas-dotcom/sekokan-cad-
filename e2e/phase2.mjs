// 第2段階の機能のブラウザ操作テスト（npm run dev 起動中に実行）
import { start, OUT } from './helpers.mjs';

const { page, check, cmd, state, clickAt, select, fresh, finish } = await start();
await fresh();
const last = async () => (await state()).entities.at(-1);

// 下準備：長方形と交差線
await cmd('REC', '0,0', '@5000,3000');
await cmd('L', '2000,-1000', '@0,5000', '');
await cmd('L', '-1000,1500', '@7000,0', '');
await cmd('Z');
let s = await state();
const rect = s.entities[0];

// 回転
await select([rect.id]);
await cmd('RO', '0,0', '90');
s = await state();
const rr = s.entities.find((e) => e.id === rect.id);
check('回転 90°', Math.abs(rr.points[1].x) < 1e-6 && Math.abs(rr.points[1].y - 5000) < 1e-6, JSON.stringify(rr.points[1]));
await page.keyboard.press('Control+z');

// オフセット：長方形を外側へ500
await page.keyboard.press('Escape');
await cmd('O', '500');
await clickAt({ x: 1000, y: 0 }, 0, 0);      // 下辺を選ぶ
await clickAt({ x: 1000, y: -400 });          // 外側
await page.keyboard.press('Escape');
s = await state();
const off = s.entities.at(-1);
check('オフセット（長方形・外側）', off.type === 'polyline' && Math.abs(off.points[0].x + 500) < 1e-6 && Math.abs(off.points[0].y + 500) < 1e-6, JSON.stringify(off.points?.[0]));
await page.keyboard.press('Control+z');

// トリム：水平線の右はみ出し部分（長方形の右辺より外）を切る
const horiz = s.entities[2];
await cmd('TR');
await clickAt({ x: 5800, y: 1500 });
await page.keyboard.press('Escape');
s = await state();
const trimmed = s.entities.filter((e) => e.type === 'line' && Math.abs(e.p1.y - 1500) < 1e-6 && Math.abs(e.p2.y - 1500) < 1e-6);
check('トリム（右端を長方形の辺で切る）', !s.entities.some((e) => e.id === horiz.id) && trimmed.length === 1 && Math.max(trimmed[0].p1.x, trimmed[0].p2.x) === 5000, JSON.stringify(trimmed.map((t) => [t.p1, t.p2])));

// 延長：短い線を長方形の右辺まで
await cmd('L', '3000,2500', '@1000,0', '');
await cmd('EX');
await clickAt({ x: 3900, y: 2500 });
await page.keyboard.press('Escape');
s = await state();
const ext = s.entities.at(-1);
check('延長（右辺まで）', ext.type === 'line' && Math.abs(ext.p2.x - 5000) < 1e-6, JSON.stringify(ext.p2));

// ハッチング：長方形の内側（交差線で区切られていないので長方形全体）
await page.locator('[data-command=HATCH]').click();
await clickAt({ x: 4500, y: 400 });
await page.keyboard.press('Escape');
s = await state();
const hatch = s.entities.at(-1);
check('ハッチング作成', hatch.type === 'hatch' && hatch.boundary.points.length === 4);
await select([hatch.id]);
const area = await page.textContent('[data-testid=q-area]');
check('ハッチングの面積 15m²', area.includes('15 m²'), area);
await page.screenshot({ path: `${OUT}/p2-01-hatch.png` });

// 寸法：水平・垂直・角度・半径・直径
await page.keyboard.press('Escape');
await cmd('DLI', '0,0', '5000,3000', '2500,-800');
let d = await last();
check('水平寸法', d.orientation === 'horizontal' && d.offset === -800);
await cmd('DLI', '5000,0', '5000,3000', '6000,1500');
d = await last();
check('垂直寸法', d.orientation === 'vertical' && d.offset === 1000);
await cmd('DAN', '0,0', '5000,0', '0,3000', '1000,1000');
d = await last();
check('角度寸法（90°）', d.type === 'angularDim' && Math.abs(d.endAngle - d.startAngle - Math.PI / 2) < 1e-9);
await cmd('C', '8000,1500', '1000', 'Z');
await cmd('DRA');
await clickAt({ x: 9000, y: 1500 });
await cmd('9500,2500');
d = await last();
check('半径寸法', d.type === 'radialDim' && d.radius === 1000 && !d.diameter);
await cmd('DDI');
await clickAt({ x: 7000, y: 1500 });
await cmd('7000,500');
d = await last();
check('直径寸法', d.type === 'radialDim' && d.diameter);
await cmd('Z');
await page.screenshot({ path: `${OUT}/p2-02-dims.png` });

// グリップ編集：円の四分点を動かして半径変更
s = await state();
const circle = s.entities.find((e) => e.type === 'circle');
await page.keyboard.press('Escape');
await select([circle.id]);
await clickAt({ x: 9000, y: 1500 });
s = await state();
check('グリップ編集開始', s.prompt.startsWith('グリップ編集'), s.prompt);
await cmd('9500,1500');
s = await state();
check('グリップで半径変更', s.entities.find((e) => e.id === circle.id).radius === 1500);

// 図形情報の直接編集：半径を入力
await select([circle.id]);
const r = page.locator('input[data-field="半径"]');
await r.fill('750');
await r.press('Enter');
s = await state();
check('図形情報で半径を編集', s.entities.find((e) => e.id === circle.id).radius === 750);
await page.keyboard.press('Control+z');
s = await state();
check('直接編集の取り消し', s.entities.find((e) => e.id === circle.id).radius === 1500);

// 数量：コンクリート・ブロック・排水管
await select([hatch.id]);
await page.selectOption('[data-testid=q-work]', 'concrete');
await page.fill('[data-testid=q-thickness]', '100');
let txt = await page.textContent('[data-testid=q-result]');
check('コンクリート 1.5m³ / ロス込 1.575m³', txt.includes('1.5 m³') && txt.includes('1.575 m³'), txt.replace(/\s+/g, ' ').slice(0, 120));
await page.selectOption('[data-testid=q-work]', 'block');
s = await state();
const line = s.entities.find((e) => e.type === 'line');
await select([line.id]);
await page.fill('[data-testid=q-block-height]', '1200');
txt = await page.textContent('[data-testid=q-result]');
check('ブロック個数が表示', txt.includes('設計個数'), txt.replace(/\s+/g, ' ').slice(0, 160));
await page.selectOption('[data-testid=q-work]', 'pipe');
await page.fill('[data-testid=q-down-input]', '9.95');
txt = await page.textContent('[data-testid=q-slope]');
check('排水管の勾配', txt.includes('%'), txt);
await page.screenshot({ path: `${OUT}/p2-03-quantity.png` });

// 設定変更（コンクリートのロス率0%）
await page.selectOption('[data-testid=q-work]', 'concrete');
await select([hatch.id]);
await page.getByRole('button', { name: '設定' }).click();
await page.fill('[data-setting="concrete.lossRate"]', '0');
await page.getByRole('button', { name: '保存' }).click();
txt = await page.textContent('[data-testid=q-result]');
check('ロス率の設定変更が反映', txt.includes('ロス0%') && (await state()).doc.quantitySettings.concrete.lossRate === 0, txt.replace(/\s+/g, ' ').slice(0, 160));

await finish();
