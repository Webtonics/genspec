import { PDFDocument, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { pdfColour, readComments } from '@/pdf/readComments';
import { fillPosition, planCommentImport } from './importComments';

const H = 600;

/** A one page drawing carrying the kinds of comments engineers leave in Acrobat. */
async function commentedPdf(): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([800, H]);
  const add = (entries: Record<string, unknown>) => {
    const dict = doc.context.obj({ Type: 'Annot', ...entries } as never);
    page.node.addAnnot(doc.context.register(dict));
    return dict;
  };
  const text = (s: string) => PDFString.of(s);
  add({ Subtype: 'FreeText', Rect: [100, 480, 120, 492], Contents: text('v12') });
  add({ Subtype: 'Square', Rect: [95, 440, 115, 455], IC: [0, 1, 0], C: [0, 0, 0] });
  add({ Subtype: 'FreeText', Rect: [300, 500, 400, 520], Contents: text('Install a spade SP 3'), CL: [250, 400, 280, 450, 300, 510] });
  add({ Subtype: 'FreeText', Rect: [520, 420, 640, 440], Contents: text('Vent point to be open during venting.'), CL: [500, 380, 520, 425] });
  add({ Subtype: 'FreeText', Rect: [600, 100, 760, 120], Contents: text('Scaffold needed for flange probing') });
  add({ Subtype: 'Ink', Rect: [98, 198, 302, 302], C: [0.75, 1, 0], CA: 0.5, InkList: [[100, 300, 101, 300, 200, 300, 300, 300, 300, 200]] });
  add({ Subtype: 'Ink', Rect: [400, 98, 500, 102], C: [1, 0, 0], InkList: [[400, 100, 500, 100]] });
  add({ Subtype: 'Square', Rect: [700, 300, 720, 320], IC: [1, 0, 0] });
  // Not comments on the sheet: a note window, a reply in a thread, a hidden comment.
  const popup = add({ Subtype: 'Popup', Rect: [0, 0, 10, 10] });
  add({ Subtype: 'Text', Rect: [10, 10, 20, 20], Contents: text('Agreed'), IRT: doc.context.register(popup) });
  add({ Subtype: 'FreeText', Rect: [10, 40, 60, 60], Contents: text('hidden'), F: 2 });
  return doc;
}

const flip = (_: number, x: number, y: number) => ({ x, y: H - y });

describe('reading comments from a drawing', () => {
  it('reads text, callout arrows, fills, opacity and strokes, placed on the sheet as shown', async () => {
    const comments = readComments(await commentedPdf(), flip);
    expect(comments.map((c) => c.subtype)).toEqual(['FreeText', 'Square', 'FreeText', 'FreeText', 'FreeText', 'Ink', 'Ink', 'Square']);
    expect(comments[0]).toMatchObject({ page: 1, text: 'v12', rect: { x: 100, y: 108, width: 20, height: 12 } });
    expect(comments[1].fill).toEqual([0, 1, 0]);
    expect(comments[2].tip).toEqual({ x: 250, y: 200 });
    expect(comments[5]).toMatchObject({ opacity: 0.5, colour: [0.75, 1, 0] });
    expect(comments[5].strokes?.[0]).toHaveLength(5);
  });

  it('turns grey and CMYK colours to RGB, and tells the house valve fills apart', () => {
    expect(pdfColour([0.5])).toEqual([0.5, 0.5, 0.5]);
    expect(pdfColour([0, 1, 1, 0])).toEqual([1, 0, 0]);
    expect([fillPosition([0, 0.8, 0.1]), fillPosition([0.9, 0.1, 0.1]), fillPosition([0.2, 0.4, 0.9]), fillPosition(undefined)]).toEqual([
      'open',
      'closed',
      undefined,
      undefined,
    ]);
    // The lime of a scope highlight is not an open valve.
    expect(fillPosition([0.75, 1, 0])).toBeUndefined();
  });
});

