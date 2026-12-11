import { afterEach, describe, expect, it } from 'vitest';
import type { Job, Markup } from '@/model/types';
import { calloutText, houseCallout, makeDefaultHousePractice, scopeColour, withHouseDefaults } from '@/rules/housePractice';
import { carryLineup, freezeLineup, lineupFrozen, lineupNumbers } from './lineup';
import { createMarkup, updateMarkup } from './ops';
import { lineupBadge, symbolPrims } from './shapes';
import { retag, setIsolationPrefix } from './tags';

const OPTS = { prefix: 'v', lateSuffix: true };

function valves(): Markup[] {
  let markups: Markup[] = [];
  const add = (page: number, x: number, type: 'valve' | 'dbb' | 'vent' = 'valve') => {
    markups = createMarkup(markups, { type, page, points: [{ x, y: 100 }] }).markups;
  };
  add(1, 100);
  add(1, 300);
  add(1, 500, 'vent');
  add(2, 100, 'dbb');
  add(2, 400);
  return markups;
}

const numbers = (markups: Markup[], frozen: boolean, opts = OPTS) => {
  const map = lineupNumbers(markups, frozen, opts);
  return markups.map((m) => map.get(m.id) ?? '-');
};

describe('valve line-up numbers', () => {
  it('numbers valves and double block and bleeds in placement order across every sheet', () => {
    expect(numbers(valves(), false)).toEqual(['v1', 'v2', '-', 'v3', 'v4']);
  });

  it('keeps a typed number and numbers the rest around it', () => {
    const ms = valves();
    const typed = updateMarkup(ms, ms[1].id, { lineupNo: 'v1' });
    expect(numbers(typed, false)).toEqual(['v2', 'v1', '-', 'v3', 'v4']);
  });

  it('freezes the numbers, then gives a late valve the nearest number with a letter', () => {
    const placed = valves();
    const issued = freezeLineup(placed, lineupNumbers(placed, false, OPTS));
    expect(issued.map((m) => m.lineupNo ?? '-')).toEqual(['v1', 'v2', '-', 'v3', 'v4']);
    expect(freezeLineup(issued, lineupNumbers(issued, true, OPTS))).toBe(issued);

    // Two valves added near v2 on sheet 1, one on a new sheet 3 with no numbered valves.
    let later = issued;
    for (const [page, x] of [
      [1, 320],
      [1, 280],
      [3, 50],
    ]) {
      later = createMarkup(later, { type: 'valve', page, points: [{ x, y: 100 }] }).markups;
    }
    expect(numbers(later, true)).toEqual(['v1', 'v2', '-', 'v3', 'v4', 'v2a', 'v2b', 'v5']);
    // Without letters, late valves continue after the highest number.
    expect(numbers(later, true, { prefix: 'v', lateSuffix: false })).toEqual(['v1', 'v2', '-', 'v3', 'v4', 'v5', 'v6', 'v7']);
  });

  it('is frozen once the pack has been approved, even after a client comment', () => {
    const job = { status: 'FOR REVIEW', history: [] } as Pick<Job, 'status' | 'history'>;
    expect(lineupFrozen(job)).toBe(false);
    expect(lineupFrozen({ status: 'APPROVED' })).toBe(true);
    expect(
      lineupFrozen({
        status: 'FOR REVIEW',
        history: [
          { kind: 'approval', rev: 'A', at: '2026-12-01T10:00:00Z', by: 'A. Engineer' },
          { kind: 'comment', rev: 'B', at: '2026-12-02T10:00:00Z', text: 'Move the vent.' },
        ],
      }),
    ).toBe(true);
  });

  it('carries frozen numbers onto an older saved state for undo', () => {
    const ms = valves();
    const frozen = freezeLineup(ms, lineupNumbers(ms, false, OPTS));
    const older = ms.slice(0, 2);
    expect(carryLineup(frozen)(older).map((m) => m.lineupNo)).toEqual(['v1', 'v2']);
  });

  it('draws the number in a box on the pipe before the valve, and open valves green in the house colours', () => {
    const badge = lineupBadge({ type: 'valve' }, 'v12');
    expect(badge.box[0] + badge.box[2]).toBeLessThan(-11.5);
    expect(badge.text).toMatchObject({ text: 'v12', anchor: 'middle', ink: 'instrument' });
    const fills = (valveColours: boolean, valvePosition: 'open' | 'closed') =>
      symbolPrims({ type: 'valve', valvePosition }, { valveColours }).map((p) => (p.k === 'poly' ? p.fill : undefined));
    expect(fills(true, 'open')).toEqual(['open', 'open']);
    expect(fills(true, 'closed')).toEqual(['markup', 'markup']);
    expect(fills(false, 'open')).toEqual(['sheet', 'sheet']);
  });
});

