import type { Vec2 } from '../geometry/vec';
import type { BBox } from '../geometry/viewport';
import type { HatchPattern } from '../model/types';
import type { AiAction } from './actions';

/**
 * 日本語の作図指示を AiAction に変換する「ルール解析」（オフラインで動作・外部送信なし）。
 * 例:「駐車場を3台 幅2.5m 奥行5m」「土間コンクリート 6m×4m」「ブロック塀 延長12m 右へ」
 *     「半径1.5mの円を 5000,3000 に」「長さ10mの線を上へ」「文字「駐車場計画図」」
 * 単位が無い数値は、100以下なら m、それより大きければ mm とみなす（確認画面に注記）。
 */

export interface ParseContext {
  /** 既存図形の範囲（無ければ null）。位置の指定が無いときは、その右側に配置する */
  extents: BBox | null;
}

export interface ParseResult {
  actions: AiAction[];
  /** 解釈の注記（単位の仮定など） */
  notes: string[];
  /** 解釈できなかった文 */
  unrecognized: string[];
}

const KANJI: Record<string, number> = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** 「十二」「三百五十」などの簡単な漢数字を算用数字に */
const kanjiToNumber = (s: string): string =>
  s.replace(/[〇一二三四五六七八九十百千]+/g, (k) => {
    if (/^[〇一二三四五六七八九]+$/.test(k) && k.length > 1) return [...k].map((c) => KANJI[c]).join('');
    let total = 0, cur = 0;
    for (const c of k) {
      if (c in KANJI) cur = KANJI[c];
      else {
        const mul = c === '十' ? 10 : c === '百' ? 100 : 1000;
        total += (cur || 1) * mul;
        cur = 0;
      }
    }
    return String(total + cur);
  });

export const normalize = (s: string): string =>
  kanjiToNumber(s.normalize('NFKC'))
    .replace(/[ｘX✕✖＊*]/g, '×')
    .replace(/(\d)\s*x\s*(\d)/g, '$1×$2')
    .replace(/[−–—]/g, '-');

const NUM = '(-?\\d+(?:\\.\\d+)?)';
const UNIT = '\\s*(mm|ミリメートル|ミリ|cm|センチメートル|センチ|メートル|メーター|m)?';

class Ctx {
  notes = new Set<string>();
  toMm(n: string, unit: string | undefined): number {
    const v = parseFloat(n);
    if (unit) {
      if (unit.startsWith('mm') || unit.startsWith('ミリ')) return v;
      if (unit.startsWith('cm') || unit.startsWith('センチ')) return v * 10;
      return v * 1000;
    }
    if (Math.abs(v) <= 100) { this.notes.add(`単位の無い「${n}」は ${n}m とみなしました`); return v * 1000; }
    return v;
  }
}

const findLen = (s: string, c: Ctx, keys: string): number | null => {
  const m = s.match(new RegExp(`(?:${keys})\\s*(?:は|が|を|:)?\\s*${NUM}${UNIT}`));
  return m ? c.toMm(m[1], m[2]) : null;
};

/** 「6m×4m」「6×4m」形式の大きさ */
const findSize = (s: string, c: Ctx): { w: number; h: number } | null => {
  const m = s.match(new RegExp(`${NUM}${UNIT}\\s*×\\s*${NUM}${UNIT}`));
  if (m) {
    const u = m[2] ?? m[4];
    return { w: c.toMm(m[1], m[2] ?? u), h: c.toMm(m[3], m[4] ?? u) };
  }
  const w = findLen(s, c, '幅|横|間口');
  const h = findLen(s, c, '奥行き|奥行|縦|高さ|長さ');
  if (w !== null && h !== null) return { w, h };
  return null;
};

/** 位置：「(5000,3000)に」「x=5000 y=3000」「原点」 */
const findPosition = (s: string, c: Ctx): Vec2 | null => {
  if (/原点/.test(s)) return { x: 0, y: 0 };
  const m = s.match(new RegExp(`[\\(（]?\\s*${NUM}${UNIT}\\s*[,，、]\\s*${NUM}${UNIT}\\s*[\\)）]?\\s*(?:に|から|を中心|を起点|の位置|を左下)`));
  if (m) return { x: m[2] ? c.toMm(m[1], m[2]) : parseFloat(m[1]), y: m[4] ? c.toMm(m[3], m[4]) : parseFloat(m[3]) };
  const xy = s.match(new RegExp(`x\\s*[=＝:]\\s*${NUM}${UNIT}.*?y\\s*[=＝:]\\s*${NUM}${UNIT}`, 'i'));
  if (xy) return { x: xy[2] ? c.toMm(xy[1], xy[2]) : parseFloat(xy[1]), y: xy[4] ? c.toMm(xy[3], xy[4]) : parseFloat(xy[3]) };
  return null;
};