describe('turning comments into markups the house way', () => {
  it('makes valves, spades, points, notes and scope, and says what it left out', async () => {
    const comments = readComments(await commentedPdf(), flip);
    const plan = planCommentImport(comments, {
      medium: 'nitrogen',
      scopeColours: ['#00D1FF', '#C0FF00'],
      valveTagNear: (page, at) => (page === 1 && at.x < 200 ? 'MV-101' : undefined),
    });
    expect(plan.markups.map((m) => m.type)).toEqual(['valve', 'blind', 'callout', 'vent', 'callout', 'callout', 'scope']);
    const [valve, spade, spadeNote, vent, ventNote, scaffold, scope] = plan.markups;
    // The valve sits on its green fill, open, with its number and the tag printed beside it.
    expect(valve).toMatchObject({ points: [{ x: 105, y: 152.5 }], lineupNo: 'v12', tag: 'MV-101', valvePosition: 'open' });
    expect(valve.positionUnmarked).toBeUndefined();
    expect(spade).toMatchObject({ points: [{ x: 250, y: 200 }], tag: 'SP 3', listFields: { blindType: 'Spade' } });
    expect(spadeNote).toMatchObject({ text: 'Install a spade SP 3', points: [{ x: 250, y: 200 }, { x: 300, y: 80 }] });
    expect(vent.points).toEqual([{ x: 500, y: 220 }]);
    expect(ventNote.text).toBe('Vent point to be open during venting.');
    // A note with no leader keeps its arrow inside its own box.
    expect(scaffold).toMatchObject({ text: 'Scaffold needed for flange probing', points: [{ x: 602, y: 482 }, { x: 600, y: 480 }] });
    // The lime highlighter is the second section's colour; close points are thinned out.
    expect(scope).toMatchObject({ sectionIndex: 1, points: [{ x: 100, y: 300 }, { x: 200, y: 300 }, { x: 300, y: 300 }, { x: 300, y: 400 }] });
    expect(plan.skipped.map((s) => s.reason)).toEqual(['a drawn line, not a highlight', 'a colour fill with no line-up number near it']);
  });

  it('reads a blind flange, a closed valve and a numbered valve with no fill, and leaves out the legend', () => {
    const at = (x: number, y: number) => ({ x, y, width: 20, height: 10 });
    const plan = planCommentImport(
      [
        { page: 2, subtype: 'FreeText', text: 'Install a blind SP 5', rect: at(10, 10), tip: { x: 5, y: 40 } },
        { page: 2, subtype: 'FreeText', text: 'V 41a', rect: at(100, 100) },
        { page: 2, subtype: 'Circle', rect: at(100, 120), fill: [0.9, 0.1, 0.1] },
        { page: 2, subtype: 'FreeText', text: 'v7', rect: at(400, 400) },
        { page: 2, subtype: 'FreeText', text: 'Test pack 1\r\nTest pressure = 90.25bar', rect: at(600, 600) },
      ],
      { medium: 'inhibited water', scopeColours: [] },
    );
    expect(plan.markups[0]).toMatchObject({ type: 'blind', tag: 'SP 5', listFields: { blindType: 'Blind flange' } });
    expect(plan.markups[2]).toMatchObject({ type: 'valve', lineupNo: 'v41a', valvePosition: 'closed', points: [{ x: 110, y: 125 }] });
    expect(plan.markups[2].positionUnmarked).toBeUndefined();
    // No fill drawn on it: closed, flagged to check.
    expect(plan.markups[3]).toMatchObject({ type: 'valve', lineupNo: 'v7', valvePosition: 'closed', positionUnmarked: true, points: [{ x: 410, y: 405 }] });
    expect(plan.markups).toHaveLength(4);
    expect(plan.skipped.map((s) => s.reason)).toEqual(['the test pack legend (GenSpec draws its own from the calculations)']);
  });
});
