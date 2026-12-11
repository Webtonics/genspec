import { PDFDict, PDFDocument, PDFName, degrees, rectangle, setLineWidth, setStrokingRgbColor, stroke } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDemoJobs } from '@/model/seed';
import type { Job } from '@/model/types';
import { makeDefaultRules } from '@/rules';
import { DEFAULT_TITLE_BLOCK } from '@/rules/titleBlock';
import { buildTestPack } from './buildTestPack';
import { appearanceMatrix, drawCommentsIntoPage, normalizeRotation, prepareSheets, rotatedPlacement, visibleBox } from './drawingSource';

beforeAll(async () => {
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
});

/** A portrait page with a crop box inset from its media box, shown at the given rotation. */
async function sheet(rotation: number) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.setCropBox(20, 30, 555, 782);
  page.setRotation(degrees(rotation));
  return doc;
}

/** A comment with a drawn appearance, as Acrobat or Bluebeam would leave it. */
function addComment(doc: PDFDocument, rect: [number, number, number, number], flags = 4, subtype = 'Square') {
  const page = doc.getPage(0);
  const [x0, y0, x1, y1] = rect;
  const ap = doc.context.formXObject([setStrokingRgbColor(1, 0, 0), setLineWidth(2), rectangle(1, 1, x1 - x0 - 2, y1 - y0 - 2), stroke()], {
    BBox: [0, 0, x1 - x0, y1 - y0],
  });
  const annot = doc.context.obj({ Type: 'Annot', Subtype: subtype, Rect: rect, F: flags, AP: { N: doc.context.register(ap) } });
  const annots = page.node.Annots() ?? doc.context.obj([]);
  annots.push(doc.context.register(annot));
  page.node.set(PDFName.of('Annots'), annots);
}

describe('rotation', () => {
  it('normalises /Rotate to a quarter turn', () => {
    expect([0, 90, 180, 270, 360, -90, 450].map(normalizeRotation)).toEqual([0, 90, 180, 270, 0, 270, 90]);
  });

  it.each([0, 90, 180, 270])('places a page rotated %i degrees exactly where the studio shows it', async (rotation) => {
    const doc = await sheet(rotation);
    const box = visibleBox(doc.getPage(0));
    expect(box).toEqual({ left: 20, bottom: 30, right: 575, top: 812 });

    const pdf = await pdfjs.getDocument({ data: await doc.save(), verbosity: 0 }).promise;
    const viewport = (await pdf.getPage(1)).getViewport({ scale: 1 });
    const at = rotatedPlacement(rotation, box.right - box.left, box.top - box.bottom);
    expect([at.width, at.height]).toEqual([viewport.width, viewport.height]);

    // pdf-lib draws the embedded page turned counterclockwise by at.rotate about (at.x, at.y).
    const r = (at.rotate * Math.PI) / 180;
    for (const [ux, uy] of [
      [20, 30],
      [575, 30],
      [100, 700],
      [400, 250],
    ]) {
      const [ex, ey] = [ux - box.left, uy - box.bottom];
      const ox = at.x + Math.cos(r) * ex - Math.sin(r) * ey;
      const oy = at.y + Math.sin(r) * ex + Math.cos(r) * ey;
      const [vx, vy] = viewport.convertToViewportPoint(ux, uy);
      // The studio measures from the top-left, the exported page from the bottom-left.
      expect(ox).toBeCloseTo(vx, 6);
      expect(oy).toBeCloseTo(at.height - vy, 6);
    }
    await pdf.destroy();
  });
});

describe('comments already on the drawing', () => {
  it('maps an appearance box onto its rectangle', () => {
    expect(appearanceMatrix([100, 200, 110, 220], [0, 0, 10, 20])).toEqual([1, 0, 0, 1, 100, 200]);
    // An appearance drawn turned a quarter: its box is turned before it is fitted.
    expect(appearanceMatrix([100, 200, 120, 210], [0, 0, 10, 20], [0, 1, -1, 0, 0, 0])).toEqual([1, 0, 0, 1, 120, 200]);
    expect(appearanceMatrix([100, 200, 100, 220], [0, 0, 10, 20])).toBeNull();
  });

  it('draws visible comments into the page and skips hidden ones and popups', async () => {
    const doc = await sheet(270);
    addComment(doc, [100, 100, 160, 130]);
    addComment(doc, [200, 100, 260, 130], 4 | 2); // hidden
    addComment(doc, [300, 100, 360, 130], 4, 'Popup');
    expect(drawCommentsIntoPage(doc, doc.getPage(0))).toBe(1);
  });

  it('leaves the comments out once they were imported as markups', async () => {
    const drawn = async (comments: boolean) => {
      const doc = await sheet(0);
      addComment(doc, [100, 100, 160, 130]);
      const [{ page }] = prepareSheets(doc, undefined, comments);
      const xobjects = page.node.Resources()?.lookup(PDFName.of('XObject'));
      return xobjects instanceof PDFDict ? xobjects.keys().filter((k) => k.decodeText().startsWith('GsComment')).length : 0;
    };
    expect(await drawn(true)).toBe(1);
    expect(await drawn(false)).toBe(0);
  });

  it('is a no-op for a page without comments', async () => {
    const doc = await sheet(0);
    expect(drawCommentsIntoPage(doc, doc.getPage(0))).toBe(0);
  });
});

describe('test pack with a rotated client drawing', () => {
  it('exports the sheet landscape, as shown, with the band below', async () => {
    const doc = await sheet(270);
    addComment(doc, [100, 100, 160, 130]);
    const base: Job = makeDemoJobs()[0];
    const job: Job = { ...base, drawing: { fileName: 'rotated.pdf', pdfBase64: await doc.saveAsBase64(), pageCount: 1 }, markups: [] };
    const pack = await buildTestPack({ job, rules: makeDefaultRules(), listFields: {}, titleBlock: DEFAULT_TITLE_BLOCK, generatedAt: new Date('2026-11-30T09:00:00Z') });
    const out = await PDFDocument.load(pack.bytes);
    const drawing = out.getPage(1);
    // Crop box 555 x 782 portrait, turned to 782 x 555 landscape, plus the 150 pt GenSpec band.
    expect(drawing.getSize().width).toBeCloseTo(782, 6);
    expect(drawing.getSize().height).toBeCloseTo(555 + 150, 6);
    expect(drawing.getRotation().angle).toBe(0);
  });

  it('reads each sheet with its visible box and rotation', async () => {
    const doc = await sheet(270);
    const [s] = prepareSheets(doc);
    expect(s.box).toEqual({ left: 20, bottom: 30, right: 575, top: 812 });
    expect(s.rotation).toBe(270);
  });

  it('adds the turn the engineer gave a sheet scanned sideways', async () => {
    const doc = await sheet(270);
    expect(prepareSheets(doc, { 1: 90 })[0].rotation).toBe(0);
    expect(prepareSheets(await sheet(0), { 1: 270 })[0].rotation).toBe(270);
    expect(prepareSheets(await sheet(0), { 2: 90 })[0].rotation).toBe(0);
  });
});
