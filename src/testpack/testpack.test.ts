import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { createMarkup, updateMarkup } from '@/markup/ops';
import { turnMarkups, withPageTurn } from '@/markup/sheet';
import { makeDemoJobs } from '@/model/seed';
import type { Job, Markup, MarkupType, Point, ValvePosition } from '@/model/types';
import { makeDefaultRules } from '@/rules';
import { makeDefaultHousePractice } from '@/rules/housePractice';
import { DEFAULT_TITLE_BLOCK } from '@/rules/titleBlock';
import { type TestPack, buildTestPack } from './buildTestPack';
import { winAnsi } from './pdfKit';

beforeAll(async () => {
  // Run the pdfjs worker on the main thread so text can be extracted in Node.
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
});

const GENERATED = new Date('2026-11-13T09:00:00Z');

function markedUpJob(): Job {
  const job = makeDemoJobs()[0];
  let markups: Markup[] = [];
  const add = (type: MarkupType, points: Point[], extra: { tag?: string; valvePosition?: ValvePosition } = {}) => {
    markups = createMarkup(markups, { type, page: 1, points, sectionId: 'demo-sec-tp012', ...extra }).markups;
  };
  add('boundary', [
    { x: 395, y: 288 },
    { x: 925, y: 288 },
    { x: 925, y: 432 },
    { x: 395, y: 432 },
  ]);
  add('blind', [{ x: 430, y: 360 }]);
  add('blind', [{ x: 893, y: 360 }]);
  add('valve', [{ x: 410, y: 360 }], { tag: 'MV-101' });
  add('vent', [{ x: 640, y: 360 }]);
  add('gauge', [{ x: 528, y: 360 }]);
  add('purgeRoute', [
    { x: 175, y: 200 },
    { x: 490, y: 200 },
    { x: 490, y: 360 },
  ]);
  return { ...job, markups };
}

async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true, verbosity: 0 }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    out.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  await doc.destroy();
  return out;
}

const build = (job: Job) =>
  buildTestPack({ job, rules: makeDefaultRules(), listFields: {}, titleBlock: DEFAULT_TITLE_BLOCK, generatedAt: GENERATED });

describe('test pack FOR REVIEW', () => {
  let pack: TestPack;
  let texts: string[];
  const job = markedUpJob();

  beforeAll(async () => {
    pack = await build(job);
    texts = await pageTexts(pack.bytes);
  });

  it('has the cover, drawing, calculations, five lists and sign-off in order', () => {
    expect(pack.parts.map((p) => [p.title, p.firstPage, p.pageCount])).toEqual([
      ['Cover sheet', 1, 1],
      ['Marked-up test limit diagram', 2, 1],
      ['Test section calculations', 3, 2],
      ['Blind list', 5, 1],
      ['Vent and drain list', 6, 1],
      ['Valve line-up', 7, 1],
      ['Joint register', 8, 1],
      ['Gauge and recorder list', 9, 1],
      ['Sign-off sheet', 10, 1],
    ]);
    expect(pack.pageCount).toBe(10);
    expect(pack.fileName).toBe('GPPSL-26-0412-TP-01_Test-pack_RevA_FOR-REVIEW.pdf');
  });

  it('keeps the client drawing at its own size with a GenSpec band added below', async () => {
    const pdf = await PDFDocument.load(pack.bytes);
    const drawing = pdf.getPage(1).getSize();
    expect(drawing.width).toBeCloseTo(1190.55, 1);
    expect(drawing.height).toBeCloseTo(841.89 + 150, 1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 841.89, height: 595.28 });
  });

  it('puts FOR REVIEW and the page number in every title block', () => {
    texts.forEach((t, i) => {
      expect(t).toContain('FOR REVIEW');
      expect(t).toContain(`${i + 1} of 10`);
      expect(t).toContain('GPPSL-26-0412-TP-01');
    });
  });

  it('draws the markups over the unaltered client drawing', () => {
    const drawing = texts[1];
    expect(drawing).toContain('DEC-EXP-PID-2001'); // the client's own title block, embedded
    for (const tag of ['TL-1 · TP-012', 'B1', 'B2', 'MV-101', 'CLOSED', 'V1', 'PRG-1', 'PI']) expect(drawing).toContain(tag);
    expect(drawing).toContain('GENSPEC MARKUP LAYER');
    // Only sheet 1 carries markups, so sheet 2 of the drawing is left out.
    expect(drawing).toContain('page 1 of 2');
    expect(texts.join(' ')).not.toContain('page 2 of 2');
  });

  it('prints the calculations with their working and flag', () => {
    expect(texts[2]).toContain('Test section calculations: TP-012');
    expect(texts[2]).toContain('AMBER');
    expect(texts[2]).toContain('127.87 barg');
    expect(texts[2]).toContain('pi/4');
    expect(texts[3]).toContain('TP-013');
    expect(texts[3]).toContain('GREEN');
  });

  it('prints the lists as tables', () => {
    expect(texts[4]).toContain('Blind list');
    expect(texts[4]).toMatch(/B1.*TP-012.*Spectacle blind/);
    expect(texts[6]).toMatch(/MV-101.*Valve.*Closed/);
    expect(texts[8]).toMatch(/PI-101.*Gauge.*123.75 to 127.87/);
  });

  it('lists the contents with page numbers on the cover', () => {
    expect(texts[0]).toContain('PRESSURE TEST PACK');
    expect(texts[0]).toMatch(/Test section calculations\s+3 to 4/);
    expect(texts[0]).toMatch(/Sign-off sheet\s+10/);
  });
});

