import { describe, expect, it } from 'vitest';
import { FITTING_KINDS } from '@/model/options';
import type { FittingKind, Point } from '@/model/types';
import type { SymbolType } from './ops';
import { type Prim, fittingSizeLabel, fmtSize, rotatedBox, symbolBox, symbolPrims, symbolTexts } from './shapes';
import { newLineLabel, removalBox, removalHatch } from './symbols';

const SYMBOLS: SymbolType[] = ['blind', 'vent', 'drain', 'fill', 'gauge', 'recorder', 'valve', 'joint', 'dbb', 'tieIn', 'offSheet', 'newMark'];

/** Every point a primitive paints, stroke width included (butt caps unless round). */
function paintedPoints(prim: Prim): Point[] {
  const half = (prim.k === 'line' ? prim.w : prim.stroke ? (prim.w ?? 1) : 0) / 2;
  if (prim.k === 'circle') {
    const r = prim.r + half;
    return [
      { x: prim.c.x - r, y: prim.c.y - r },
      { x: prim.c.x + r, y: prim.c.y + r },
    ];
  }
  const pts = prim.k === 'line' ? [prim.a, prim.b] : prim.pts;
  const out: Point[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1] ?? pts[i - 1] ?? a;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const n = { x: (-(b.y - a.y) / len) * half, y: ((b.x - a.x) / len) * half };
    out.push({ x: a.x + n.x, y: a.y + n.y }, { x: a.x - n.x, y: a.y - n.y });
    if (prim.round) out.push({ x: a.x - half, y: a.y - half }, { x: a.x + half, y: a.y + half });
  }
  return out;
}

function expectInsideBox(type: SymbolType, fitting?: FittingKind) {
  const [x, y, w, h] = symbolBox(type, fitting);
  for (const prim of symbolPrims({ type, fitting, valvePosition: 'closed' })) {
    for (const p of paintedPoints(prim)) {
      expect(p.x, `${type} ${fitting ?? ''} x`).toBeGreaterThanOrEqual(x - 0.05);
      expect(p.x, `${type} ${fitting ?? ''} x`).toBeLessThanOrEqual(x + w + 0.05);
      expect(p.y, `${type} ${fitting ?? ''} y`).toBeGreaterThanOrEqual(y - 0.05);
      expect(p.y, `${type} ${fitting ?? ''} y`).toBeLessThanOrEqual(y + h + 0.05);
    }
  }
}

describe('symbol shapes shared by the studio and the export', () => {
  it.each(SYMBOLS)('%s is drawn inside its hit box', (type) => expectInsideBox(type));

  it.each(FITTING_KINDS)('the %s fitting is drawn inside its hit box', (kind) => expectInsideBox('fitting', kind));

  it('fills a valve when closed and leaves it open when open', () => {
    const fills = (valvePosition: 'open' | 'closed') =>
      symbolPrims({ type: 'valve', valvePosition }).map((p) => (p.k === 'line' ? undefined : p.fill));
    expect(fills('closed')).toEqual(['markup', 'markup']);
    expect(fills('open')).toEqual(['sheet', 'sheet']);
  });

  it('shows the bleed of a double block and bleed open while the block valves are closed', () => {
    const fills = (valvePosition: 'open' | 'closed') =>
      symbolPrims({ type: 'dbb', valvePosition })
        .filter((p): p is Extract<Prim, { k: 'poly' }> => p.k === 'poly')
        .map((p) => p.fill);
    // Four block valve halves, then the two halves of the bleed valve.
    expect(fills('closed')).toEqual(['markup', 'markup', 'markup', 'markup', 'sheet', 'sheet']);
    expect(fills('open')).toEqual(['sheet', 'sheet', 'sheet', 'sheet', 'markup', 'markup']);
  });

  it('turns a box through all four quarters', () => {
    expect(rotatedBox('offSheet', 0)).toEqual([-14, -7, 28, 14]);
    expect(rotatedBox('offSheet', 90)).toEqual([-7, -14, 14, 28]);
    expect(rotatedBox('offSheet', 180)).toEqual([-14, -7, 28, 14]);
    expect(rotatedBox('fitting', 180, 1, 'reducingTee')).toEqual([-11, -3, 22, 15]);
    expect(rotatedBox('fitting', 270, 2, 'reducingTee')).toEqual([-24, -22, 30, 44]);
  });
});

