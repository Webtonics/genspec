import { PDFDocument, rgb } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { fillPosition, planCommentImport } from './importComments';
import type { Matrix } from './lineSnap';
import { type FillOps, fillsFromOperatorList } from './pageFills';

beforeAll(async () => {
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
});

const H = 400;

/** A sheet with valve bodies painted into the page itself, as a flattened markup leaves them. */
async function paintedSheet(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, H]);
  // An open valve drawn as two green triangles meeting at the middle (a bow tie). SVG paths
  // run down the page from their origin, so this one covers y 100 to 112 from the top.
  page.drawSvgPath('M 0 0 L 0 12 L 7 6 Z', { x: 100, y: H - 100, color: rgb(0, 0.75, 0) });
  page.drawSvgPath('M 7 6 L 14 0 L 14 12 Z', { x: 100, y: H - 100, color: rgb(0, 0.75, 0) });
  // A closed valve, a red box.
  page.drawRectangle({ x: 300, y: H - 112, width: 14, height: 12, color: rgb(1, 0, 0) });
  // Not valve colours: a big green area, a black symbol, the lime of a scope highlight.
  page.drawRectangle({ x: 400, y: 200, width: 120, height: 80, color: rgb(0, 0.75, 0) });
  page.drawRectangle({ x: 50, y: 50, width: 10, height: 10, color: rgb(0, 0, 0) });
  page.drawRectangle({ x: 200, y: 50, width: 10, height: 10, color: rgb(0.75, 1, 0) });
  // Only outlined, not filled.
  page.drawRectangle({ x: 250, y: 50, width: 10, height: 10, borderColor: rgb(1, 0, 0), borderWidth: 1 });
  return doc.save();
}

async function readFills(bytes: Uint8Array) {
  const pdf = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  const list = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
  const viewport = page.getViewport({ scale: 1 });
  const fills = fillsFromOperatorList(list.fnArray, list.argsArray, pdfjs.OPS as unknown as FillOps, viewport.transform as Matrix, (c) => Boolean(fillPosition(c)));
  await pdf.destroy();
  return fills;
}

describe('valve colours painted into the page', () => {
  it('finds small green and red shapes, joins the halves of one valve, and ignores the rest', async () => {
    const fills = await readFills(await paintedSheet());
    const round = (n: number) => Math.round(n);
    expect(fills.map((f) => [fillPosition(f.fill), round(f.rect.x), round(f.rect.y), round(f.rect.width), round(f.rect.height)])).toEqual([
      ['open', 100, 100, 14, 12],
      ['closed', 300, 100, 14, 12],
    ]);
  });

  it('places a numbered valve on its painted body and reads it open or closed', async () => {
    const drawnFills = (await readFills(await paintedSheet())).map((f) => ({ page: 1, subtype: 'PageFill', rect: f.rect, fill: f.fill }));
    const plan = planCommentImport(
      [
        { page: 1, subtype: 'FreeText', text: 'v1', rect: { x: 100, y: 70, width: 12, height: 10 } },
        { page: 1, subtype: 'FreeText', text: 'v2', rect: { x: 300, y: 70, width: 12, height: 10 } },
      ],
      { medium: 'nitrogen', scopeColours: [], drawnFills },
    );
    expect(plan.markups).toMatchObject([
      { type: 'valve', lineupNo: 'v1', valvePosition: 'open', points: [{ x: 107, y: 106 }] },
      { type: 'valve', lineupNo: 'v2', valvePosition: 'closed', points: [{ x: 307, y: 106 }] },
    ]);
    expect(plan.markups.some((m) => m.positionUnmarked)).toBe(false);
    // Painted shapes are part of the drawing, not comments: never listed as left out.
    expect(plan.skipped).toEqual([]);
  });
});

describe('pairing numbers with valve fills', () => {
  it('pairs the closest number and fill first, so a number never takes its neighbour', () => {
    const box = (x: number) => ({ x, y: 100, width: 0, height: 0 });
    // v2 sits right on the red valve; v1 is further from it but still in reach. Taking them in
    // reading order would give v1 the red valve and v2 the green one.
    const plan = planCommentImport(
      [
        { page: 1, subtype: 'FreeText', text: 'v1', rect: box(0) },
        { page: 1, subtype: 'FreeText', text: 'v2', rect: box(20) },
        { page: 1, subtype: 'Square', rect: box(18), fill: [1, 0, 0] },
        { page: 1, subtype: 'Square', rect: box(50), fill: [0, 0.8, 0] },
      ],
      { medium: 'nitrogen', scopeColours: [] },
    );
    expect(plan.markups.map((m) => `${m.lineupNo} ${m.valvePosition} ${m.points[0].x}`)).toEqual(['v1 open 50', 'v2 closed 18']);
    expect(plan.skipped).toEqual([]);
  });
});