describe('house practice', () => {
  afterEach(() => setIsolationPrefix('B'));

  it('numbers spades and blinds in one series with the house prefix', () => {
    const ms = createMarkup(createMarkup([], { type: 'blind', page: 1, points: [{ x: 0, y: 0 }] }).markups, {
      type: 'blind',
      page: 1,
      points: [{ x: 9, y: 0 }],
    }).markups;
    expect(ms.map((m) => m.tag)).toEqual(['B1', 'B2']);
    expect(setIsolationPrefix('SP')).toBe(true);
    expect(setIsolationPrefix(' SP ')).toBe(false);
    expect(retag(ms).map((m) => m.tag)).toEqual(['SP1', 'SP2']);
    // A tag typed by hand stays.
    expect(retag(updateMarkup(ms, ms[0].id, { tag: 'SP A' })).map((m) => m.tag)).toEqual(['SP A', 'SP1']);
  });

  it('words callouts and picks scope colours per section', () => {
    expect(calloutText('Install a spade {tag}', 'SP3')).toBe('Install a spade SP3');
    expect(calloutText('Vent point {tag}, to be open during venting', 'V1')).toBe('Vent point V1, to be open during venting');
    const hp = { scopeColours: ['#C0FF00', '#00D1FF'] };
    expect([0, 1, 2].map((i) => scopeColour(hp, i))).toEqual(['#C0FF00', '#00D1FF', '#C0FF00']);
  });

  it('words the callout for each point the house way', () => {
    const hp = makeDefaultHousePractice();
    const water = { medium: 'inhibited water' };
    expect(houseCallout(hp, { type: 'blind', tag: 'SP3' }, water)).toBe('Install a spade SP3');
    expect(houseCallout(hp, { type: 'blind', tag: 'SP5' }, { ...water, blindType: 'Blind flange' })).toBe('Install a blind SP5');
    expect(houseCallout(hp, { type: 'fill', tag: 'F1' }, water)).toBe('Fill point F1');
    expect(houseCallout(hp, { type: 'fill', tag: 'F1' }, { medium: 'nitrogen' })).toBe('Nitrogen injection point F1');
    expect(houseCallout(hp, { type: 'recorder', tag: 'PR-101' }, water)).toBe('Instrument point PR-101');
    expect(houseCallout(hp, { type: 'valve', tag: 'MV-101' }, water)).toBeNull();
    expect(houseCallout({ callouts: { ...hp.callouts, vent: ' ' } }, { type: 'vent', tag: 'V1' }, water)).toBeNull();
  });

  it('fills fields missing from a profile saved by an older version with the defaults', () => {
    const hp = withHouseDefaults({ lineupPrefix: 'V-', callouts: { spade: 'Fit spade {tag}' } as never });
    expect(hp.lineupPrefix).toBe('V-');
    expect(hp.callouts.spade).toBe('Fit spade {tag}');
    expect(hp.callouts.blind).toBe('Install a blind {tag}');
    expect(hp.valveColours).toBe(true);
    expect(hp.scopeColours[0]).toBe('#C0FF00');
  });
});