/** 方向（度）。右=0 上=90 左=180 下=270、「30度」 */
const findAngle = (s: string): number => {
  const d = s.match(/(-?\d+(?:\.\d+)?)\s*(?:度|°)/);
  if (d) return parseFloat(d[1]);
  if (/(右|東)/.test(s)) return 0;
  if (/(上|北)/.test(s)) return 90;
  if (/(左|西)/.test(s)) return 180;
  if (/(下|南)/.test(s)) return 270;
  return 0;
};

const findCount = (s: string, units: string): number => {
  const m = s.match(new RegExp(`(\\d+)\\s*(?:${units})`));
  return m ? Math.max(1, Math.min(200, parseInt(m[1], 10))) : 1;
};

const polar = (p: Vec2, len: number, deg: number): Vec2 => {
  const r = (deg * Math.PI) / 180;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { x: round(p.x + len * Math.cos(r)), y: round(p.y + len * Math.sin(r)) };
};

const MATERIALS: { re: RegExp; layer: string; pattern: HatchPattern }[] = [
  { re: /アスファルト|アスコン/, layer: 'アスファルト舗装', pattern: 'cross' },
  { re: /砕石|砂利/, layer: '砕石', pattern: 'dots' },
  { re: /コンクリート|土間|コン舗装/, layer: '土間コンクリート', pattern: 'lines' },
];

const LINEAR: { re: RegExp; layer: string }[] = [
  { re: /ブロック塀|ブロック積み|ブロック/, layer: 'ブロック塀' },
  { re: /フェンス/, layer: 'フェンス' },
  { re: /U字溝|側溝/, layer: '側溝' },
  { re: /縁石|地先境界/, layer: '縁石' },
  { re: /排水管|配管|管路|VU|塩ビ管/, layer: '排水管' },
];

