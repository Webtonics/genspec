/**
 * Prepares the client's drawing for the test pack so each sheet comes out the
 * way the Markup studio shows it:
 *
 * - the visible area is the page's crop box, as pdfjs shows it, so markup
 *   coordinates (page points from the visible top-left) line up;
 * - the page's /Rotate is applied, so a portrait page shown landscape is exported
 *   landscape, not sideways, plus any turn the engineer gave a sheet scanned sideways;
 * - comments already on the drawing (an engineer's Acrobat or Bluebeam markups)
 *   are drawn into the page, since the studio shows them and embedding a page
 *   copies its content only.
 *
 * Works on a parsed copy: the drawing stored on the job is never altered.
 */
import {
  type PDFDocument,
  type PDFPage,
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
} from 'pdf-lib';
import { normalizeRotation } from '@/markup/sheet';
import type { Drawing } from '@/model/types';

export { normalizeRotation };

export type Box = { left: number; bottom: number; right: number; top: number };

/**
 * Where to draw an embedded page (w by h points, unrotated) so it appears turned
 * clockwise by `rotation`, with its displayed sheet's bottom-left at (0, 0).
 * pdf-lib turns counterclockwise about (x, y), so a clockwise turn is a negative angle.
 */
export function rotatedPlacement(rotation: number, w: number, h: number) {
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: 0, y: w, rotate: -90, width: h, height: w };
    case 180:
      return { x: w, y: h, rotate: 180, width: w, height: h };
    case 270:
      return { x: h, y: 0, rotate: 90, width: h, height: w };
    default:
      return { x: 0, y: 0, rotate: 0, width: w, height: h };
  }
}

/** The part of the page a viewer shows: the crop box clipped to the media box. */
export function visibleBox(page: PDFPage): Box {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const left = Math.max(media.x, crop.x);
  const bottom = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  if (right - left < 1 || top - bottom < 1) {
    return { left: media.x, bottom: media.y, right: media.x + media.width, top: media.y + media.height };
  }
  return { left, bottom, right, top };
}

const num = (v: unknown, fallback = 0) => (v instanceof PDFNumber ? v.asNumber() : fallback);

function numbers(doc: PDFDocument, v: unknown): number[] | null {
  const arr = v instanceof PDFRef ? doc.context.lookup(v) : v;
  if (!(arr instanceof PDFArray)) return null;
  return arr.asArray().map((x) => num(doc.context.lookup(x)));
}

/** Annotation flags that keep a comment off the screen (Hidden, NoView), as viewers honour them. */
const HIDDEN_FLAGS = 2 | 32;

/** The normal appearance stream of an annotation, by reference so it can be drawn as an XObject. */
function normalAppearance(doc: PDFDocument, annot: PDFDict): PDFRef | null {
  const ap = annot.lookup(PDFName.of('AP'));
  if (!(ap instanceof PDFDict)) return null;
  let n = ap.get(PDFName.of('N'));
  const resolved = n instanceof PDFRef ? doc.context.lookup(n) : n;
  if (resolved instanceof PDFDict && !(resolved instanceof PDFStream)) {
    // Several appearance states (check boxes and the like): use the current one.
    const state = annot.get(PDFName.of('AS'));
    n = state instanceof PDFName ? resolved.get(state) : undefined;
  }
  if (n instanceof PDFRef) return doc.context.lookup(n) instanceof PDFStream ? n : null;
  if (n instanceof PDFStream) return doc.context.register(n);
  return null;
}

/**
 * The matrix that draws an appearance stream into its annotation rectangle (PDF
 * 32000-1, 12.5.5): the stream's box, after its own Matrix, is scaled and moved
 * onto Rect. null when the appearance has no area.
 */
export function appearanceMatrix(rect: number[], bbox: number[], matrix: number[] = [1, 0, 0, 1, 0, 0]) {
  const [a, b, c, d, e, f] = matrix;
  const corners = [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[1]],
    [bbox[0], bbox[3]],
    [bbox[2], bbox[3]],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const rx0 = Math.min(rect[0], rect[2]);
  const ry0 = Math.min(rect[1], rect[3]);
  const rw = Math.abs(rect[2] - rect[0]);
  const rh = Math.abs(rect[3] - rect[1]);
  if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6 || rw < 1e-6 || rh < 1e-6) return null;
  const sx = rw / (x1 - x0);
  const sy = rh / (y1 - y0);
  return [sx, 0, 0, sy, rx0 - x0 * sx, ry0 - y0 * sy] as const;
}

/**
 * Draw the page's visible comments into its content, in their stacking order, and
 * return how many were drawn. Popups (the notes behind a comment) are not drawn,
 * matching what the studio shows.
 */
export function drawCommentsIntoPage(doc: PDFDocument, page: PDFPage): number {
  const annots = page.node.Annots();
  if (!annots || annots.size() === 0) return 0;
  // Normalising fences the page's own content in a saved graphics state, so whatever
  // it leaves set (a transform, a clip) cannot move the comments drawn after it.
  page.node.normalize();
  const ops = [];
  for (let i = 0; i < annots.size(); i++) {
    const annot = annots.lookup(i);
    if (!(annot instanceof PDFDict)) continue;
    const subtype = annot.get(PDFName.of('Subtype'));
    if (subtype === PDFName.of('Popup') || subtype === PDFName.of('Link')) continue;
    if (num(annot.lookup(PDFName.of('F'))) & HIDDEN_FLAGS) continue;
    const ref = normalAppearance(doc, annot);
    const rect = numbers(doc, annot.get(PDFName.of('Rect')));
    if (!ref || !rect || rect.length !== 4) continue;
    const stream = doc.context.lookup(ref) as PDFStream;
    const bbox = numbers(doc, stream.dict.get(PDFName.of('BBox')));
    if (!bbox || bbox.length !== 4) continue;
    const matrix = numbers(doc, stream.dict.get(PDFName.of('Matrix')));
    const m = appearanceMatrix(rect, bbox, matrix?.length === 6 ? matrix : undefined);
    if (!m) continue;
    const name = page.node.newXObject('GsComment', ref);
    ops.push(pushGraphicsState(), concatTransformationMatrix(...m), drawObject(name), popGraphicsState());
  }
  if (!ops.length) return 0;
  page.node.addContentStream(doc.context.register(doc.context.contentStream(ops)));
  return ops.length / 4;
}

export type SourceSheet = { page: PDFPage; box: Box; rotation: 0 | 90 | 180 | 270 };

/** Every sheet of the drawing, with its visible box and rotation, and its comments drawn in unless they were imported as markups. */
export function prepareSheets(source: PDFDocument, turns?: Drawing['turns'], comments = true): SourceSheet[] {
  return source.getPages().map((page, i) => {
    if (comments) drawCommentsIntoPage(source, page);
    const turn = turns?.[i + 1] ?? 0;
    return { page, box: visibleBox(page), rotation: normalizeRotation(page.getRotation().angle + turn) };
  });
}
