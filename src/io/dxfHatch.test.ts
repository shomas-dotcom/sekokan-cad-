import { describe, expect, it } from 'vitest';
import { parseHatchGroups } from './dxfHatch';
import { importDxf, guessUnitlessFactor, guessDrawingScale } from './dxfImport';
import { entityArea } from '../quantity/area';
import type { Entity } from '../model/types';

/** DXF のテキスト（コードと値を交互に）を作る */
const dxfText = (body: (string | number)[]) => ['0', 'SECTION', '2', 'ENTITIES', ...body.map(String), '0', 'ENDSEC', '0', 'EOF'].join('\n');
const g = (pairs: (string | number)[]) => {
  const out: { code: number; value: string | number }[] = [];
  for (let i = 0; i < pairs.length; i += 2) out.push({ code: Number(pairs[i]), value: pairs[i + 1] });
  return out;
};

/** 外周 10m×10m（折れ線）＋中抜き 2m×2m（線分の辺）の塗りつぶし */
const HATCH_WITH_HOLE = [
  0, 'HATCH', 8, '舗装', 62, 3, 10, 0, 20, 0, 30, 0, 2, 'SOLID', 70, 1, 71, 0, 91, 2,
  92, 3, 72, 0, 73, 1, 93, 4, 10, 0, 20, 0, 10, 10000, 20, 0, 10, 10000, 20, 10000, 10, 0, 20, 10000, 97, 0,
  92, 16, 93, 4,
  72, 1, 10, 4000, 20, 4000, 11, 6000, 21, 4000,
  72, 1, 10, 6000, 20, 4000, 11, 6000, 21, 6000,
  72, 1, 10, 6000, 20, 6000, 11, 4000, 21, 6000,
  72, 1, 10, 4000, 20, 6000, 11, 4000, 21, 4000, 97, 0,
  75, 0, 76, 1, 98, 0,
];

describe('DXF の HATCH 読込', () => {
  it('折れ線の境界・線分の辺・中抜きを読み取る', () => {
    const h = parseHatchGroups(g(HATCH_WITH_HOLE.slice(2)));
    expect(h.solid).toBe(true);
    expect(h.layer).toBe('舗装');
    expect(h.paths).toHaveLength(2);
    expect(h.paths[0].points).toHaveLength(4);
    expect(h.paths[1].points).toHaveLength(4);
  });

  it('中抜きを差し引いた面積になり、色・レイヤーも取り込む', () => {
    const { doc, skipped } = importDxf(dxfText(HATCH_WITH_HOLE));
    expect(skipped.HATCH).toBeUndefined();
    const h = doc.entities.find((e) => e.type === 'hatch') as Extract<Entity, { type: 'hatch' }>;
    expect(h.pattern).toBe('solid');
    expect(h.boundary.kind === 'polygon' && h.boundary.holes).toHaveLength(1);
    expect(entityArea(h)).toBeCloseTo(100_000_000 - 4_000_000); // 96㎡
    expect(h.color).toBe('#00ff00');
    expect(doc.layers.find((l) => l.id === h.layerId)!.name).toBe('舗装');
  });

  it('円弧の辺（反時計回り・時計回り）とふくらみ付き折れ線を点列にする', () => {
    // 半径 1000 の円を 2 つの半円の辺で表す（上半分は反時計回り、下半分は時計回りで記録）
    const h = parseHatchGroups(g([
      2, 'ANSI31', 70, 0, 91, 2,
      92, 1, 93, 2,
      72, 2, 10, 0, 20, 0, 40, 1000, 50, 0, 51, 180, 73, 1,
      72, 2, 10, 0, 20, 0, 40, 1000, 50, 180, 51, 360, 73, 1, 97, 0,
      92, 2, 72, 1, 73, 1, 93, 2, 10, 5000, 20, 0, 42, 1, 10, 7000, 20, 0, 42, 1, 97, 0,
      75, 0, 76, 1, 52, 30, 41, 2, 77, 0, 78, 1, 53, 45, 43, 0, 44, 0, 45, -2, 46, 2, 79, 0,
    ]));
    expect(h.solid).toBe(false);
    expect(h.angle).toBe(30);
    expect(h.scale).toBe(2);
    const circle = h.paths[0].points;
    const area = (pts: { x: number; y: number }[]) => Math.abs(pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0) / 2);
    expect(area(circle) / (Math.PI * 1000 * 1000)).toBeGreaterThan(0.99);
    expect(circle.every((p) => Math.abs(Math.hypot(p.x, p.y) - 1000) < 1e-6)).toBe(true);
    // ふくらみ 1 = 半円 ×2 → 半径 1000 の円
    expect(area(h.paths[1].points) / (Math.PI * 1000 * 1000)).toBeGreaterThan(0.99);
  });
});

