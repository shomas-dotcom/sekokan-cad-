import Anthropic from '@anthropic-ai/sdk';
import type { BBox } from '../geometry/viewport';
import { validateActions, type AiAction } from './actions';

/**
 * Claude による作図指示の解析（任意機能）。
 * 利用者が入力した API キーで、ブラウザから直接 Claude API を呼ぶ。キーはこのブラウザの localStorage にだけ保存する。
 * Claude には「画像」ではなく AiAction（座標・寸法・レイヤー付きの図形データ）を JSON で返させ、
 * validateActions で検証してから使う。数量の計算には一切使わない。
 */

export const CLAUDE_MODEL = 'claude-opus-5-5';
const KEY_STORAGE = 'sekono-cad:anthropic-api-key';

export const loadApiKey = (): string => {
  try { return localStorage.getItem(KEY_STORAGE) ?? ''; } catch { return ''; }
};
export const saveApiKey = (key: string) => {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch { /* 保存できない環境では毎回入力 */ }
};

const vec = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false };
const obj = (kind: string, props: Record<string, unknown>) => ({
  type: 'object',
  properties: { kind: { type: 'string', enum: [kind] }, layer: { type: 'string' }, ...props },
  required: ['kind', 'layer', ...Object.keys(props)],
  additionalProperties: false,
});

/** 出力の JSON スキーマ（AiAction と同じ形） */
export const ACTION_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    actions: {
      type: 'array',
      items: {
        anyOf: [
          obj('line', { from: vec, to: vec }),
          obj('polyline', { points: { type: 'array', items: vec }, closed: { type: 'boolean' } }),
          obj('rect', { origin: vec, width: { type: 'number' }, height: { type: 'number' } }),
          obj('circle', { center: vec, radius: { type: 'number' } }),
          obj('arc', { center: vec, radius: { type: 'number' }, startDeg: { type: 'number' }, endDeg: { type: 'number' } }),
          obj('text', { position: vec, text: { type: 'string' }, height: { type: 'number' } }),
          obj('dimension', { from: vec, to: vec, offset: { type: 'number' }, orientation: { type: 'string', enum: ['aligned', 'horizontal', 'vertical'] } }),
          obj('hatch', { points: { type: 'array', items: vec }, pattern: { type: 'string', enum: ['solid', 'lines', 'cross', 'dots'] } }),
        ],
      },
    },
  },
  required: ['summary', 'actions'],
  additionalProperties: false,
};

const SYSTEM = `あなたは日本の土木・外構工事向け2D CAD「SEKONO CAD」の作図アシスタントです。
利用者の日本語の指示を、編集可能なCAD図形データ（actions）に変換します。画像は作りません。

座標と単位:
- 座標・長さはすべて mm。X は右、Y は上が正。角度は度で、反時計回り、右向きが 0°。
- rect は origin（左下）と width・height。円弧は startDeg から endDeg へ反時計回り。
- text の height は文字高（mm）。既定の大きさでよい場合は 0。
- dimension の offset は寸法線の測定線からの離れ（mm）。horizontal は下側に負の値、vertical は右側に正の値が見やすい。

レイヤー: 図形の種類が分かる名前を使う。既存レイヤーがあればその名前を優先。
例: 駐車場, 区画線, 土間コンクリート, アスファルト舗装, 砕石, ブロック塀, フェンス, 側溝, 縁石, 排水管, 植栽, 建物, 外形線, 中心線, 寸法, 文字

外構の標準寸法（指示が無い場合）: 駐車区画 2,500×5,000mm、車路 幅 5,000mm、ブロック 400×200mm、U字溝 幅 300mm。
舗装・土間などの範囲には rect と同じ範囲の hatch も付ける（コンクリート=lines、アスファルト=cross、砕石=dots）。

位置の指定が無いときは、既存図形の範囲の右側（2,000mm 空ける）に置く。
寸法は指示があるときだけ付ける。分からない値は推測しすぎず、summary に仮定した内容を日本語で書く。
数量（面積・体積・金額）は計算しない。図形だけを返す。`;

export interface ClaudeResult { actions: AiAction[]; summary: string; errors: string[] }

/** Claude に指示を送り、検証済みの AiAction を返す */
export const parseWithClaude = async (
  instruction: string,
  opts: { apiKey: string; layers: string[]; extents: BBox | null; signal?: AbortSignal; fetch?: typeof fetch },
): Promise<ClaudeResult> => {
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, ...(opts.fetch ? { fetch: opts.fetch } : {}) });
  const context = [
    `既存レイヤー: ${opts.layers.join(', ')}`,
    `既存図形の範囲(mm): ${opts.extents ? `X ${Math.round(opts.extents.minX)}〜${Math.round(opts.extents.maxX)}, Y ${Math.round(opts.extents.minY)}〜${Math.round(opts.extents.maxY)}` : 'なし（空の図面。原点 0,0 から作図）'}`,
  ].join('\n');
  const res = await client.beta.messages.create(
    {
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ACTION_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: `${context}\n\n指示: ${instruction}` }],
    },
    { signal: opts.signal },
  );
  if (res.stop_reason === 'refusal') throw new Error('Claude がこの指示への応答を控えました。指示の言い方を変えてください。');
  if (res.stop_reason === 'max_tokens') throw new Error('応答が長すぎて途中で切れました。指示を分けてください。');
  const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  let data: { summary?: unknown; actions?: unknown };
  try { data = JSON.parse(text); } catch { throw new Error('Claude の応答を読み取れませんでした'); }
  const { actions, errors } = validateActions(data.actions);
  return { actions, summary: typeof data.summary === 'string' ? data.summary : '', errors };
};

/** エラーを利用者向けの日本語に */
export const claudeErrorMessage = (e: unknown): string => {
  if (e instanceof Anthropic.AuthenticationError) return 'API キーが正しくありません';
  if (e instanceof Anthropic.PermissionDeniedError) return 'この API キーでは利用できません';
  if (e instanceof Anthropic.RateLimitError) return '利用回数の上限に達しました。しばらく待ってから再実行してください';
  if (e instanceof Anthropic.APIConnectionError) return 'Claude API に接続できません（ネットワークを確認してください）';
  if (e instanceof Anthropic.APIError) return `Claude API エラー（${e.status ?? ''}）: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
};
