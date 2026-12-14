// DWG（AutoCAD）・JWW（Jw_cad）の書出し → 読込（npm run dev 起動中に実行）
import fs from 'node:fs';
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
const before = await state();

const roundTrip = async (outCmd, ext) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), cmd(outCmd)]);
  const path = `${OUT}/export.${ext}`;
  await dl.saveAs(path);
  check(`${ext.toUpperCase()} ファイル名`, dl.suggestedFilename().endsWith(`.${ext}`), dl.suggestedFilename());
  const head = fs.readFileSync(path).subarray(0, 8).toString('latin1');
  await page.evaluate(() => window.__sekono.useDocumentStore.getState().markSaved());
  await cmd('NEW');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), cmd('IMPORT')]);
  await fc.setFiles(path);
  await page.waitForFunction(() => window.__sekono.useDocumentStore.getState().doc.entities.length > 0, null, { timeout: 30000 });
  return { head, s: await state() };
};

const rectOk = (s) => s.entities.some((e) => e.type === 'polyline' && e.closed && e.points.length === 4) ||
  s.entities.filter((e) => e.type === 'line').some((e) => Math.abs(Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y) - 20000) < 1e-3);

// DWG
let { head, s } = await roundTrip('DWGOUT', 'dwg');
check('DWG の版（AutoCAD 2010 = AC1024）', head.startsWith('AC1024'), head);
check('DWG 読込：長方形 20,000mm', rectOk(s));
check('DWG 読込：円 r=3000', s.entities.some((e) => e.type === 'circle' && Math.abs(e.radius - 3000) < 1e-6));
check('DWG 読込：日本語の文字', s.entities.some((e) => e.type === 'text' && e.text === '駐車場 計画図'));
check('DWG 読込：寸法値', s.entities.some((e) => e.type === 'text' && e.text === '20,000'));
await page.screenshot({ path: `${OUT}/p6-01-dwg.png` });

// JWW（元の図面に戻し、ハッチングを塗りつぶしにして書き出す）
await page.evaluate((doc) => {
  doc.entities = doc.entities.map((e) => (e.type === 'hatch' ? { ...e, pattern: 'solid' } : e));
  window.__sekono.useDocumentStore.getState().load(doc);
}, before.doc);
({ head, s } = await roundTrip('JWWOUT', 'jww'));
const usedLayers = new Set(before.entities.map((e) => before.layers.find((l) => l.id === e.layerId)?.name));
check('JWW 読込：レイヤー（Jw のグループ-レイヤ名）', [...usedLayers].every((n) => s.layers.some((l) => l.name.endsWith(` ${n}`))), s.layers.map((l) => l.name).join(','));
check('JWW の先頭（JwwData.）', head === 'JwwData.', head);
check('JWW 読込：長方形 20,000mm', rectOk(s));
check('JWW 読込：円 r=3000', s.entities.some((e) => e.type === 'circle' && Math.abs(e.radius - 3000) < 1e-6));
check('JWW 読込：日本語の文字', s.entities.some((e) => e.type === 'text' && e.text === '駐車場 計画図'));
check('JWW 読込：ハッチング（ソリッド）', s.entities.some((e) => e.type === 'hatch'));
check('JWW 読込：縮尺', s.doc.settings.scale === before.doc.settings.scale, String(s.doc.settings.scale));
const log = s.log.join('\n');
check('読込のログ', /JWW（Jw_cad/.test(log), s.log.slice(-1)[0]);
await page.screenshot({ path: `${OUT}/p6-02-jww.png` });

// 大きな図面（10万本の線・色付き・ハッチング）を読み込んで操作できるか
{
  const body = [];
  for (let i = 0; i < 100000; i++) {
    const x = (i % 400) * 1000, y = Math.floor(i / 400) * 1000;
    body.push('0', 'LINE', '8', `L${i % 50}`, '62', String(1 + (i % 7)), '10', String(x), '20', String(y), '11', String(x + 800), '21', String(y + 600));
  }
  for (let i = 0; i < 2000; i++) body.push('0', 'TEXT', '8', 'TXT', '10', String(i * 200), '20', '-2000', '40', '350', '1', `No.${i}`);
  body.push('0', 'HATCH', '8', 'H', '62', '3', '2', 'SOLID', '70', '1', '91', '1', '92', '3', '72', '0', '73', '1', '93', '4',
    '10', '0', '20', '0', '10', '20000', '20', '0', '10', '20000', '20', '20000', '10', '0', '20', '20000', '97', '0', '75', '0', '76', '1', '98', '0');
  const big = `${OUT}/big.dxf`;
  fs.writeFileSync(big, ['0', 'SECTION', '2', 'ENTITIES', ...body, '0', 'ENDSEC', '0', 'EOF'].join('\n'));
  await page.evaluate(() => window.__sekono.useDocumentStore.getState().markSaved());
  const t0 = Date.now();
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), cmd('IMPORT')]);
  await fc.setFiles(big);
  await page.waitForFunction(() => window.__sekono.useDocumentStore.getState().doc.entities.length > 100000, null, { timeout: 60000 });
  const loadMs = Date.now() - t0;
  check('10万図形の DXF を 30 秒以内に読込', loadMs < 30000, `${loadMs}ms`);
  const st = await state();
  check('ハッチング（HATCH）を読込', st.entities.some((e) => e.type === 'hatch' && e.pattern === 'solid' && e.color === '#00ff00'));
  check('図形ごとの色を読込', st.entities.some((e) => e.type === 'line' && e.color === '#ff0000'));
  const box = await page.locator('[data-testid=cad-canvas]').boundingBox();
  const t1 = Date.now();
  await page.mouse.move(box.x + 400, box.y + 300);
  await page.mouse.wheel(0, -400);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const zoomMs = Date.now() - t1;
  check('拡大縮小が 1.5 秒以内に描き直される', zoomMs < 1500, `${zoomMs}ms`);
  check('自動保存を省いたことを知らせる', st.log.some((l) => l.includes('自動保存は行いません')) || (await state()).log.some((l) => l.includes('自動保存は行いません')));
  await page.screenshot({ path: `${OUT}/p6-05-big.png` });
}

await finish();
