import * as excelModule from 'exceljs';
import { describe, expect, it } from 'vitest';
import { calculateJob } from '@/calc';
import { createMarkup, deleteMarkup, updateMarkup } from '@/markup/ops';
import { makeDemoJobs } from '@/model/seed';
import type { Job, Markup, MarkupType, Point, ValvePosition } from '@/model/types';
import { makeDefaultRules } from '@/rules';
import { LIST_BY_KEY, LIST_KEYS } from './definitions';
import {
  type FieldsByMarkup,
  buildLists,
  calibrationStatus,
  displayValue,
  editTarget,
  storedValue,
} from './buildLists';
import { HEADER_ROW, buildListsWorkbook, listsFileName, workbookClass } from './exportXlsx';

const TODAY = new Date(2026, 10, 13); // 13 Nov 2026

function jobWithMarkups(): Job {
  const job = makeDemoJobs()[0];
  let markups: Markup[] = [];
  const add = (type: MarkupType, at: Point, extra: { tag?: string; valvePosition?: ValvePosition } = {}) => {
    markups = createMarkup(markups, { type, page: 1, points: [at], sectionId: 'demo-sec-tp012', ...extra }).markups;
  };
  add('blind', { x: 430, y: 360 });
  add('blind', { x: 893, y: 360 });
  add('drain', { x: 770, y: 360 });
  add('vent', { x: 640, y: 360 });
  add('fill', { x: 470, y: 360 });
  add('valve', { x: 410, y: 360 }, { tag: 'MV-101' });
  add('valve', { x: 410, y: 200 }, { tag: 'MV-103', valvePosition: 'open' });
  add('joint', { x: 380, y: 360 });
  add('gauge', { x: 528, y: 360 });
  add('recorder', { x: 600, y: 360 });
  return { ...job, markups };
}

const job = jobWithMarkups();
const calc = calculateJob(job, makeDefaultRules());
const lists = buildLists(job, {}, calc, TODAY);
const col = (list: keyof typeof LIST_BY_KEY, key: string) => LIST_BY_KEY[list].columns.find((c) => c.key === key)!;

describe('rows come from the markups', () => {
  it('one row per markup of the listed types, in list order', () => {
    expect(lists.blinds.map((r) => r.values.tag)).toEqual(['B1', 'B2']);
    expect(lists.ventsDrains.map((r) => r.values.tag)).toEqual(['V1', 'D1']);
    expect(lists.lineup.map((r) => r.values.tag)).toEqual(['MV-101', 'MV-103', 'F1', 'V1', 'D1']);
    expect(lists.joints.map((r) => r.values.tag)).toEqual(['J-001']);
    expect(lists.instruments.map((r) => r.values.tag)).toEqual(['PI-101', 'PR-101']);
  });

  it('numbers rows and renumbers live when a markup is deleted', () => {
    const b1 = job.markups.find((m) => m.tag === 'B1')!;
    const after = buildLists({ ...job, markups: deleteMarkup(job.markups, b1.id) }, {}, calc, TODAY);
    expect(after.blinds.map((r) => [r.values.no, r.values.tag])).toEqual([['1', 'B1']]);
  });

  it('defaults sizes from the test section and marks them as defaults', () => {
    expect(lists.blinds[0].values.size).toBe('12');
    expect(lists.blinds[0].defaulted.size).toBe(true);
    expect(lists.ventsDrains[0].values).toMatchObject({ size: '2', purpose: 'High point vent', kind: 'Vent' });
    expect(lists.ventsDrains[1].values.purpose).toBe('Low point drain');
  });

  it('uses fields entered on the lists over the defaults', () => {
    const b1 = job.markups.find((m) => m.tag === 'B1')!;
    const fields: FieldsByMarkup = { [b1.id]: { size: '14', rating: 'ASME 600' } };
    const row = buildLists(job, fields, calc, TODAY).blinds[0];
    expect(row.values).toMatchObject({ size: '14', rating: 'ASME 600' });
    expect(row.defaulted.size).toBe(false);
  });
});

