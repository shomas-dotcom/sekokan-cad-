// 第3段階：PDF出力・PDF取込・DXF入出力（npm run dev 起動中に実行）
import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { start, OUT } from './helpers.mjs';

const { page, check, cmd, state, clickAt, fresh, finish } = await start();
await fresh();

await cmd('REC', '0,0', '@20000,10000');
await cmd('C', '10000,5000', '3000');
await cmd('DLI', '0,0', '20000,0', '10000,-2000');
await cmd('T', '1000,8000');
await page.fill('[data-testid=command-input]', '駐車場 計画図');
await page.press('[data-testid=command-input]', 'Enter');
await page.locator('[data-command=HATCH]').click();
await clickAt({ x: 1000, y: 1000 });
await page.keyboard.press('Escape');
await cmd('Z');

// PDF 出力（A3 横 1:100）
await page.keyboard.press('Control+p');
await page.waitForSelector('[data-testid=pdf-run]');
await page.selectOption('[data-testid=pdf-paper]', 'A3');
await page.selectOption('[data-testid=pdf-scale]', '100');
await page.screenshot({ path: `${OUT}/p3-01-pdf-dialog.png` });
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=pdf-run]')]);
const pdfPath = `${OUT}/export.pdf`;
await dl.saveAs(pdfPath);
check('PDF ファイル名', dl.suggestedFilename().endsWith('_S1-100_A3.pdf'), dl.suggestedFilename());
const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(pdfPath)) }).promise;
const pg = await pdf.getPage(1);
const [x0, y0, x1, y1] = pg.view;
check('用紙は A3 横（420×297mm）', Math.abs((x1 - x0) * 25.4 / 72 - 420) < 0.5 && Math.abs((y1 - y0) * 25.4 / 72 - 297) < 0.5);

// PDF 取込（同じ PDF を 1:100 で取り込み → 長方形が 20,000 × 10,000 に戻るか）
await cmd('NEW');
await page.evaluate(() => window.__sekono.useDocumentStore.getState().markSaved());
await cmd('NEW');
await page.evaluate(() => window.__sekono.useEditorStore.getState().set({ dialog: 'pdfImport' }));
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-testid=pdf-choose]')]);
await fc.setFiles(pdfPath);
await page.waitForFunction(() => !document.querySelector('[data-testid=pdfin-run]').disabled);
await page.selectOption('[data-testid=pdfin-scale]', '100');
await page.click('[data-testid=pdfin-run]');
await page.waitForFunction(() => !document.querySelector('[data-testid=pdfin-run]'), null, { timeout: 30000 });
let s = await state();
check('下図が追加', s.doc.underlays.length === 1 && Math.abs(s.doc.underlays[0].width - 42000) < 1, JSON.stringify({ w: s.doc.underlays[0]?.width }));
const polys = s.entities.filter((e) => e.type === 'polyline' && e.closed && e.points.length === 4);
const sizes = polys.map((p) => {
  const xs = p.points.map((q) => q.x); const ys = p.points.map((q) => q.y);
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
});
check('PDF の線から長方形 20,000×10,000 を復元', sizes.some(([w, h]) => Math.abs(w - 20000) < 20 && Math.abs(h - 10000) < 20), JSON.stringify(sizes.slice(0, 3)));
// 自前PDFの文字は画像として描画しているため、文字の取込は単体テスト（pdf.test.ts）で確認する
check('PDF取込レイヤー', s.layers.some((l) => l.name === 'PDF取込'));
await page.screenshot({ path: `${OUT}/p3-02-pdf-imported.png` });

// 下図の縮尺合わせ：下図上の 2 点（20,000mm のはず）を 10,000mm に
const u0 = s.doc.underlays[0];
await cmd('US', `${u0.x + 1000},${u0.y + 1000}`, `${u0.x + 21000},${u0.y + 1000}`, '10000');
s = await state();
check('下図の縮尺合わせ（半分）', Math.abs(s.doc.underlays[0].width - u0.width / 2) < 50, `${u0.width} → ${s.doc.underlays[0].width}`);
await page.keyboard.press('Control+z');

// DXF 書出し → 読込
await page.evaluate(() => window.__sekono.useDocumentStore.getState().markSaved());
await cmd('NEW');
await cmd('REC', '0,0', '@5000,3000');
await cmd('A', '6000,0', '7000,1000', '8000,0');
await cmd('T', '0,3500');
await page.fill('[data-testid=command-input]', '側溝 U300');
await page.press('[data-testid=command-input]', 'Enter');
const [dxfDl] = await Promise.all([page.waitForEvent('download'), cmd('DXFOUT')]);
const dxfPath = `${OUT}/export.dxf`;
await dxfDl.saveAs(dxfPath);
const dxfText = fs.readFileSync(dxfPath, 'utf8');
check('DXF 書出し（AC1021・日本語）', dxfText.includes('AC1021') && dxfText.includes('側溝 U300'));
await page.evaluate(() => window.__sekono.useDocumentStore.getState().markSaved());
const [fc2] = await Promise.all([page.waitForEvent('filechooser'), cmd('DXFIN')]);
await fc2.setFiles(dxfPath);
await page.waitForTimeout(500);
s = await state();
check('DXF 読込', s.entities.length === 3 && s.entities.some((e) => e.type === 'arc') && s.entities.some((e) => e.type === 'text' && e.text === '側溝 U300'), s.entities.map((e) => e.type).join(','));
await page.screenshot({ path: `${OUT}/p3-03-dxf.png` });

await finish();
