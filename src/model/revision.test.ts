import { describe, expect, it } from 'vitest';
import { compareRevisions, currentRevisionComments, firstRevision, nextRevision, revisionMarks, revisionRows, revisionStamp } from './revision';
import { makeDemoJobs } from './seed';
import type { Markup } from './types';

describe('nextRevision', () => {
  it.each([
    ['A', 'B'],
    ['B', 'C'],
    ['Z', 'AA'],
    ['AZ', 'BA'],
    ['ZZ', 'AAA'],
    ['b', 'C'],
    ['0', '1'],
    ['9', '10'],
    ['', 'A'],
  ])('%s goes to %s', (from, to) => {
    expect(nextRevision(from)).toBe(to);
  });
});

describe('revision table', () => {
  const [hydro, n2] = makeDemoJobs();

  it('starts with the first issue', () => {
    expect(revisionRows(hydro, 'GPPSL')).toEqual([
      { rev: 'A', at: '2026-11-10T08:00:00.000Z', description: 'First issue for review', by: 'GPPSL' },
    ]);
  });

  it('adds client comments and approvals in order', () => {
    expect(revisionRows(n2, 'GPPSL').map((r) => [r.rev, r.description, r.by])).toEqual([
      ['A', 'First issue for review', 'GPPSL'],
      ['B', 'Client comment: Route the purge vent to the flare knock-out drum, not to atmosphere.', 'Client'],
      ['B', 'Approved', 'O. Adeyemi'],
    ]);
  });

  it('only clouds comments raised at the current revision', () => {
    expect(currentRevisionComments(n2)).toHaveLength(1);
    expect(currentRevisionComments({ ...n2, revision: 'C' })).toHaveLength(0);
  });
});

describe('revision marks on markups', () => {
  const job = makeDemoJobs()[0];
  const mk = (id: string, rev?: string): Markup => ({ id, type: 'blind', page: 1, points: [{ x: 0, y: 0 }], tag: id, ...(rev ? { rev } : {}) });

  it('stamps nothing at the first issue, then the job revision', () => {
    expect(firstRevision({ revision: 'C' })).toBe('A');
    expect(firstRevision({ revision: '2' })).toBe('0');
    expect(revisionStamp({ revision: 'A' })).toBeUndefined();
    expect(revisionStamp({ revision: '0' })).toBeUndefined();
    expect(revisionStamp({ revision: 'B' })).toBe('B');
  });

  it('orders revisions as they are issued', () => {
    expect(['AA', 'C', 'A', 'Z', 'B'].sort(compareRevisions)).toEqual(['A', 'B', 'C', 'Z', 'AA']);
    expect(['10', '2', '0'].sort(compareRevisions)).toEqual(['0', '2', '10']);
  });

  it('clouds markups of the current revision and keeps only the triangle on earlier ones', () => {
    const marks = revisionMarks({ ...job, revision: 'C', markups: [mk('first'), mk('b', 'B'), mk('c', 'C')], history: [] });
    expect(marks).toEqual([
      { markupId: 'b', rev: 'B', cloud: false },
      { markupId: 'c', rev: 'C', cloud: true },
    ]);
  });

  it('clouds a markup a client comment refers to at the current revision', () => {
    const marks = revisionMarks({
      ...job,
      revision: 'C',
      markups: [mk('first'), mk('b', 'B')],
      history: [
        { kind: 'comment', rev: 'C', at: '2026-12-01T09:00:00Z', text: 'Move B2', markupId: 'b' },
        { kind: 'comment', rev: 'C', at: '2026-12-01T09:00:00Z', text: 'Gone', markupId: 'deleted' },
      ],
    });
    expect(marks).toEqual([{ markupId: 'b', rev: 'C', cloud: true, comment: 'Move B2' }]);
  });
});