describe('valve line-up', () => {
  it('takes the test position of valves from the drawing, and starts fill and drain the same', () => {
    const [mv101, mv103] = lists.lineup;
    expect(mv101.values).toMatchObject({ item: 'Valve', fill: 'closed', test: 'closed', drain: 'closed' });
    expect(mv103.values).toMatchObject({ fill: 'open', test: 'open', drain: 'open' });
  });

  it('vents open to fill and drain, drains open only to drain, fill points open only to fill', () => {
    const byTag = Object.fromEntries(lists.lineup.map((r) => [r.values.tag, r.values]));
    expect(byTag.V1).toMatchObject({ fill: 'open', test: 'closed', drain: 'open' });
    expect(byTag.D1).toMatchObject({ fill: 'closed', test: 'closed', drain: 'open' });
    expect(byTag.F1).toMatchObject({ fill: 'open', test: 'closed', drain: 'closed' });
  });

  it('shows positions with their labels', () => {
    expect(displayValue(col('lineup', 'test'), lists.lineup[1], job)).toBe('Open');
    expect(displayValue(col('lineup', 'section'), lists.lineup[0], job)).toBe('TP-012');
  });

  it('carries each valve line-up number, editable on the valve only', () => {
    const [mv101, mv103] = lists.lineup.map((r) => r.markup);
    const numbered = buildLists(job, {}, calc, TODAY, new Map([[mv101.id, 'v1'], [mv103.id, 'v2']]));
    expect(numbered.lineup.map((r) => r.values.lineupNo)).toEqual(['v1', 'v2', '', '', '']);
    expect(lists.lineup[0].values.lineupNo).toBe('');
    expect(editTarget('lineup', col('lineup', 'lineupNo'), mv101)).toEqual({ kind: 'markup', field: 'lineupNo' });
    expect(editTarget('lineup', col('lineup', 'lineupNo'), lists.lineup[3].markup)).toBeNull();
  });
});

describe('where edits go', () => {
  const valve = lists.lineup[0].markup;
  const vent = lists.lineup[3].markup;

  it('tag, section and notes edit the markup itself', () => {
    expect(editTarget('blinds', col('blinds', 'tag'), valve)).toEqual({ kind: 'markup', field: 'tag' });
    expect(editTarget('blinds', col('blinds', 'section'), valve)).toEqual({ kind: 'markup', field: 'sectionId' });
    expect(editTarget('blinds', col('blinds', 'notes'), valve)).toEqual({ kind: 'markup', field: 'notes' });
  });

  it("a valve's test position is its state on the drawing; a vent's is a list field", () => {
    expect(editTarget('lineup', col('lineup', 'test'), valve)).toEqual({ kind: 'markup', field: 'valvePosition' });
    expect(editTarget('lineup', col('lineup', 'test'), vent)).toEqual({ kind: 'list' });
  });

  it('derived columns are read only', () => {
    expect(editTarget('instruments', col('instruments', 'calStatus'), valve)).toBeNull();
  });

  it('entering the default value clears the override, so the default keeps following the job', () => {
    expect(storedValue(lists.blinds[0], 'size', '12')).toBeUndefined();
    expect(storedValue(lists.blinds[0], 'size', '14')).toBe('14');
    expect(storedValue(lists.blinds[0], 'rating', '  ')).toBeUndefined();
  });
});

