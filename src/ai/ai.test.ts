import { describe, expect, it } from 'vitest';
import { parseInstruction, normalize } from './ruleParser';
import { actionsToOperations, validateActions } from './actions';
import { createEmptyDocument } from '../model/factory';
import { applyOperations } from '../model/operations';
import { entityArea, entityLength } from '../quantity';

const ctx = { extents: null };

describe('AI作図：ルール解析（日本語 → 編集可能なCADデータ）', () => {
  it('全角・漢数字を正規化', () => {
    expect(normalize('３台　幅２.５ｍ')).toBe('3台 幅2.5m');
    expect(normalize('駐車場を三台')).toBe('駐車場を3台');
    expect(normalize('十二メートル')).toBe('12メートル');
  });

  it('駐車場3台：2.5m×5.0m の長方形3つ＋寸法＋文字', () => {
    const r = parseInstruction('駐車場を3台', ctx);
    const rects = r.actions.filter((a) => a.kind === 'rect');
    expect(rects).toHaveLength(3);
    for (const a of rects) if (a.kind === 'rect') { expect(a.width).toBe(2500); expect(a.height).toBe(5000); expect(a.layer).toBe('駐車場'); }
    expect(rects.map((a) => (a.kind === 'rect' ? a.origin.x : 0))).toEqual([0, 2500, 5000]);
    const dims = r.actions.filter((a) => a.kind === 'dimension');
    expect(dims).toHaveLength(2);
    expect(r.actions.some((a) => a.kind === 'text' && a.text === '駐車場 3台')).toBe(true);
  });

  it('土間コンクリート 6m×4m 寸法付き：面積 24m² の閉じた図形とハッチング', () => {
    const r = parseInstruction('土間コンクリート 6m×4m 寸法付き', ctx);
    const doc = createEmptyDocument();
    const { operations, newLayers, entities } = actionsToOperations(r.actions, doc);
    expect(newLayers).toContain('土間コンクリート');
    const after = applyOperations(doc, operations);
    const rect = entities.find((e) => e.type === 'polyline')!;
    expect(entityArea(rect)).toBeCloseTo(24_000_000, 6); // mm²
    expect(entities.some((e) => e.type === 'hatch')).toBe(true);
    expect(entities.filter((e) => e.type === 'dimension')).toHaveLength(2);
    expect(after.entities).toHaveLength(entities.length);
    expect(after.layers.find((l) => l.name === '土間コンクリート')).toBeTruthy();
  });

  it('ブロック塀 延長12m 上へ：長さ 12,000mm の線', () => {
    const r = parseInstruction('ブロック塀 延長12m 上へ', ctx);
    expect(r.actions).toHaveLength(1);
    const a = r.actions[0];
    expect(a.kind).toBe('line');
    if (a.kind !== 'line') return;
    expect(a.layer).toBe('ブロック塀');
    expect(a.to).toEqual({ x: 0, y: 12000 });
  });

  it('単位：mm・cm・単位なし（100以下は m とみなし注記）', () => {
    expect((parseInstruction('長さ3000mmの線', ctx).actions[0] as { to: { x: number } }).to.x).toBe(3000);
    expect((parseInstruction('長さ250cmの線', ctx).actions[0] as { to: { x: number } }).to.x).toBe(2500);
    const r = parseInstruction('長さ5の線', ctx);
    expect((r.actions[0] as { to: { x: number } }).to.x).toBe(5000);
    expect(r.notes.join()).toContain('5m とみなしました');
  });

  it('円：半径・直径・位置指定', () => {
    const r = parseInstruction('半径1.5mの円を 5000,3000 に', ctx);
    expect(r.actions[0]).toMatchObject({ kind: 'circle', radius: 1500, center: { x: 5000, y: 3000 } });
    const d = parseInstruction('直径600mmの円を原点に', ctx);
    expect(d.actions[0]).toMatchObject({ kind: 'circle', radius: 300, center: { x: 0, y: 0 } });
  });

  it('角度指定の線（30度・長さ10m）', () => {
    const r = parseInstruction('長さ10mの線を30度で', ctx);
    const a = r.actions[0];
    if (a.kind !== 'line') throw new Error();
    expect(Math.hypot(a.to.x - a.from.x, a.to.y - a.from.y)).toBeCloseTo(10000, 3);
    expect(Math.atan2(a.to.y, a.to.x) * 180 / Math.PI).toBeCloseTo(30, 3);
  });

  it('複数の指示・既存図形の右側に配置', () => {
    const r = parseInstruction('長方形 4m×3m。次に 文字「物置」', { extents: { minX: 0, minY: 0, maxX: 10000, maxY: 5000 } });
    expect(r.actions[0]).toMatchObject({ kind: 'rect', origin: { x: 12000, y: 0 } });
    expect(r.actions[1]).toMatchObject({ kind: 'text', text: '物置' });
  });

  it('解釈できない文は図形にせず返す', () => {
    const r = parseInstruction('いい感じにして', ctx);
    expect(r.actions).toHaveLength(0);
    expect(r.unrecognized).toEqual(['いい感じにして']);
  });
});

describe('AI作図：外部データの検証と変換', () => {
  it('不正な値は除外し、正しいものだけ変換', () => {
    const { actions, errors } = validateActions([
      { kind: 'line', layer: '外形線', from: { x: 0, y: 0 }, to: { x: 1000, y: 0 } },
      { kind: 'circle', layer: 'x', center: { x: 0, y: 0 }, radius: -5 },
      { kind: 'image', url: 'http://...' },
      { kind: 'rect', layer: '', origin: { x: 0, y: 0 }, width: 'abc', height: 1 },
    ]);
    expect(actions).toHaveLength(1);
    expect(errors).toHaveLength(3);
    const doc = createEmptyDocument();
    const { operations, newLayers } = actionsToOperations(actions, doc);
    expect(newLayers).toEqual([]); // 既存レイヤー「外形線」を使う
    const after = applyOperations(doc, operations);
    expect(entityLength(after.entities[0])).toBe(1000);
  });
});
