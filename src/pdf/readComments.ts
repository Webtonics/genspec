/**
 * Reads the comments (annotations) an engineer left on a drawing in Acrobat or Bluebeam:
 * text, callout leaders, fill colours, ink and highlighter strokes. Read with pdf-lib,
 * which sees every entry (pdfjs leaves out fill colours and callout lines). The drawing
 * itself is only read, never changed.
 */
import { PDFArray, type PDFDocument, PDFDict, PDFHexString, PDFName, PDFNumber, type PDFObject, PDFString } from 'pdf-lib';
import type { DrawingComment, Rgb } from '@/markup/importComments';
import type { Point } from '@/model/types';

/** Maps a point in a page's own PDF space (0-based page index) to the sheet as shown. */
export type ToSheet = (pageIndex: number, x: number, y: number) => Point;

/** Not comments: the note window behind a comment, links and form fields. */
const NOT_COMMENTS = new Set(['Popup', 'Link', 'Widget']);
/** Hidden and NoView annotation flags. */
const HIDDEN_FLAGS = 2 | 32;

function numbers(doc: PDFDocument, obj: PDFObject | undefined): number[] {
  const arr = obj instanceof PDFArray ? obj : obj ? doc.context.lookup(obj) : undefined;
  if (!(arr instanceof PDFArray)) return [];
  const out: number[] = [];
  for (let i = 0; i < arr.size(); i++) {
    const v = arr.lookup(i);
    if (v instanceof PDFNumber) out.push(v.asNumber());
  }
  return out;
}

function textOf(obj: PDFObject | undefined): string | undefined {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return obj.decodeText();
  return undefined;
}

/** A PDF colour array (grey, RGB or CMYK) as RGB from 0 to 1. */
export function pdfColour(c: number[]): Rgb | undefined {
  if (c.length === 1) return [c[0], c[0], c[0]];
  if (c.length === 3) return [c[0], c[1], c[2]];
  if (c.length === 4) {
    const k = 1 - c[3];
    return [(1 - c[0]) * k, (1 - c[1]) * k, (1 - c[2]) * k];
  }
  return undefined;
}

const pairs = (n: number[], toSheet: (x: number, y: number) => Point): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i + 1 < n.length; i += 2) out.push(toSheet(n[i], n[i + 1]));
  return out;
};

/** Every visible comment on every page, placed on the sheet as shown. */
export function readComments(doc: PDFDocument, toSheet: ToSheet): DrawingComment[] {
  const out: DrawingComment[] = [];
  doc.getPages().forEach((page, pageIndex) => {
    const annots = page.node.Annots();
    if (!annots) return;
    const map = (x: number, y: number) => toSheet(pageIndex, x, y);
    for (let i = 0; i < annots.size(); i++) {
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const subtype = annot.get(PDFName.of('Subtype'));
      const kind = subtype instanceof PDFName ? subtype.decodeText() : '';
      if (!kind || NOT_COMMENTS.has(kind)) continue;
      const flags = annot.lookup(PDFName.of('F'));
      if (flags instanceof PDFNumber && flags.asNumber() & HIDDEN_FLAGS) continue;
      // A reply in a comment thread repeats nothing on the sheet.
      if (annot.get(PDFName.of('IRT'))) continue;
      const r = numbers(doc, annot.get(PDFName.of('Rect')));
      if (r.length !== 4) continue;
      const corners = [map(r[0], r[1]), map(r[2], r[1]), map(r[0], r[3]), map(r[2], r[3])];
      const xs = corners.map((p) => p.x);
      const ys = corners.map((p) => p.y);
      const rect = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };

      const comment: DrawingComment = { page: pageIndex + 1, subtype: kind, rect };
      const text = textOf(annot.lookup(PDFName.of('Contents')))?.trim();
      if (text) comment.text = text;
      const colour = pdfColour(numbers(doc, annot.get(PDFName.of('C'))));
      if (colour) comment.colour = colour;
      const fill = pdfColour(numbers(doc, annot.get(PDFName.of('IC'))));
      if (fill) comment.fill = fill;
      const ca = annot.lookup(PDFName.of('CA'));
      if (ca instanceof PDFNumber) comment.opacity = ca.asNumber();

      // A callout's leader starts at its arrow, on the item it points at.
      const cl = numbers(doc, annot.get(PDFName.of('CL')));
      if (cl.length >= 4) comment.tip = map(cl[0], cl[1]);

      const strokes: Point[][] = [];
      const ink = annot.lookup(PDFName.of('InkList'));
      if (ink instanceof PDFArray) {
        for (let k = 0; k < ink.size(); k++) strokes.push(pairs(numbers(doc, ink.get(k)), map));
      }
      const vertices = numbers(doc, annot.get(PDFName.of('Vertices')));
      if (vertices.length >= 4) strokes.push(pairs(vertices, map));
      const line = numbers(doc, annot.get(PDFName.of('L')));
      if (line.length === 4) strokes.push(pairs(line, map));
      // A highlight covers quads of text; its centreline runs mid left edge to mid right edge.
      const quads = numbers(doc, annot.get(PDFName.of('QuadPoints')));
      for (let q = 0; q + 7 < quads.length; q += 8) {
        const [x1, y1, x2, y2, x3, y3, x4, y4] = quads.slice(q, q + 8);
        strokes.push([map((x1 + x3) / 2, (y1 + y3) / 2), map((x2 + x4) / 2, (y2 + y4) / 2)]);
      }
      const drawn = strokes.filter((s) => s.length >= 2);
      if (drawn.length) comment.strokes = drawn;
      out.push(comment);
    }
  });
  return out;
}