describe('test pack after approval', () => {
  it('drops the watermark and stamps the engineer and date everywhere', async () => {
    const job: Job = { ...markedUpJob(), status: 'APPROVED', approvedBy: 'A. Okafor', approvedAt: '2026-11-13T10:15:00.000Z' };
    const pack = await build(job);
    const texts = await pageTexts(pack.bytes);
    expect(pack.fileName).toContain('_APPROVED.pdf');
    texts.forEach((t) => {
      // The embedded client drawing has its own "ISSUED FOR REVIEW" revision row, which must stay.
      expect(t.replaceAll('ISSUED FOR REVIEW', '')).not.toContain('FOR REVIEW');
      expect(t).toContain('APPROVED');
      expect(t).toContain('A. Okafor, 13 Nov 2026');
    });
    expect(texts[0]).toContain('Approved by A. Okafor, 13 Nov 2026');
    expect(texts[9]).toMatch(/Approved by \(engineer\).*A\. Okafor.*Approved in GenSpec.*13 Nov 2026/);
  });
});

describe('test pack after a client comment', () => {
  it('shows the new revision, the revision note and the comment in the revision table', async () => {
    const base = markedUpJob();
    const b1 = base.markups.find((m) => m.tag === 'B1')!;
    const job: Job = {
      ...base,
      revision: 'B',
      history: [{ kind: 'comment', rev: 'B', at: '2026-11-12T16:00:00.000Z', text: 'Move B1 to the upstream flange of MV-101.', markupId: b1.id }],
    };
    const pack = await build(job);
    const texts = await pageTexts(pack.bytes);
    expect(pack.fileName).toContain('_RevB_');
    expect(texts[1]).toContain('REVISION NOTES');
    expect(texts[1]).toContain('Move B1 to the upstream flange of MV-101.');
    expect(texts[0]).toContain('Client comment: Move B1');
    expect(texts[0]).toContain('Revision B');
  });
});