describe('design change lists', () => {
  // A redline: a new 12" pipe teeing off the export line through a reducing tee, a
  // double block and bleed and a new valve on it, a tie-in where it starts, an existing
  // line marked new with the red dot, and two marks that are not material. A second
  // tie-in is isolated by an existing valve and a blind; another existing valve is only
  // in the line-up.
  let markups: Markup[] = [];
  const add = (init: Parameters<typeof createMarkup>[1], patch: Parameters<typeof updateMarkup>[2] = {}) => {
    const r = createMarkup(markups, init);
    markups = updateMarkup(r.markups, r.markup.id, patch);
    return r.markup.id;
  };
  const pipe = add({ type: 'newLine', page: 1, points: [{ x: 600, y: 360 }, { x: 600, y: 250 }, { x: 760, y: 250 }] }, { tag: '12"-EXP-002', size: '12' });
  add({ type: 'fitting', page: 1, points: [{ x: 600, y: 360 }], fitting: 'reducingTee' }, { size: '12', size2: '8' });
  add({ type: 'fitting', page: 1, points: [{ x: 560, y: 360 }], fitting: 'cut' });
  add({ type: 'fitting', page: 1, points: [{ x: 650, y: 360 }], fitting: 'crossing' });
  const dbb = add({ type: 'dbb', page: 1, points: [{ x: 690, y: 250 }] }, { size: '8', size2: '1' });
  const tieIn = add({ type: 'tieIn', page: 1, points: [{ x: 602, y: 362 }] }, { size: '12', tieInType: 'hot tap' });
  const tieIn2 = add({ type: 'tieIn', page: 1, points: [{ x: 200, y: 600 }] });
  add({ type: 'newMark', page: 1, points: [{ x: 320, y: 388 }] }, { size: '16' });
  const newValve = add({ type: 'valve', page: 1, points: [{ x: 730, y: 252 }], isNew: true }, { tag: 'MV-201', size: '12' });
  add({ type: 'valve', page: 1, points: [{ x: 300, y: 400 }] }, { tag: 'MV-101' });
  add({ type: 'valve', page: 1, points: [{ x: 230, y: 600 }] }, { tag: 'MV-102', isolates: tieIn2 });
  add({ type: 'blind', page: 1, points: [{ x: 170, y: 600 }] }, { isolates: tieIn2 });
  const redline: Job = { ...makeDemoJobs()[0], markups };
  const calc = calculateJob(redline, makeDefaultRules());
  const fields: FieldsByMarkup = { [pipe]: { lengthM: '42' }, [newValve]: { valveType: 'Ball' } };
  const l = buildLists(redline, fields, calc, TODAY);
  const value = (rows: typeof l.mto, key: string) => rows.map((r) => r.values[key]);

  it('registers each tie-in with its size, type, sheet and the new pipe it connects', () => {
    expect(value(l.tieIns, 'tag')).toEqual(['TI-01', 'TI-02']);
    expect(l.tieIns[0].values).toMatchObject({ size: '12', tieInType: 'hot tap', newLine: '12"-EXP-002', sheet: 'Page 1', status: 'Planned' });
    expect(l.tieIns[0].defaulted.newLine).toBe(true);
    // Nothing new within reach of the second one, so its new line is left to fill in.
    expect(l.tieIns[1].values.newLine).toBe('');
    expect(displayValue(col('tieIns', 'tieInType'), l.tieIns[0], redline)).toBe('Hot tap');
  });

  it('fills the isolation of each tie-in from the points that isolate it', () => {
    expect(value(l.tieIns, 'isolation')).toEqual(['DBB-1', 'MV-102, B1']);
    expect(l.tieIns[0].defaulted.isolation).toBe(true);
  });

  it('lists every double block and bleed, and the valves and blinds linked to a tie-in', () => {
    expect(value(l.isolations, 'tag')).toEqual(['DBB-1', 'MV-102', 'B1']);
    expect(value(l.isolations, 'kind')).toEqual(['Double block and bleed', 'Single valve', 'Blind (positive isolation)']);
    // The double block and bleed has no tie-in chosen, so it takes the nearest on its sheet.
    expect(value(l.isolations, 'tieIn')).toEqual(['TI-01', 'TI-02', 'TI-02']);
    expect(value(l.isolations, 'isoState')).toEqual(['Blocks locked closed, bleed open', 'Locked closed', 'Blind in']);
    expect(l.isolations[0].defaulted.isoState).toBe(true);
  });

  it('lists new valves and double block and bleeds, with the new line they sit on', () => {
    expect(value(l.newValves, 'tag')).toEqual(['MV-201', 'DBB-1']);
    expect(value(l.newValves, 'kind')).toEqual(['Valve', 'Double block and bleed, 1" bleed']);
    expect(value(l.newValves, 'size')).toEqual(['12', '8']);
    expect(value(l.newValves, 'lineNo')).toEqual(['12"-EXP-002', '12"-EXP-002']);
    expect(value(l.newValves, 'valveType')).toEqual(['Ball', '']);
    // A new valve still needs a line-up position for the test that follows.
    expect(l.lineup.map((r) => r.values.tag)).toEqual(expect.arrayContaining(['MV-201', 'MV-101', 'MV-102']));
  });

  it('lists drawn new pipe and lines marked new with the red dot', () => {
    expect(value(l.newLines, 'tag')).toEqual(['12"-EXP-002', 'NC-1']);
    expect(value(l.newLines, 'shownAs')).toEqual(['New pipe', 'Red dot marker']);
    expect(value(l.newLines, 'size')).toEqual(['12', '16']);
    expect(col('newLines', 'section').kind).toBe('section');
  });

  it('puts the tie-ins in the joint register, a welded one with no gasket or bolts', () => {
    expect(value(l.joints, 'tag')).toEqual(['TI-01', 'TI-02']);
    expect(value(l.joints, 'kind')).toEqual(['Hot tap weld', 'Tie-in, type not set']);
    expect(l.joints[0].values).toMatchObject({ size: '12', gasket: 'n/a (weld)', boltSize: 'n/a (weld)', target: 'n/a (weld)' });
    expect(l.joints[0].defaulted.gasket).toBe(true);
    expect(l.joints[1].values).toMatchObject({ gasket: '', boltSize: '', target: '' });
    // A flanged tie-in is a bolted joint, with its gasket and bolts to record.
    const flanged = buildLists({ ...redline, markups: updateMarkup(markups, tieIn, { tieInType: 'flanged' }) }, fields, calc, TODAY);
    expect(flanged.joints[0].values).toMatchObject({ kind: 'Flanged tie-in', size: '12', gasket: '' });
    expect(lists.joints[0].values.kind).toBe('Flanged joint');
  });

  it('takes off material from the redline, leaving out marks that are not material', () => {
    // Existing valves are not material; the new one takes its type from the new valve list.
    expect(value(l.mto, 'tag')).toEqual(['12"-EXP-002', 'FT-1', 'MV-201', 'DBB-1']);
    expect(value(l.mto, 'item')).toEqual(['Pipe', 'Reducing tee', 'Ball valve', 'Double block and bleed: 2 block valves, 1 bleed valve']);
    expect(value(l.mto, 'sizeText')).toEqual(['12"', '12" x 8"', '12"', '8", 1" bleed']);
    expect(value(l.mto, 'unit')).toEqual(['m', 'ea', 'ea', 'set']);
    // Pipe length follows the new line list until a quantity is typed in the take-off.
    expect(value(l.mto, 'qty')).toEqual(['42', '1', '1', '1']);
    expect(l.mto[0].defaulted.qty).toBe(true);
  });

  it('checks off-sheet connectors across the pages of the drawing', () => {
    let two: Markup[] = [];
    const place = (page: number, patch: Parameters<typeof updateMarkup>[2]) => {
      const r = createMarkup(two, { type: 'offSheet', page, points: [{ x: 100, y: 100 }] });
      two = updateMarkup(r.markups, r.markup.id, patch);
    };
    place(1, { toPage: 2, line: '16"-SW-4803-03' });
    place(2, { toPage: 1, line: '16"-SW-4808-03' });
    place(1, { toPage: 2 });
    place(1, { text: 'DEC-EXP-PID-2002' });
    const job2: Job = { ...redline, drawing: { ...redline.drawing!, pageCount: 2 }, markups: two };
    const rows = buildLists(job2, {}, calculateJob(job2, makeDefaultRules()), TODAY).offSheets;
    expect(value(rows, 'tag')).toEqual(['OS-1', 'OS-2', 'OS-3', 'OS-4']);
    expect(value(rows, 'toSheet')).toEqual(['Page 2', 'Page 1', 'Page 2', 'Other drawing']);
    expect(value(rows, 'partner')).toEqual(['OS-2, page 2', 'OS-3, page 1', 'OS-2, page 2', '']);
    expect(rows.map((r) => r.tones.check)).toEqual(['amber', 'green', 'green', 'muted']);
    expect(rows[0].values.check).toBe('Line differs from OS-2 on page 2 (16"-SW-4808-03)');
    expect(editTarget('offSheets', col('offSheets', 'line'), rows[0].markup)).toEqual({ kind: 'markup', field: 'line' });
    expect(editTarget('offSheets', col('offSheets', 'text'), rows[0].markup)).toEqual({ kind: 'markup', field: 'text' });
    expect(editTarget('offSheets', col('offSheets', 'check'), rows[0].markup)).toBeNull();
  });

  it('lists the changes by revision, oldest first, with what each one changes', () => {
    // After the first issue: a blind added at revision B, a reducer at C.
    let later = redline.markups;
    const inits: Parameters<typeof createMarkup>[1][] = [
      { type: 'blind', page: 1, points: [{ x: 50, y: 50 }], rev: 'B' },
      { type: 'fitting', page: 1, points: [{ x: 640, y: 250 }], fitting: 'reducer', rev: 'C' },
    ];
    for (const init of inits) later = createMarkup(later, init).markups;
    const job3: Job = { ...redline, revision: 'C', markups: later };
    const rows = buildLists(job3, fields, calculateJob(job3, makeDefaultRules()), TODAY).revisions;
    expect(value(rows, 'rev')).toEqual([...Array(rows.length - 2).fill('A'), 'B', 'C']);
    expect(value(rows, 'no')).toEqual(rows.map((_, i) => String(i + 1)));
    expect(value(rows, 'change').slice(-2)).toEqual(['Blind added', 'Reducer']);
    const byTag = (tag: string) => rows.find((r) => r.values.tag === tag)?.values.change;
    expect(byTag('12"-EXP-002')).toBe('New pipe, 12"');
    expect(byTag('FT-1')).toBe('Reducing tee, 12" x 8"');
    expect(byTag('TI-01')).toBe('Tie-in, hot tap, 12"');
    expect(byTag('MV-201')).toBe('New valve, 12"');
    expect(byTag('NC-1')).toBe('Existing line marked as new construction, 16"');
    // Existing valves of the first issue are not changes.
    expect(byTag('MV-101')).toBeUndefined();
  });

  it('adds what a later revision edited or deleted, as read only records after its additions', () => {
    const mv101 = redline.markups.find((m) => m.tag === 'MV-101')!;
    const edited = updateMarkup(
      redline.markups.filter((m) => m.id !== tieIn2),
      mv101.id,
      { valvePosition: 'locked closed' },
    );
    const now = createMarkup(edited, { type: 'drain', page: 1, points: [{ x: 40, y: 40 }], rev: 'B' }).markups;
    const job4: Job = { ...redline, revision: 'B', markups: now, issued: [{ rev: 'A', at: '2026-11-20T09:00:00.000Z', markups: redline.markups }] };
    const rows = buildLists(job4, fields, calculateJob(job4, makeDefaultRules()), TODAY).revisions;
    expect(rows.slice(-3).map((r) => [r.values.rev, r.values.tag, r.values.change, r.record])).toEqual([
      ['B', 'D1', 'Drain added', undefined],
      ['B', 'MV-101', `Now locked closed, was ${mv101.valvePosition}`, 'edited'],
      ['B', 'TI-02', 'Tie-in point deleted', 'deleted'],
    ]);
    expect(value(rows, 'no')).toEqual(rows.map((_, i) => String(i + 1)));
    // One markup can have several rows, so each row has its own key.
    expect(new Set(rows.map((r) => r.key ?? r.markup.id)).size).toBe(rows.length);
  });

  it('edits size and tie-in type on the markup, and a DBB test position on the drawing', () => {
    const tie = redline.markups.find((m) => m.id === tieIn)!;
    expect(editTarget('tieIns', col('tieIns', 'size'), tie)).toEqual({ kind: 'markup', field: 'size' });
    expect(editTarget('tieIns', col('tieIns', 'tieInType'), tie)).toEqual({ kind: 'markup', field: 'tieInType' });
    expect(editTarget('tieIns', col('tieIns', 'isolation'), tie)).toEqual({ kind: 'list' });
    const dbbMarkup = redline.markups.find((m) => m.id === dbb)!;
    expect(editTarget('lineup', col('lineup', 'test'), dbbMarkup)).toEqual({ kind: 'markup', field: 'valvePosition' });
    expect(l.lineup.find((r) => r.markup.id === dbbMarkup.id)?.values).toMatchObject({ item: 'DBB isolation', test: 'closed' });
  });
});