describe('DXF の図形ごとの色', () => {
  it('ByLayer は省略、色番号・RGB はその色、ByBlock はブロック参照の色', () => {
    const text = [
      '0', 'SECTION', '2', 'BLOCKS',
      '0', 'BLOCK', '2', 'B1', '10', '0', '20', '0', '70', '0',
      '0', 'LINE', '8', '0', '62', '0', '10', '0', '20', '0', '11', '100', '21', '0',
      '0', 'ENDBLK',
      '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LINE', '8', 'A', '62', '256', '10', '0', '20', '0', '11', '1000', '21', '0',
      '0', 'LINE', '8', 'A', '62', '1', '10', '0', '20', '100', '11', '1000', '21', '100',
      '0', 'LINE', '8', 'A', '62', '5', '420', '16744448', '10', '0', '20', '200', '11', '1000', '21', '200',
      '0', 'INSERT', '8', 'A', '62', '3', '2', 'B1', '10', '0', '20', '300',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');
    const { doc } = importDxf(text);
    const lines = doc.entities.filter((e) => e.type === 'line') as Extract<Entity, { type: 'line' }>[];
    const at = (y: number) => lines.find((l) => l.p1.y === y)!;
    expect(at(0).color).toBeUndefined();
    expect(at(100).color).toBe('#ff0000');
    expect(at(200).color).toBe('#ff8000');
    expect(at(300).color).toBe('#00ff00');
  });
});

describe('単位なし図面の単位・縮尺の推定', () => {
  it('文字の高さが小さい（m で描かれた測量図など）なら m と判断', () => {
    expect(guessUnitlessFactor([0.3, 0.5, 0.6, 0.6, 2])).toBe(1000);
    expect(guessUnitlessFactor([250, 350, 350, 500, 700])).toBe(1);
    expect(guessUnitlessFactor([0.5])).toBe(1); // 文字が少なければ判断しない
  });
  it('単位なしで m の図面は mm に換算し、そのことを知らせる', () => {
    const texts = Array.from({ length: 6 }, (_, i) => ['0', 'TEXT', '8', 'T', '10', String(i), '20', '0', '40', '0.5', '1', `No.${i}`]).flat();
    const { doc, notes } = importDxf(dxfText([0, 'LINE', 8, 'A', 10, 0, 20, 0, 11, 12.5, 21, 0, ...texts]));
    const l = doc.entities.find((e) => e.type === 'line') as Extract<Entity, { type: 'line' }>;
    expect(l.p2.x).toBeCloseTo(12500);
    expect(notes.join()).toContain('1m');
  });
  it('文字の高さから縮尺を推定（用紙上 3mm 前後）', () => {
    expect(guessDrawingScale(Array(20).fill(600))).toBe(200);
    expect(guessDrawingScale(Array(20).fill(300))).toBe(100);
    expect(guessDrawingScale(Array(20).fill(1500))).toBe(500);
    expect(guessDrawingScale([300])).toBeNull();
  });
  it('文字の位置合わせ（中央・右寄せ）は 11 番の点を基準にする', () => {
    const { doc } = importDxf(dxfText([0, 'TEXT', 8, 'T', 10, 0, 20, 0, 11, 1000, 21, 500, 40, 100, 1, 'AB', 72, 1, 73, 0]));
    const t = doc.entities.find((e) => e.type === 'text') as Extract<Entity, { type: 'text' }>;
    expect(t.position.x).toBeLessThan(1000);
    expect(t.position.y).toBeCloseTo(500);
  });
});
