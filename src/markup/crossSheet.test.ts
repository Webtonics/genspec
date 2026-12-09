import { describe, expect, it } from 'vitest';
import type { Markup } from '@/model/types';
import { SHEET_CHECK_TONES, checkOffSheet, isSheetProblem } from './crossSheet';

const os = (tag: string, page: number, extra: Partial<Markup> = {}): Markup => ({
  id: tag,
  type: 'offSheet',
  page,
  points: [{ x: 100, y: 100 }],
  tag,
  ...extra,
});

describe('cross-sheet checks', () => {
  it('leaves a connector to another drawing unchecked, and asks for a name when it has none', () => {
    expect(checkOffSheet([], os('OS-1', 1, { text: 'DEC-EXP-PID-2002' }), 3).status).toBe('otherDrawing');
    const unnamed = checkOffSheet([], os('OS-1', 1), 3);
    expect(unnamed).toMatchObject({ status: 'unnamed', label: 'Name the drawing or page it continues on' });
    expect(isSheetProblem(unnamed.status)).toBe(false);
  });

  it('matches a connector with the one on the other page pointing back', () => {
    const a = os('OS-1', 1, { toPage: 2 });
    const b = os('OS-2', 2, { toPage: 1 });
    const markups = [a, b, os('OS-3', 2, { toPage: 3 })];
    expect(checkOffSheet(markups, a, 3)).toMatchObject({ status: 'matched', label: 'Matches OS-2 on page 2', partner: b });
    expect(checkOffSheet(markups, b, 3).partner).toBe(a);
    expect(SHEET_CHECK_TONES.matched).toBe('green');
  });

  it('flags a connector with no end on the page it points to', () => {
    const a = os('OS-1', 1, { toPage: 2 });
    // OS-2 is on page 2 but leads on to page 3, not back here.
    const check = checkOffSheet([a, os('OS-2', 2, { toPage: 3 })], a, 3);
    expect(check).toMatchObject({ status: 'missing', label: 'No connector on page 2 points back here' });
    expect(check.partner).toBeUndefined();
    expect(isSheetProblem(check.status)).toBe(true);
    expect(SHEET_CHECK_TONES.missing).toBe('red');
  });

  it('flags a connector to its own page or to a page the drawing does not have', () => {
    expect(checkOffSheet([], os('OS-1', 2, { toPage: 2 }), 3).status).toBe('ownPage');
    expect(checkOffSheet([], os('OS-1', 1, { toPage: 4 }), 3)).toMatchObject({ status: 'noPage', label: 'Page 4 is not in this drawing' });
  });

  it('pairs ends by line when several lines cross between the same two pages', () => {
    const a = os('OS-1', 1, { toPage: 2, line: '16"-SW-4808-03' });
    const b = os('OS-2', 1, { toPage: 2, line: '16"-SW-4808-04' });
    const c = os('OS-3', 2, { toPage: 1, line: '16"-SW-4808-04' });
    const d = os('OS-4', 2, { toPage: 1, line: '16" -sw-4808-03' });
    const markups = [a, b, c, d];
    expect(checkOffSheet(markups, a, 2).partner).toBe(d);
    expect(checkOffSheet(markups, b, 2).partner).toBe(c);
    // An end with no line named still pairs.
    const e = os('OS-5', 1, { toPage: 2, line: '6"-N-001' });
    expect(checkOffSheet([e, os('OS-6', 2, { toPage: 1 })], e, 2).status).toBe('matched');
    // Lines on both sides, none the same: nothing there carries this line.
    expect(checkOffSheet([e, c, d], e, 2)).toMatchObject({ status: 'missing', label: 'No connector on page 2 carries line 6"-N-001' });
  });

  it('flags a line number that differs from the one end there, as with a mistyped digit', () => {
    const a = os('OS-1', 1, { toPage: 2, line: '16"-SW-4803-03' });
    const b = os('OS-2', 2, { toPage: 1, line: '16"-SW-4808-03' });
    const check = checkOffSheet([a, b], a, 2);
    expect(check).toMatchObject({ status: 'lineDiffers', label: 'Line differs from OS-2 on page 2 (16"-SW-4808-03)', partner: b });
    expect(SHEET_CHECK_TONES.lineDiffers).toBe('amber');
    expect(isSheetProblem(check.status)).toBe(true);
  });
});