describe('symbol texts', () => {
  it('puts the valve tag and state where they always were', () => {
    expect(symbolTexts({ type: 'valve', tag: 'MV-101', valvePosition: 'closed' })).toMatchObject([
      { text: 'MV-101', x: 0, y: -10.5, anchor: 'middle', halo: true },
      { text: 'CLOSED', x: 0, y: 16, size: 5.6 },
    ]);
    expect(symbolTexts({ type: 'valve', tag: 'MV-101', valvePosition: 'open', rotation: 90 })).toMatchObject([
      { text: 'MV-101', x: 10, y: -2, anchor: 'start' },
      { text: 'OPEN', x: 10, y: 6.5 },
    ]);
  });

  it('prints where an off-sheet connector leads and the line it carries', () => {
    const texts = (extra: object) => symbolTexts({ type: 'offSheet', tag: 'OS-1', ...extra }).map((t) => t.text);
    expect(texts({})).toEqual(['OS-1']);
    expect(texts({ toPage: 2 })).toEqual(['Sheet 2']);
    expect(texts({ toPage: 2, text: 'DEC-EXP-PID-2002', line: '16"-SW-4808-03' })).toEqual(['DEC-EXP-PID-2002', '16"-SW-4808-03']);
    // The line goes under the flag, or beside it below the drawing number on a vertical line.
    const [above, under] = symbolTexts({ type: 'offSheet', tag: 'OS-1', text: 'A', line: 'L' });
    expect(under.y).toBeGreaterThan(above.y);
    const [beside, next] = symbolTexts({ type: 'offSheet', tag: 'OS-1', text: 'A', line: 'L', rotation: 90 });
    expect(next.x).toBe(beside.x);
    expect(next.y).toBeGreaterThan(beside.y);
  });

  it('prints a new valve with its size before the tag', () => {
    expect(symbolTexts({ type: 'valve', tag: 'MV-201', size: '12', valvePosition: 'open' }).map((t) => t.text)).toEqual(['12" MV-201', 'OPEN']);
  });

  it('writes the instrument and tie-in numbers inside their bubbles', () => {
    expect(symbolTexts({ type: 'gauge', tag: 'PI-101' }).map((t) => [t.text, t.y, t.ink, t.halo])).toEqual([
      ['PI', -19.8, 'instrument', false],
      ['101', -12.6, 'instrument', false],
    ]);
    expect(symbolTexts({ type: 'tieIn', tag: 'TI-01' }).map((t) => [t.text, t.ink])).toEqual([
      ['TI', 'markup'],
      ['01', 'markup'],
    ]);
  });

  it('labels a double block and bleed with its size, tag, state and bleed size', () => {
    const texts = symbolTexts({ type: 'dbb', tag: 'DBB-1', size: '30', size2: '1', valvePosition: 'closed' }).map((t) => t.text);
    expect(texts).toEqual(['30" DBB-1', 'CLOSED', '1" bleed']);
  });

  it('labels fittings with their sizes and no tag', () => {
    expect(symbolTexts({ type: 'fitting', fitting: 'reducingTee', tag: 'FT-1', size: '30', size2: '16' }).map((t) => t.text)).toEqual([
      '30" x 16"',
    ]);
    expect(symbolTexts({ type: 'fitting', fitting: 'cut', tag: 'FT-2' })).toEqual([]);
    // Above the fitting on a horizontal line, to its right on a vertical one.
    const [above] = symbolTexts({ type: 'fitting', fitting: 'reducer', tag: 'FT-1', size: '16' });
    expect(above).toMatchObject({ x: 0, y: -10, anchor: 'middle' });
    const [beside] = symbolTexts({ type: 'fitting', fitting: 'reducer', tag: 'FT-1', size: '16', rotation: 90 });
    expect(beside).toMatchObject({ x: 10, anchor: 'start' });
  });

  it('prints the new construction marker bare, as the engineers draw it', () => {
    expect(symbolTexts({ type: 'newMark', tag: 'NC-1', size: '16' })).toEqual([]);
  });

  it('prints where an off-sheet connector continues, or its tag until that is typed', () => {
    expect(symbolTexts({ type: 'offSheet', tag: 'OS-1', text: 'DEC-EXP-PID-2002' })[0].text).toBe('DEC-EXP-PID-2002');
    expect(symbolTexts({ type: 'offSheet', tag: 'OS-1' })[0].text).toBe('OS-1');
  });

  it('formats sizes as inches', () => {
    expect(fmtSize('16')).toBe('16"');
    expect(fmtSize('1-1/2')).toBe('1-1/2"');
    expect(fmtSize('2"')).toBe('2"');
    expect(fmtSize(' ')).toBe('');
    expect(fittingSizeLabel({ size: '', size2: '16' })).toBe('16"');
  });
});

describe('new pipe and removal', () => {
  it('labels a new pipe with its size unless the line number already carries it', () => {
    expect(newLineLabel({ tag: 'NL-1', size: '16' })).toBe('16" NL-1');
    expect(newLineLabel({ tag: '16"-SW-001', size: '16' })).toBe('16"-SW-001');
    expect(newLineLabel({ tag: 'NL-2' })).toBe('NL-2');
  });

  it('takes the removal box from two corners clicked in any order', () => {
    expect(removalBox([{ x: 300, y: 200 }, { x: 100, y: 260 }])).toEqual({ x: 100, y: 200, width: 200, height: 60 });
  });

  it('hatches the removal box at 45 degrees, inside the box', () => {
    const corners = [{ x: 100, y: 200 }, { x: 300, y: 260 }];
    const hatch = removalHatch(corners, 7);
    expect(hatch.length).toBeGreaterThan(30);
    for (const [a, b] of hatch) {
      for (const p of [a, b]) {
        expect(p.x).toBeGreaterThanOrEqual(100);
        expect(p.x).toBeLessThanOrEqual(300);
        expect(p.y).toBeGreaterThanOrEqual(200);
        expect(p.y).toBeLessThanOrEqual(260);
      }
      expect(a.x + a.y).toBeCloseTo(b.x + b.y, 6);
    }
    expect(removalHatch([{ x: 5, y: 5 }, { x: 5, y: 80 }])).toEqual([]);
  });
});
