import { describe, expect, it } from 'vitest';
import { ACTION_SCHEMA, CLAUDE_MODEL, parseWithClaude, claudeErrorMessage } from './claudeClient';

/** Claude API の代わりに応答を返す偽の fetch（ネットワークには出ない） */
const fakeFetch = (body: unknown, status = 200) => {
  const calls: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { f, calls };
};

const message = (json: unknown, stop = 'end_turn') => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: CLAUDE_MODEL, stop_reason: stop, stop_sequence: null,
  content: [{ type: 'text', text: JSON.stringify(json) }],
  usage: { input_tokens: 10, output_tokens: 10 },
});

describe('Claude 連携（偽の API 応答で検証）', () => {
  it('JSON スキーマ付きで送信し、検証済みの図形データだけを受け取る', async () => {
    const { f, calls } = fakeFetch(message({
      summary: '駐車場2台を作図',
      actions: [
        { kind: 'rect', layer: '駐車場', origin: { x: 0, y: 0 }, width: 2500, height: 5000 },
        { kind: 'rect', layer: '駐車場', origin: { x: 2500, y: 0 }, width: 2500, height: 5000 },
        { kind: 'circle', layer: '植栽', center: { x: 0, y: 0 }, radius: 0 }, // 不正 → 除外
      ],
    }));
    const r = await parseWithClaude('駐車場2台', { apiKey: 'sk-test', layers: ['0'], extents: null, fetch: f });
    expect(r.summary).toBe('駐車場2台を作図');
    expect(r.actions).toHaveLength(2);
    expect(r.errors).toHaveLength(1);
    const req = calls[0];
    expect(req.url).toContain('/v1/messages');
    expect(req.body.model).toBe(CLAUDE_MODEL);
    expect(req.body.fallbacks).toBe('default');
    expect((req.body.output_config as { format: unknown }).format).toEqual({ type: 'json_schema', schema: ACTION_SCHEMA });
    expect(req.headers.get('x-api-key') ?? req.headers.get('authorization')).toContain('sk-test');
    expect(String(req.body.messages && JSON.stringify(req.body.messages))).toContain('駐車場2台');
  });

  it('応答拒否・認証エラーを日本語で伝える', async () => {
    const refused = fakeFetch(message({ summary: '', actions: [] }, 'refusal'));
    await expect(parseWithClaude('x', { apiKey: 'k', layers: [], extents: null, fetch: refused.f })).rejects.toThrow('控えました');
    const unauth = fakeFetch({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
    const err = await parseWithClaude('x', { apiKey: 'bad', layers: [], extents: null, fetch: unauth.f }).catch((e) => e);
    expect(claudeErrorMessage(err)).toBe('API キーが正しくありません');
  });
});