describe('a sheet turned upright, with small symbols and note callouts', () => {
  let texts: string[];
  let pdf: PDFDocument;

  beforeAll(async () => {
    const base = markedUpJob();
    const drawing = base.drawing;
    if (!drawing) throw new Error('The demo job should have a drawing.');
    // Turned a quarter clockwise, as the studio does it: markups move with the sheet.
    let markups = turnMarkups(base.markups, 1, { width: 1190.55, height: 841.89 });
    markups = createMarkup(markups, { type: 'callout', page: 1, points: [{ x: 300, y: 500 }, { x: 340, y: 440 }], text: 'DBB with 1" drain' }).markups;
    markups = createMarkup(markups, { type: 'callout', page: 1, points: [{ x: 200, y: 300 }, { x: 240, y: 260 }] }).markups;
    const job: Job = { ...base, drawing: { ...withPageTurn(drawing, 1, 90), symbolScale: 0.5 }, markups };
    const pack = await build(job);
    texts = await pageTexts(pack.bytes);
    pdf = await PDFDocument.load(pack.bytes);
  });

  it('prints the sheet the way the studio shows it, portrait after the turn', () => {
    const size = pdf.getPage(1).getSize();
    expect(size.width).toBeCloseTo(841.89, 1);
    expect(size.height).toBeCloseTo(1190.55 + 150, 1);
    expect(pdf.getPage(1).getRotation().angle).toBe(0);
  });

  it('prints the note and leaves out an empty one', () => {
    expect(texts[1]).toContain('DBB with 1" drain');
    expect(texts[1]).not.toContain('Type the note');
    expect(texts[1]).toContain('MV-101');
  });
});

describe('a design change redline', () => {
  let texts: string[];
  let pack: TestPack;

  beforeAll(async () => {
    const base = markedUpJob();
    let markups = base.markups;
    const add = (init: Parameters<typeof createMarkup>[1]) => {
      const r = createMarkup(markups, init);
      markups = r.markups;
      return r.markup;
    };
    const pipe = add({ type: 'newLine', page: 1, points: [{ x: 600, y: 360 }, { x: 600, y: 250 }, { x: 760, y: 250 }] });
    markups = updateMarkup(markups, pipe.id, { tag: '12"-EXP-002' });
    const tee = add({ type: 'fitting', page: 1, points: [{ x: 600, y: 360 }], fitting: 'reducingTee' });
    markups = updateMarkup(markups, tee.id, { size: '12', size2: '8' });
    const dbb = add({ type: 'dbb', page: 1, points: [{ x: 680, y: 250 }] });
    markups = updateMarkup(markups, dbb.id, { size: '8', size2: '1' });
    add({ type: 'tieIn', page: 1, points: [{ x: 600, y: 360 }] });
    const os = add({ type: 'offSheet', page: 1, points: [{ x: 790, y: 250 }] });
    markups = updateMarkup(markups, os.id, { text: 'DEC-EXP-PID-2002' });
    add({ type: 'removal', page: 1, points: [{ x: 700, y: 330 }, { x: 760, y: 390 }] });
    pack = await build({ ...base, markups });
    texts = await pageTexts(pack.bytes);
  });

  it('adds the design change lists after the test pack lists', () => {
    const titles = pack.parts.map((p) => p.title);
    expect(titles.slice(titles.indexOf('Gauge and recorder list'))).toEqual([
      'Gauge and recorder list',
      'Tie-in register',
      'Isolation list',
      'New line list',
      'New valve list',
      'Off-sheet connections',
      'Material take-off',
      'Changes by revision',
      'Sign-off sheet',
    ]);
    const connections = texts[pack.parts.find((p) => p.title === 'Off-sheet connections')!.firstPage - 1];
    expect(connections).toMatch(/OS-1.*DEC-EXP-PID-2002.*Other drawing/);
    const isolations = texts[pack.parts.find((p) => p.title === 'Isolation list')!.firstPage - 1];
    expect(isolations).toMatch(/DBB-1.*Double block and bleed.*TI-01/);
    const mto = texts[pack.parts.find((p) => p.title === 'Material take-off')!.firstPage - 1];
    expect(mto).toMatch(/12"-EXP-002.*Pipe.*12"/);
    expect(mto).toMatch(/DBB-1.*Double block and bleed.*8", 1" bleed.*set/);
  });

  it('prints every redline item over the drawing with its sizes and references', () => {
    const drawing = texts[1];
    for (const text of ['12"-EXP-002', '12" x 8"', '8" DBB-1', '1" bleed', 'TI', '01', 'DEC-EXP-PID-2002', 'RM-1 REMOVE']) {
      expect(drawing).toContain(text);
    }
    expect(drawing).toContain('Double block and bleed (1)');
  });

  it('lists the double block and bleed as one isolation in the valve line-up', () => {
    expect(texts[6]).toMatch(/DBB-1.*DBB isolation.*Closed/);
  });
});

