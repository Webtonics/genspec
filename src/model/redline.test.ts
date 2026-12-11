import { describe, expect, it } from 'vitest';
import { createMarkup, updateMarkup } from '@/markup/ops';
import { parseNps } from '@/rules/pipeSizes';
import { addSectionsFromLines, lineDifferences, parseLength, redlineLines, sectionFromLines } from './redline';
import { makeDemoJobs } from './seed';
import type { Job, Markup } from './types';

describe('reading sizes and lengths typed on the redline', () => {
  it('reads nominal sizes as inches', () => {
    expect(['16', '16"', '1-1/2', '1 1/2', '3/4', '1.5', ' 8 '].map(parseNps)).toEqual([16, 16, 1.5, 1.5, 0.75, 1.5, 8]);
    expect(['', 'abc', '0', '12 x 8', undefined].map(parseNps)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it('reads lengths in metres', () => {
    expect(['85', '1,250', '85 m', '85.5'].map(parseLength)).toEqual([85, 1250, 85, 85.5]);
    expect(['', 'about 80', '0', undefined].map(parseLength)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('new lines become test sections', () => {
  // A new 8" line with a tie-in where it starts, a new valve on it and a joint already in
  // TP-012; an existing 16" line marked new with no length yet; a valve far from both.
  let markups: Markup[] = [];
  const add = (init: Parameters<typeof createMarkup>[1], patch: Parameters<typeof updateMarkup>[2] = {}) => {
    const r = createMarkup(markups, init);
    markups = updateMarkup(r.markups, r.markup.id, patch);
    return r.markup.id;
  };
  const pipe = add({ type: 'newLine', page: 1, points: [{ x: 600, y: 360 }, { x: 600, y: 250 }, { x: 760, y: 250 }] }, { size: '8' });
  const tieIn = add({ type: 'tieIn', page: 1, points: [{ x: 602, y: 362 }] }, { size: '8', tieInType: 'welded' });
  const valve = add({ type: 'valve', page: 1, points: [{ x: 700, y: 252 }], isNew: true });
  const joint = add({ type: 'joint', page: 1, points: [{ x: 740, y: 250 }], sectionId: 'demo-sec-tp012' });
  const marker = add({ type: 'newMark', page: 1, points: [{ x: 320, y: 388 }] }, { size: '16' });
  const far = add({ type: 'valve', page: 1, points: [{ x: 100, y: 600 }] });
  const note = add({ type: 'callout', page: 1, points: [{ x: 602, y: 300 }, { x: 640, y: 280 }] });
  const job: Job = { ...makeDemoJobs()[0], markups };
  const fields = { [pipe]: { lengthM: '120' } };

  it('lists each new line with its size, length and section', () => {
    const lines = redlineLines(job, fields);
    expect(lines.map((l) => [l.markup.tag, l.nps, l.lengthM, l.section])).toEqual([
      ['NL-1', 8, 120, undefined],
      ['NC-1', 16, undefined, undefined],
    ]);
  });

  const result = addSectionsFromLines(job, [pipe, marker], fields);
  const sectionOf = (id: string) => result.markups.find((m) => m.id === id)?.sectionId;

  it('adds one section per line, named on from the job, with its size and length', () => {
    expect(result.added.map((s) => s.name)).toEqual(['TP-014', 'TP-015']);
    expect(result.sections.map((s) => s.name)).toEqual(['TP-012', 'TP-013', 'TP-014', 'TP-015']);
    expect(result.added[0]).toMatchObject({ nps: 8, odMm: 219.1, wtMm: 8.18, lengthM: 120, designPressureBarg: 0, maxAllowableTestBarg: 0 });
    // No length typed yet: 0 m, so the calculations ask for it.
    expect(result.added[1]).toMatchObject({ nps: 16, odMm: 406.4, wtMm: 9.53, lengthM: 0 });
  });

  it('puts each line, and the items on it with no section, in its new section', () => {
    expect(sectionOf(pipe)).toBe(result.added[0].id);
    expect(sectionOf(tieIn)).toBe(result.added[0].id);
    expect(sectionOf(valve)).toBe(result.added[0].id);
    expect(sectionOf(marker)).toBe(result.added[1].id);
    // Already in a section, away from the line, or not a symbol: left alone.
    expect(sectionOf(joint)).toBe('demo-sec-tp012');
    expect(sectionOf(far)).toBeUndefined();
    expect(sectionOf(note)).toBeUndefined();
  });

  it('adds only the lines asked for, and never a line twice', () => {
    expect(addSectionsFromLines(job, [marker], fields).added.map((s) => s.nps)).toEqual([16]);
    const again = addSectionsFromLines({ ...job, sections: result.sections, markups: result.markups }, [pipe, marker], fields);
    expect(again.added).toEqual([]);
    expect(again.markups).toBe(result.markups);
  });

  it('says where a section and its lines disagree, and how to bring it back in line', () => {
    const linked: Job = { ...job, sections: result.sections, markups: result.markups };
    const section = result.added[0];
    const lines = (j: Job, f: typeof fields) => redlineLines(j, f).filter((l) => l.section?.id === section.id);
    expect(lineDifferences(section, lines(linked, fields))).toEqual([]);

    const resized: Job = { ...linked, markups: updateMarkup(linked.markups, pipe, { size: '10' }) };
    const longer = { [pipe]: { lengthM: '150' } };
    expect(lineDifferences(section, lines(resized, longer))).toEqual(['the line is 10 in, the section 8 in', 'the line is 150 m, the section 120 m']);
    expect(sectionFromLines(lines(resized, longer), section)).toEqual({ nps: 10, odMm: 273.1, wtMm: 9.27, lengthM: 150 });

    // Two lines in one section: their lengths add up.
    const both: Job = { ...linked, markups: updateMarkup(linked.markups, marker, { sectionId: section.id }) };
    const withMarker = { ...fields, [marker]: { lengthM: '30' } };
    expect(lineDifferences(section, lines(both, withMarker))).toEqual([
      'its new lines are 8 in and 16 in, one size per section',
      'its new lines add up to 150 m, the section 120 m',
    ]);
  });
});
