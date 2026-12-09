import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { type DrawingText, VALVE_TAG_PATTERN, nearestTag, placeTextRun } from './drawingText';
import type { Matrix } from './lineSnap';

beforeAll(async () => {
  // Run the pdfjs worker on the main thread so text can be read in Node.
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
});

describe('valve tag pattern', () => {
  it('matches function letter tags, with or without an area number', () => {
    for (const tag of ['MV-101', 'KV-101', 'XV-2001', 'SDV-12', 'ESDV-301A', 'PSV-101', '82-ESDV-301', '82-SDV-302', '82-FCV-001']) {
      expect(VALVE_TAG_PATTERN.test(tag), tag).toBe(true);
    }
  });

  it('matches area number plus valve type code tags', () => {
    for (const tag of ['45BA-195', '45GL-027', '45CH-016', '45BB-020', '45BA-233A']) {
      expect(VALVE_TAG_PATTERN.test(tag), tag).toBe(true);
    }
  });

  it('leaves line numbers, instruments and spec breaks alone', () => {
    for (const tag of ['12"-EXP-001', 'PI-101', 'PT-002', '82-PT-002', '91492', 'P82007', 'TP-012', 'NOTE 14']) {
      expect(VALVE_TAG_PATTERN.test(tag), tag).toBe(false);
    }
  });

  it('lets the valve tool pick up an area numbered tag', () => {
    const texts: DrawingText[] = [{ str: '45BA-195', x: 200, y: 600, width: 30, height: 6 }];
    expect(nearestTag(texts, { x: 196, y: 588 })).toBe('45BA-195');
  });
});

describe('placing text runs', () => {
  it('centres upright text on its run, as before', () => {
    // A 10 pt run 40 pt long at (100, 142) on the sheet, upright.
    const t = placeTextRun('MV-101', [10, 0, 0, -10, 100, 142], 40, 10);
    expect(t).toMatchObject({ x: 120, y: 137, width: 40, height: 10 });
  });

  it('centres vertical text along its own direction', () => {
    // Reading bottom to top: the run goes up the sheet and its glyphs sit to the left of the baseline.
    const t = placeTextRun('4"-P-001', [0, -10, -10, 0, 100, 342] as Matrix, 40, 10);
    expect(t.x).toBeCloseTo(95);
    expect(t.y).toBeCloseTo(322);
  });
});

describe('text on a rotated sheet', () => {
  /** A portrait page shown landscape (/Rotate 270), as client P&IDs often are. */
  async function rotatedSheet() {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.setRotation(degrees(270));
    // Reads left to right on the sheet as shown: drawn pointing down the portrait page.
    page.drawText('45BA-195', { x: 300, y: 500, size: 10, font, rotate: degrees(-90) });
    // Reads bottom to top on the sheet as shown: drawn level on the portrait page.
    page.drawText('LINE-001', { x: 100, y: 200, size: 10, font });
    const bytes = await doc.save();
    return { bytes, advance: (s: string) => font.widthOfTextAtSize(s, 10) };
  }

  it('finds each run where it is printed on the sheet as shown', async () => {
    const { bytes, advance } = await rotatedSheet();
    const pdf = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    expect([viewport.width, viewport.height]).toEqual([842, 595]);

    const runs = (await page.getTextContent()).items.flatMap((item) =>
      'str' in item && item.str.trim()
        ? [placeTextRun(item.str, pdfjs.Util.transform(viewport.transform, item.transform) as Matrix, item.width, Math.hypot(item.transform[2], item.transform[3]))]
        : [],
    );
    const at = (s: string) => runs.find((r) => r.str === s);
    const toSheet = (x: number, y: number) => viewport.convertToViewportPoint(x, y) as [number, number];

    // Horizontal on the sheet: centre is half the run to the right of its start, half a glyph up.
    const [hx, hy] = toSheet(300, 500);
    expect(at('45BA-195')?.x).toBeCloseTo(hx + advance('45BA-195') / 2, 0);
    expect(at('45BA-195')?.y).toBeCloseTo(hy - 5, 0);

    // Vertical on the sheet: centre is half the run up from its start, half a glyph to the left.
    const [vx, vy] = toSheet(100, 200);
    expect(at('LINE-001')?.x).toBeCloseTo(vx - 5, 0);
    expect(at('LINE-001')?.y).toBeCloseTo(vy - advance('LINE-001') / 2, 0);
    await pdf.destroy();
  });
});