/** 指示文を解析する */
export const parseInstruction = (input: string, ctx: ParseContext): ParseResult => {
  const c = new Ctx();
  const actions: AiAction[] = [];
  const unrecognized: string[] = [];
  const text = normalize(input);
  const sentences = text.split(/[。\n]|、?(?:次に|それから|続けて)/).map((t) => t.trim()).filter(Boolean);

  // 位置の指定が無いときの配置点：既存図形（と今回作る図形）の右側
  let box: BBox | null = ctx.extents ? { ...ctx.extents } : null;
  const nextOrigin = (): Vec2 => (box ? { x: Math.round(box.maxX + 2000), y: Math.round(box.minY) } : { x: 0, y: 0 });
  const grow = (pts: Vec2[]) => {
    for (const p of pts) {
      box = box ? { minX: Math.min(box.minX, p.x), minY: Math.min(box.minY, p.y), maxX: Math.max(box.maxX, p.x), maxY: Math.max(box.maxY, p.y) } : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
    }
  };
  const push = (a: AiAction, pts: Vec2[]) => { actions.push(a); grow(pts); };
  const rectPts = (o: Vec2, w: number, h: number): Vec2[] => [o, { x: o.x + w, y: o.y }, { x: o.x + w, y: o.y + h }, { x: o.x, y: o.y + h }];
  const withDims = (s: string) => /寸法/.test(s);
  const addRectDims = (o: Vec2, w: number, h: number) => {
    const off = Math.max(500, Math.min(w, h) * 0.15);
    push({ kind: 'dimension', layer: '寸法', from: o, to: { x: o.x + w, y: o.y }, offset: -off, orientation: 'horizontal' }, [{ x: o.x, y: o.y - off * 1.5 }]);
    push({ kind: 'dimension', layer: '寸法', from: { x: o.x + w, y: o.y }, to: { x: o.x + w, y: o.y + h }, offset: off, orientation: 'vertical' }, [{ x: o.x + w + off * 1.5, y: o.y }]);
  };

  for (const s of sentences) {
    const pos = findPosition(s, c);
    const quoted = s.match(/[「『"“](.+?)[」』"”]/);

    if (/駐車/.test(s)) {
      // 駐車場：N台を横に並べる（既定 2.5m × 5.0m）
      const n = findCount(s, '台|区画');
      const size = findSize(s, c) ?? { w: 2500, h: 5000 };
      if (!findSize(s, c)) c.notes.add('駐車区画は 幅2.5m × 奥行5.0m（標準）で作図しました');
      const o = pos ?? nextOrigin();
      for (let i = 0; i < n; i++) {
        const oi = { x: o.x + size.w * i, y: o.y };
        push({ kind: 'rect', layer: '駐車場', origin: oi, width: size.w, height: size.h }, rectPts(oi, size.w, size.h));
      }
      push({ kind: 'dimension', layer: '寸法', from: o, to: { x: o.x + size.w * n, y: o.y }, offset: -1000, orientation: 'horizontal' }, [{ x: o.x, y: o.y - 1500 }]);
      push({ kind: 'dimension', layer: '寸法', from: { x: o.x + size.w * n, y: o.y }, to: { x: o.x + size.w * n, y: o.y + size.h }, offset: 1000, orientation: 'vertical' }, [{ x: o.x + size.w * n + 1500, y: o.y }]);
      push({ kind: 'text', layer: '文字', position: { x: o.x + 300, y: o.y + size.h + 400 }, text: `駐車場 ${n}台`, height: 0 }, [{ x: o.x, y: o.y + size.h + 1200 }]);
    } else if (MATERIALS.some((mt) => mt.re.test(s)) && findSize(s, c)) {
      const mt = MATERIALS.find((x) => x.re.test(s))!;
      const size = findSize(s, c)!;
      const o = pos ?? nextOrigin();
      const pts = rectPts(o, size.w, size.h);
      push({ kind: 'rect', layer: mt.layer, origin: o, width: size.w, height: size.h }, pts);
      push({ kind: 'hatch', layer: mt.layer, points: pts, pattern: mt.pattern }, []);
      if (withDims(s)) addRectDims(o, size.w, size.h);
    } else if (LINEAR.some((l) => l.re.test(s))) {
      const l = LINEAR.find((x) => x.re.test(s))!;
      const len = findLen(s, c, '延長|長さ|全長') ?? (() => { const m = s.match(new RegExp(`${NUM}${UNIT}`)); return m ? c.toMm(m[1], m[2]) : null; })();
      if (len === null || len <= 0) { unrecognized.push(`${s}（延長が分かりません）`); continue; }
      const o = pos ?? nextOrigin();
      const to = polar(o, len, findAngle(s));
      push({ kind: 'line', layer: l.layer, from: o, to }, [o, to]);
      if (withDims(s)) push({ kind: 'dimension', layer: '寸法', from: o, to, offset: 800, orientation: 'aligned' }, []);
    } else if (/円/.test(s) && !/円弧/.test(s)) {
      const r = findLen(s, c, '半径|R') ?? ((d) => (d === null ? null : d / 2))(findLen(s, c, '直径|φ|Φ'));
      if (r === null || r <= 0) { unrecognized.push(`${s}（半径が分かりません）`); continue; }
      const n = findCount(s, '個|つ');
      const gap = findLen(s, c, '間隔|ピッチ') ?? r * 3;
      const start = pos ?? ((o) => ({ x: o.x + r, y: o.y + r }))(nextOrigin());
      for (let i = 0; i < n; i++) {
        const ce = { x: start.x + gap * i, y: start.y };
        push({ kind: 'circle', layer: /植栽|木/.test(s) ? '植栽' : '外形線', center: ce, radius: r }, [{ x: ce.x - r, y: ce.y - r }, { x: ce.x + r, y: ce.y + r }]);
      }
    } else if (/長方形|四角|矩形|正方形|敷地|建物/.test(s)) {
      let size = findSize(s, c);
      if (!size && /正方形/.test(s)) { const a = findLen(s, c, '一辺|辺') ?? (() => { const m = s.match(new RegExp(`${NUM}${UNIT}`)); return m ? c.toMm(m[1], m[2]) : null; })(); if (a) size = { w: a, h: a }; }
      if (!size) { unrecognized.push(`${s}（大きさが分かりません。例: 6m×4m）`); continue; }
      const n = findCount(s, '個|つ|棟');
      const gap = findLen(s, c, '間隔') ?? 1000;
      const o = pos ?? nextOrigin();
      const layer = /敷地/.test(s) ? '外形線' : /建物/.test(s) ? '建物' : '外形線';
      for (let i = 0; i < n; i++) {
        const oi = { x: o.x + (size.w + gap) * i, y: o.y };
        push({ kind: 'rect', layer, origin: oi, width: size.w, height: size.h }, rectPts(oi, size.w, size.h));
        if (withDims(s)) addRectDims(oi, size.w, size.h);
      }
    } else if (/線/.test(s)) {
      const len = findLen(s, c, '長さ|延長') ?? (() => { const m = s.match(new RegExp(`${NUM}${UNIT}\\s*の`)); return m ? c.toMm(m[1], m[2]) : null; })();
      if (len === null || len <= 0) { unrecognized.push(`${s}（長さが分かりません）`); continue; }
      const o = pos ?? nextOrigin();
      const to = polar(o, len, findAngle(s));
      push({ kind: 'line', layer: /中心/.test(s) ? '中心線' : '外形線', from: o, to }, [o, to]);
      if (withDims(s)) push({ kind: 'dimension', layer: '寸法', from: o, to, offset: 800, orientation: 'aligned' }, []);
    } else if (quoted || /文字|テキスト|タイトル|図面名/.test(s)) {
      const t = quoted?.[1] ?? s.replace(/(を)?(文字|テキスト|タイトル|図面名)(で|を)?(書いて|書く|入れて|入力|記入|追加)?(して|ください)?/g, '').trim();
      if (!t) { unrecognized.push(s); continue; }
      const o = pos ?? (box ? { x: Math.round(box.minX), y: Math.round(box.maxY + 1500) } : { x: 0, y: 0 });
      push({ kind: 'text', layer: '文字', position: o, text: t, height: 0 }, [o]);
    } else {
      unrecognized.push(s);
    }
  }
  return { actions, notes: [...c.notes], unrecognized };
};
