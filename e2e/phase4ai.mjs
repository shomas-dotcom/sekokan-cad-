// 第4段階：AI作図（npm run dev 起動中に実行）
import { start, OUT } from './helpers.mjs';

const { page, check, cmd, state, fresh, finish } = await start();
await fresh();
await cmd('REC', '0,0', '@10000,8000');

// ルール解析：提案 → プレビューのみ（図面は不変）→ 適用 → 元に戻す
await page.click('[data-testid=open-ai]');
check('AIパネルを表示', await page.isVisible('[data-testid=ai-panel]'));
check('音声ボタン（Chrome は対応）', await page.isEnabled('[data-testid=ai-mic]'));
await page.fill('[data-testid=ai-input]', '駐車場を３台 寸法付き。次に 土間コンクリート 6m×4m');
await page.click('[data-testid=ai-parse]');
await page.waitForSelector('[data-testid=ai-proposal]');
let s = await state();
const preview = await page.evaluate(() => window.__sekono.useEditorStore.getState().aiPreview.length);
check('提案をプレビュー表示', preview >= 7, String(preview));
check('適用前は図面が変わらない', s.entities.length === 1, String(s.entities.length));
const items = await page.locator('.ai-actions li').allTextContents();
check('提案の一覧に内容を表示', items.some((t) => t.includes('駐車場') && t.includes('2.5m × 5m')), items[0]);
await page.screenshot({ path: `${OUT}/p4-01-ai-proposal.png` });

await page.click('[data-testid=ai-apply]');
s = await state();
const rects = s.entities.filter((e) => e.type === 'polyline' && e.closed);
check('適用で図形が追加', rects.length === 5 && s.entities.some((e) => e.type === 'hatch'), String(rects.length));
check('既存図形の右側に配置', rects.filter((e) => e.points[0].x >= 12000).length === 4);
check('新規レイヤー 駐車場・土間コンクリート', ['駐車場', '土間コンクリート'].every((n) => s.layers.some((l) => l.name === n)));
check('プレビューは消える', (await page.evaluate(() => window.__sekono.useEditorStore.getState().aiPreview.length)) === 0);
await page.screenshot({ path: `${OUT}/p4-02-ai-applied.png` });
await page.click('[data-testid=ai-undo]');
s = await state();
check('元に戻す1回で全て取り消し（レイヤーも）', s.entities.length === 1 && !s.layers.some((l) => l.name === '駐車場'), String(s.entities.length));

// 解釈できない指示
await page.fill('[data-testid=ai-input]', 'いい感じにして');
await page.click('[data-testid=ai-parse]');
check('解釈できない指示は警告のみ', (await page.locator('.ai-proposal .warn').count()) === 1 && await page.isDisabled('[data-testid=ai-apply]'));

// Claude 連携（API を偽の応答に差し替えて、ブラウザからの送受信を確認）
let sent = null;
await page.route('https://api.anthropic.com/**', async (route) => {
  sent = JSON.parse(route.request().postData());
  await route.fulfill({
    status: 200, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({
      id: 'msg_e2e', type: 'message', role: 'assistant', model: sent.model, stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: 'text', text: JSON.stringify({ summary: 'U字溝を20m作図します', actions: [{ kind: 'line', layer: '側溝', from: { x: 0, y: -3000 }, to: { x: 20000, y: -3000 } }] }) }],
    }),
  });
});
await page.selectOption('[data-testid=ai-mode]', 'claude');
await page.fill('[data-testid=ai-key]', 'sk-ant-e2e-dummy');
await page.fill('[data-testid=ai-input]', '敷地の下側にU字溝を20m');
await page.click('[data-testid=ai-parse]');
await page.waitForSelector('[data-testid=ai-proposal]');
check('Claude へ指示とスキーマを送信', sent?.model === 'claude-opus-5-5' && JSON.stringify(sent.messages).includes('U字溝') && sent.output_config?.format?.type === 'json_schema');
check('Claude の提案を表示', (await page.textContent('.ai-summary')).includes('U字溝'));
await page.click('[data-testid=ai-apply]');
s = await state();
check('Claude の提案を適用', s.entities.some((e) => e.type === 'line' && e.p2.x === 20000));
await page.keyboard.press('Control+z');
s = await state();
check('Ctrl+Z でも取り消し', s.entities.length === 1);
await finish();
