import { describe, expect, it } from 'vitest';
import {
  compareRevisions,
  currentRevisionComments,
  deletedMarks,
  firstRevision,
  issueSnapshot,
  markupEdits,
  nextRevision,
  revisionChanges,
  revisionMarks,
  revisionRows,
  revisionStamp,
} from './revision';
import { makeDemoJobs } from './seed';
import type { Job, Markup } from './types';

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

describe('edits and deletions after an issue', () => {
  const job = makeDemoJobs()[0];
  const mk = (id: string, o: Partial<Markup> = {}): Markup => ({ id, type: 'blind', page: 1, points: [{ x: 100, y: 100 }], tag: id.toUpperCase(), ...o });
  const valve = (id: string, o: Partial<Markup> = {}) => mk(id, { type: 'valve', valvePosition: 'open', ...o });

  it('describes what changed in plain words', () => {
    const v = valve('mv1');
    expect(markupEdits(v, { ...v }, job)).toEqual([]);
    // A nudge within two points is not a move.
    expect(markupEdits(v, { ...v, points: [{ x: 101, y: 101 }] }, job)).toEqual([]);
    expect(markupEdits(v, { ...v, tag: 'MV-9', points: [{ x: 140, y: 100 }], valvePosition: 'closed' }, job)).toEqual([
      'tag changed from MV1',
      'moved',
      'now closed, was open',
    ]);
    const line = mk('nl', { type: 'newLine', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], size: '12' });
    expect(markupEdits(line, { ...line, points: [...line.points, { x: 100, y: 50 }], size: '16' }, job)).toEqual(['redrawn', 'size 12" to 16"']);
    const section = job.sections[0];
    expect(markupEdits(v, { ...v, sectionId: section.id, notes: 'Check the flange' }, job)).toEqual([`now in ${section.name}`, 'notes changed']);
  });

  it('does not count a line-up number written on at approval, only a changed one', () => {
    const v = valve('mv1');
    expect(markupEdits(v, { ...v, lineupNo: 'v1' }, job)).toEqual([]);
    expect(markupEdits({ ...v, lineupNo: 'v1' }, { ...v, lineupNo: 'v2' }, job)).toEqual(['line-up number v1 to v2']);
  });

  // Issued at A, then at B (a valve closed, another deleted, a drain added), now at C.
  const atA = [valve('mv1'), valve('mv2'), mk('sp1')];
  const atB = [valve('mv1', { valvePosition: 'closed' }), mk('sp1'), mk('d1', { type: 'drain', rev: 'B' })];
  const atC = [valve('mv1', { valvePosition: 'closed', points: [{ x: 300, y: 100 }] }), mk('d1', { type: 'drain', rev: 'B' }), valve('draft', { aiDraft: true })];
  const revC: Job = {
    ...job,
    revision: 'C',
    markups: atC,
    issued: [
      { rev: 'A', at: '2026-11-12T16:00:00.000Z', markups: atA },
      { rev: 'B', at: '2026-11-20T09:00:00.000Z', markups: atB },
    ],
  };

  it('compares each revision with the markups as the one before it was issued', () => {
    const changes = revisionChanges(revC).map((c) => [c.rev, c.kind, c.markup.tag, c.kind === 'edited' ? c.what.join('; ') : '']);
    expect(changes).toEqual([
      ['B', 'edited', 'MV1', 'now closed, was open'],
      ['B', 'deleted', 'MV2', ''],
      ['C', 'edited', 'MV1', 'moved'],
      ['C', 'deleted', 'SP1', ''],
    ]);
    // Without the issued markups there is nothing to compare with.
    expect(revisionChanges({ ...revC, issued: undefined })).toEqual([]);
  });

  it('marks an edited markup with the latest revision that changed it', () => {
    expect(revisionMarks(revC)).toEqual([
      { markupId: 'd1', rev: 'B', cloud: false },
      { markupId: 'mv1', rev: 'C', cloud: true, change: 'moved' },
    ]);
  });

  it('clouds where a markup was, only while the revision that deleted it is current', () => {
    expect(deletedMarks(revC).map((d) => [d.rev, d.markup.tag])).toEqual([['C', 'SP1']]);
  });

  it('keeps the issued markups without AI drafts', () => {
    expect(issueSnapshot(revC, '2026-12-01T09:00:00.000Z')).toEqual({ rev: 'C', at: '2026-12-01T09:00:00.000Z', markups: atC.slice(0, 2) });
  });
});