describe('a markup added after the first issue', () => {
  it('lists it under its revision and marks it on the drawing', async () => {
    const base = markedUpJob();
    const { markups } = createMarkup(base.markups, { type: 'drain', page: 1, points: [{ x: 700, y: 360 }], sectionId: 'demo-sec-tp012', rev: 'B' });
    const pack = await build({ ...base, revision: 'B', markups });
    const texts = await pageTexts(pack.bytes);
    const part = pack.parts.find((p) => p.title === 'Changes by revision')!;
    expect(texts[part.firstPage - 1]).toMatch(/B\s+D1\s+Drain added/);
  });
});

describe('a markup edited or deleted after the first issue', () => {
  it('lists the edit and the deletion, and prints the deleted tag where it was', async () => {
    const base = markedUpJob();
    const b2 = base.markups.filter((m) => m.type === 'blind')[1];
    const valve = base.markups.find((m) => m.type === 'valve')!;
    const markups = updateMarkup(
      base.markups.filter((m) => m.id !== b2.id),
      valve.id,
      { valvePosition: 'locked open' },
    );
    const pack = await build({ ...base, revision: 'B', markups, issued: [{ rev: 'A', at: '2026-11-12T16:00:00.000Z', markups: base.markups }] });
    const texts = await pageTexts(pack.bytes);
    const list = texts[pack.parts.find((p) => p.title === 'Changes by revision')!.firstPage - 1];
    expect(list).toMatch(new RegExp(`B\\s+MV-101\\s+Now locked open, was ${valve.valvePosition}`));
    expect(list).toMatch(/B\s+B2\s+Blind deleted/);
    expect(texts[1]).toContain(b2.tag);
  });
});

describe('a test that spans both sheets of the drawing', () => {
  it('includes each sheet that carries markups, in order', async () => {
    const base = markedUpJob();
    const { markups } = createMarkup(base.markups, { type: 'offSheet', page: 2, points: [{ x: 125, y: 360 }] });
    const pack = await build({ ...base, markups });
    const texts = await pageTexts(pack.bytes);
    expect(pack.parts.find((p) => p.title === 'Marked-up test limit diagram')).toEqual({ title: 'Marked-up test limit diagram', firstPage: 2, pageCount: 2 });
    expect(texts[1]).toContain('page 1 of 2');
    expect(texts[2]).toContain('page 2 of 2');
    // The client's sheet 2, with its own off-page connector back to sheet 1.
    expect(texts[2]).toContain('FROM R-101');
    expect(texts[2]).toContain('2 OF 2');
  });
});

describe('a test pack drawn the house way', () => {
  it('numbers the valves for the line-up and keys each scope colour to its test pressure', async () => {
    const base = markedUpJob();
    const { markups } = createMarkup(base.markups, {
      type: 'scope',
      page: 1,
      points: [
        { x: 410, y: 360 },
        { x: 893, y: 360 },
      ],
      sectionId: 'demo-sec-tp012',
    });
    const pack = await buildTestPack({
      job: { ...base, markups },
      rules: makeDefaultRules(),
      listFields: {},
      titleBlock: DEFAULT_TITLE_BLOCK,
      housePractice: makeDefaultHousePractice(),
      generatedAt: GENERATED,
    });
    const texts = await pageTexts(pack.bytes);
    const drawing = texts[1];
    expect(drawing).toContain('v1');
    expect(drawing).toContain('TP-012: test 123.75 barg at high point');
    expect(drawing).not.toContain('Test pack scope (');
    const lineup = texts[pack.parts.find((p) => p.title === 'Valve line-up')!.firstPage - 1];
    expect(lineup).toMatch(/v1\s+MV-101/);
  });
});

describe('text encoding', () => {
  it('replaces characters the standard fonts cannot draw', () => {
    expect(winAnsi('V = π/4 × (ID ÷ 1000)² × L')).toBe('V = pi/4 × (ID ÷ 1000)² × L');
    expect(winAnsi('Δh ≈ 0')).toBe('dh ~ 0');
    expect(winAnsi('m³ and 65 °C')).toBe('m³ and 65 °C');
  });
});
