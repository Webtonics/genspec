import { describe, expect, it } from 'vitest';
import type { Drawing, Markup } from '@/model/types';
import { normalizeRotation, pageTurn, symbolScale, turnMarkups, turnPoint, withPageTurn } from './sheet';

const drawing: Drawing = { fileName: 'scan.pdf', pdfBase64: 'AAAA', pageCount: 3 };
const A3_PORTRAIT = { width: 842, height: 1191 };

describe('sheet turns', () => {
  it('normalises any angle to a quarter turn', () => {
    expect([0, 90, 180, 270, 360, -90, 450, 89].map(normalizeRotation)).toEqual([0, 90, 180, 270, 0, 270, 90, 90]);
  });

  it('stores a turn per page and drops it again at zero', () => {
    const once = withPageTurn(drawing, 2, 90);
    expect(once.turns).toEqual({ 2: 90 });
    expect(pageTurn(once, 2)).toBe(90);
    expect(pageTurn(once, 1)).toBe(0);
    const round = withPageTurn(withPageTurn(once, 2, 360), 1, 0);
    expect(round).toEqual(drawing);
    expect(round).not.toHaveProperty('turns');
    expect(pageTurn(undefined, 1)).toBe(0);
  });

  it('moves a point with the sheet: the top-left corner goes to the top-right', () => {
    expect(turnPoint({ x: 0, y: 0 }, A3_PORTRAIT)).toEqual({ x: 1191, y: 0 });
    expect(turnPoint({ x: 842, y: 1191 }, A3_PORTRAIT)).toEqual({ x: 0, y: 842 });
  });

  it('comes back to the start after four turns', () => {
    let p = { x: 123.4, y: 456.7 };
    let size = A3_PORTRAIT;
    for (let i = 0; i < 4; i++) {
      p = turnPoint(p, size);
      size = { width: size.height, height: size.width };
    }
    expect(p).toEqual({ x: 123.4, y: 456.7 });
  });
});

describe('turning markups with their sheet', () => {
  const m = (id: string, type: Markup['type'], page: number, x: number, y: number, extra: Partial<Markup> = {}): Markup => ({
    id,
    type,
    page,
    points: [{ x, y }],
    tag: id,
    ...extra,
  });
  const markups: Markup[] = [
    m('MV-1', 'valve', 1, 100, 200),
    m('MV-2', 'valve', 1, 300, 400, { rotation: 90 }),
    m('V1', 'vent', 1, 50, 60),
    m('B1', 'blind', 2, 10, 20),
    { id: 'N1', type: 'callout', page: 1, points: [{ x: 10, y: 20 }, { x: 40, y: 50 }], tag: 'N1', text: 'Corroded bolts' },
  ];
  const turned = turnMarkups(markups, 1, A3_PORTRAIT);

  it('keeps each markup on its spot of the drawing', () => {
    expect(turned[0].points).toEqual([{ x: 991, y: 100 }]);
    expect(turned[4].points).toEqual([
      { x: 1171, y: 10 },
      { x: 1141, y: 40 },
    ]);
  });

  it('turns valves, blinds and joints with their pipe, leaves vents upright', () => {
    expect(turned[0].rotation).toBe(90);
    expect(turned[1]).not.toHaveProperty('rotation');
    expect(turned[2]).not.toHaveProperty('rotation');
  });

  it('turns fittings and off-sheet connectors with a direction through all four quarters', () => {
    const directed: Markup[] = [
      m('OS-1', 'offSheet', 1, 10, 10, { rotation: 270 }),
      m('FT-1', 'fitting', 1, 10, 10, { fitting: 'reducer', rotation: 90 }),
      m('FT-2', 'fitting', 1, 10, 10, { fitting: 'cut', rotation: 90 }),
      m('TI-01', 'tieIn', 1, 10, 10),
    ];
    const [os, reducer, cut, tieIn] = turnMarkups(directed, 1, A3_PORTRAIT);
    expect(os).not.toHaveProperty('rotation');
    expect(reducer.rotation).toBe(180);
    expect(cut).not.toHaveProperty('rotation');
    expect(tieIn).not.toHaveProperty('rotation');
  });

  it('leaves other pages alone, and returns the same array when the page has none', () => {
    expect(turned[3]).toBe(markups[3]);
    expect(turnMarkups(markups, 3, A3_PORTRAIT)).toBe(markups);
  });
});

describe('symbol scale', () => {
  it('defaults to standard and stays within sensible limits', () => {
    expect(symbolScale(undefined)).toBe(1);
    expect(symbolScale({ symbolScale: 0.5 })).toBe(0.5);
    expect(symbolScale({ symbolScale: 0 })).toBe(1);
    expect(symbolScale({ symbolScale: 9 })).toBe(2);
  });
});
