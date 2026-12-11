import { describe, expect, it } from 'vitest';
import type { Markup, MarkupType, ValvePosition } from '@/model/types';
import { MATCH_REACH, scoreAi } from './scoreAi';

let n = 0;
function mk(type: MarkupType, x: number, y: number, o: { imported?: boolean; page?: number; valvePosition?: ValvePosition } = {}): Markup {
  n++;
  return { id: `m${n}`, type, page: o.page ?? 1, points: [{ x, y }], tag: '', ...o };
}

describe('scoring the AI against an engineer marked-up drawing', () => {
  it('needs the engineer items imported on the page', () => {
    const ai = [mk('valve', 100, 100)];
    expect(scoreAi([mk('valve', 100, 100)], ai, 1)).toBeNull();
    expect(scoreAi([mk('valve', 100, 100, { imported: true, page: 2 })], ai, 1)).toBeNull();
  });

  it('scores an AI that placed nothing as finding none', () => {
    expect(scoreAi([mk('vent', 100, 100, { imported: true })], [], 1)).toMatchObject({ matched: 0, found: 0, right: 0 });
  });

  it('counts found, missed and extra items per kind, each paired once with the nearest', () => {
    const engineer = [
      mk('valve', 100, 100, { imported: true, valvePosition: 'open' }),
      mk('valve', 200, 100, { imported: true, valvePosition: 'closed' }),
      mk('blind', 400, 100, { imported: true }),
      mk('vent', 600, 100, { imported: true }),
      // Placed by hand, and notes: not the reference.
      mk('drain', 800, 100),
      mk('callout', 100, 100, { imported: true }),
    ];
    const ai = [
      // Both valves (one set the wrong way), two blinds near the one, no vent, a drain.
      mk('valve', 110, 105, { valvePosition: 'open' }),
      mk('valve', 195, 98, { valvePosition: 'open' }),
      mk('blind', 405, 100),
      mk('blind', 415, 100),
      mk('drain', 800, 100),
      mk('valve', 300, 100, { page: 2 }),
    ];
    const score = scoreAi(engineer, ai, 1);
    expect(score).not.toBeNull();
    if (!score) return;
    const row = (t: MarkupType) => score.rows.find((r) => r.type === t);
    expect(row('valve')).toMatchObject({ reference: 2, suggested: 2, matched: 2, missed: 0, extra: 0 });
    expect(row('blind')).toMatchObject({ reference: 1, suggested: 2, matched: 1, missed: 0, extra: 1 });
    expect(row('vent')).toMatchObject({ reference: 1, suggested: 0, matched: 0, missed: 1, extra: 0 });
    expect(row('drain')).toMatchObject({ reference: 0, suggested: 1, matched: 0, missed: 0, extra: 1 });
    expect(row('gauge')).toBeUndefined();
    expect(score).toMatchObject({ reference: 4, suggested: 5, matched: 3, positionsAgree: 1, positionsChecked: 2 });
    expect(score.found).toBeCloseTo(0.75);
    expect(score.right).toBeCloseTo(0.6);
  });

  it('leaves a valve whose position the engineer did not mark out of the position check', () => {
    const engineer = [mk('valve', 100, 100, { imported: true, valvePosition: 'closed' })];
    engineer[0].positionUnmarked = true;
    expect(scoreAi(engineer, [mk('valve', 100, 100, { valvePosition: 'open' })], 1)).toMatchObject({ matched: 1, positionsAgree: 0, positionsChecked: 0 });
  });

  it('does not pair items further apart than the reach', () => {
    const score = scoreAi([mk('gauge', 100, 100, { imported: true })], [mk('gauge', 100 + MATCH_REACH + 1, 100)], 1);
    expect(score?.rows).toEqual([{ type: 'gauge', reference: 1, suggested: 1, matched: 0, missed: 1, extra: 1 }]);
  });
});
