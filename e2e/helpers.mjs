// E2E 共通処理
import { chromium } from 'playwright-core';
import fs from 'node:fs';

export const URL = process.env.URL ?? 'http://localhost:5173/';
export const OUT = process.env.OUT ?? '/tmp/sekono-e2e';

export const start = async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'OK ' : 'NG '} ${name} ${detail}`); };
  const cmd = async (...lines) => {
    for (const l of lines) { await page.fill('[data-testid=command-input]', l); await page.press('[data-testid=command-input]', 'Enter'); }
  };
  const state = () => page.evaluate(() => {
    const { useDocumentStore, useEditorStore } = window.__sekono;
    const d = useDocumentStore.getState(); const e = useEditorStore.getState();
    return { doc: d.doc, entities: d.doc.entities, layers: d.doc.layers, selection: e.selection, viewport: e.viewport, prompt: e.prompt, log: e.log, snapHit: e.snapHit };
  });
  const toScreen = async (p) => {
    const s = await state();
    const box = await page.locator('[data-testid=cad-canvas]').boundingBox();
    return { x: box.x + s.viewport.originX + p.x * s.viewport.zoom, y: box.y + s.viewport.originY - p.y * s.viewport.zoom };
  };
  const clickAt = async (p, dx = 0, dy = 0) => { const q = await toScreen(p); await page.mouse.click(q.x + dx, q.y + dy); };
  const select = (ids) => page.evaluate((ids) => window.__sekono.useEditorStore.getState().set({ selection: ids }), ids);
  const fresh = async () => {
    await page.goto(URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector('[data-testid=cad-canvas] canvas');
  };
  const finish = async () => {
    check('コンソールエラーなし', errors.length === 0, errors.join(' | '));
    await browser.close();
    const ng = results.filter((r) => !r.ok);
    console.log(`\n${results.length - ng.length}/${results.length} 合格`);
    process.exit(ng.length ? 1 : 0);
  };
  return { browser, page, errors, check, cmd, state, toScreen, clickAt, select, fresh, finish };
};