describe('gauge and recorder list', () => {
  it('shows the section test pressure range from the calculations', () => {
    expect(lists.instruments[0].values.testPressure).toBe('123.75 to 127.87');
  });

  it('works out calibration status from the due date', () => {
    expect(calibrationStatus('', TODAY)).toEqual({ label: 'Not entered', tone: 'muted' });
    expect(calibrationStatus('2026-11-12', TODAY)).toEqual({ label: 'Expired', tone: 'red' });
    expect(calibrationStatus('2026-11-13', TODAY).tone).toBe('amber');
    expect(calibrationStatus('2026-12-13', TODAY).tone).toBe('amber');
    expect(calibrationStatus('2026-12-14', TODAY)).toEqual({ label: 'Valid', tone: 'green' });
  });
});

describe('Excel export', () => {
  const Workbook = workbookClass(excelModule);

  it('writes one sheet per list with GPPSL title rows and a styled header', async () => {
    const wb = buildListsWorkbook(Workbook, job, lists, LIST_KEYS, TODAY);
    const back = new Workbook();
    await back.xlsx.load(await wb.xlsx.writeBuffer());

    expect(back.worksheets.map((s) => s.name)).toEqual([
      'Blind list',
      'Vents and drains',
      'Valve line-up',
      'Joint register',
      'Gauges and recorders',
      'Tie-in register',
      'Isolations',
      'New lines',
      'New valves',
      'Off-sheet connections',
      'Material take-off',
      'Changes by revision',
    ]);

    const ws = back.getWorksheet('Blind list')!;
    expect(ws.getCell('A1').text).toBe('GPPSL  Blind list');
    expect(ws.getCell('A2').text).toContain('GPPSL-26-0412');
    expect(ws.getCell('A3').text).toContain('FOR REVIEW');
    const header = ws.getRow(HEADER_ROW);
    expect(LIST_BY_KEY.blinds.columns.map((_, i) => header.getCell(i + 1).text)).toEqual(
      LIST_BY_KEY.blinds.columns.map((c) => c.header),
    );
    expect(header.getCell(1).fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FF0B1220' } });
    expect(ws.getRow(HEADER_ROW + 1).getCell(2).text).toBe('B1');
    expect(ws.getRow(HEADER_ROW + 1).getCell(3).text).toBe('TP-012');
    expect(ws.getRow(HEADER_ROW + 2).getCell(2).text).toBe('B2');
  });

  it('adds dropdowns to the line-up position columns', async () => {
    const wb = buildListsWorkbook(Workbook, job, lists, ['lineup'], TODAY);
    const ws = wb.getWorksheet('Valve line-up')!;
    const testCol = LIST_BY_KEY.lineup.columns.findIndex((c) => c.key === 'test') + 1;
    const cell = ws.getRow(HEADER_ROW + 1).getCell(testCol);
    expect(cell.text).toBe('Closed');
    expect(cell.dataValidation).toMatchObject({ type: 'list', formulae: ['"Open,Closed,Locked closed,Locked open"'] });
  });

  it('says so when a list is empty', () => {
    const empty = buildLists({ ...job, markups: [] }, {}, calc, TODAY);
    const ws = buildListsWorkbook(Workbook, job, empty, ['joints'], TODAY).getWorksheet('Joint register')!;
    expect(ws.getCell(HEADER_ROW + 1, 1).text).toContain('No joints or tie-ins marked up yet.');
  });

  it('names files after the job, list and revision', () => {
    expect(listsFileName(job, ['blinds'])).toBe('GPPSL-26-0412_Blind-list_RevA.xlsx');
    expect(listsFileName(job, LIST_KEYS)).toBe('GPPSL-26-0412_Lists_RevA.xlsx');
  });
});
