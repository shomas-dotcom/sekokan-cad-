// 第5段階：3D表示（npm run dev 起動中に実行）
import { start, OUT } from './helpers.mjs';

const { page, check, cmd, state, fresh, finish } = await start();
await fresh();
// AI作図で外構を作り、3D で確認
await page.click('[data-testid=open-ai]');
await page.fill('[data-testid=ai-input]', '建物 8m×6m を原点に。次に ブロック塀 延長12m 右へ。次に 駐車場を2台。次に 土間コンクリート 5m×6m');
await page.click('[data-testid=ai-parse]');
await page.click('[data-testid=ai-apply]');
await page.click('[data-testid=ai-panel] .panel-actions button');

await page.click('[data-testid=toggle-3d]');
await page.waitForSelector('[data-testid=view3d] canvas');
await page.waitForTimeout(500);
let raised = Number(await page.getAttribute('[data-testid=view3d]', 'data-raised'));
check('建物・ブロック塀を立ち上げ（初期高さ）', raised === 2, String(raised));
// WebGL で何か描けているか（中央付近に背景色以外の画素）
const drawn = await page.evaluate(() => {
  const c = document.querySelector('[data-testid=view3d] canvas');
  const g = document.createElement('canvas'); g.width = c.width; g.height = c.height;
  const x = g.getContext('2d'); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - 0x1b) + Math.abs(d[i + 1] - 0x1f) + Math.abs(d[i + 2] - 0x24) > 60) n++;
  return n;
});
check('3D を描画（WebGL）', drawn > 2000, String(drawn));
await page.screenshot({ path: `${OUT}/p5-01-3d.png` });

// 駐車場レイヤーに高さを付ける → 立ち上げ数が増える・元に戻せる
await page.fill('[data-testid="h3d-駐車場"]', '100');
await page.press('[data-testid="h3d-駐車場"]', 'Enter');
raised = Number(await page.getAttribute('[data-testid=view3d]', 'data-raised'));
check('レイヤーの高さ変更で立ち上げ', raised === 4, String(raised));
let s = await state();
check('高さは図面データ（レイヤー）に保存', s.layers.find((l) => l.name === '駐車場').height3d === 100);
await page.click('[data-testid=view3d] .panel-header span'); // 入力欄からフォーカスを外す
await page.keyboard.press('Control+z');
s = await state();
check('高さ変更も元に戻せる', s.layers.find((l) => l.name === '駐車場').height3d === undefined);

// マウスで回転してもエラーにならない
const box = await page.locator('[data-testid=view3d] canvas').boundingBox();
await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.45, { steps: 5 }); await page.mouse.up();
await page.mouse.wheel(0, -300);
await page.screenshot({ path: `${OUT}/p5-02-3d-orbit.png` });
await page.click('[data-testid=close-3d]');
check('2Dに戻る', !(await page.isVisible('[data-testid=view3d]')));
await finish();
