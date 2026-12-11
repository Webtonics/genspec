/**
 * Small solid shapes filled green or red in the page's own content: the valve colours an
 * engineer painted into the drawing (or that were flattened into it), rather than left as
 * comments. The markup importer uses them like comment fills, to place a numbered valve
 * on its body and read it open or closed.
 */
import type { Point } from '@/model/types';
import type { Rgb } from './importComments';
import { type Matrix, type PathOps, apply, multiply } from './lineSnap';

export type PageFill = { rect: { x: number; y: number; width: number; height: number }; fill: Rgb };

/** The pdfjs operator codes for fill colour and painting, on top of the path ones. */
export type FillOps = PathOps & {
  setFillRGBColor: number;
  fill: number;
  eoFill: number;
  fillStroke: number;
  eoFillStroke: number;
  closeFillStroke: number;
  closeEOFillStroke: number;
  endPath: number;
  stroke: number;
  closeStroke: number;
};

/** Largest shape (points across) kept: a valve body, not a coloured area of the sheet. */
const MAX_SIZE = 40;
/** Shapes this close (points) and the same colour are one painted symbol (a valve's two halves). */
const JOIN = 1.5;

/** pdfjs gives a fill colour as RGB 0 to 255 (typed array) or, in older builds, a hex string. */
function rgbOf(arg: unknown): Rgb | undefined {
  if (typeof arg === 'string' && /^#[0-9a-f]{6}$/i.test(arg)) return [1, 3, 5].map((i) => parseInt(arg.slice(i, i + 2), 16) / 255) as Rgb;
  if (arg && typeof arg === 'object' && 'length' in arg && (arg as ArrayLike<number>).length >= 3) {
    const a = arg as ArrayLike<number>;
    return [a[0] / 255, a[1] / 255, a[2] / 255];
  }
  return undefined;
}

type Box = { x0: number; y0: number; x1: number; y1: number; fill: Rgb };

/**
 * Bounding boxes of filled shapes whose colour `keep` accepts, in page points from the
 * top-left (`toPage` is the viewport transform at scale 1). Touching shapes of one
 * colour are merged, and anything larger than a valve symbol is dropped.
 */
export function fillsFromOperatorList(fnArray: number[], argsArray: unknown[], ops: FillOps, toPage: Matrix, keep: (c: Rgb) => boolean): PageFill[] {
  type State = { ctm: Matrix; fill: Rgb | undefined };
  const stack: State[] = [];
  let state: State = { ctm: [1, 0, 0, 1, 0, 0], fill: undefined };
  let pending: Point[][] = [];
  const boxes: Box[] = [];
  const paintOps = new Set([ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]);
  const dropOps = new Set([ops.endPath, ops.stroke, ops.closeStroke]);

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] as unknown[] | null;
    if (fn === ops.save) stack.push({ ...state });
    else if (fn === ops.restore) state = stack.pop() ?? state;
    else if (fn === ops.transform && args) state = { ...state, ctm: multiply(args as Matrix, state.ctm) };
    else if (fn === ops.paintFormXObjectBegin && args) {
      stack.push({ ...state });
      if (Array.isArray(args[0])) state = { ...state, ctm: multiply(args[0] as Matrix, state.ctm) };
    } else if (fn === ops.paintFormXObjectEnd) state = stack.pop() ?? state;
    else if (fn === ops.setFillRGBColor && args) state = { ...state, fill: rgbOf(args[0]) ?? rgbOf(args) };
    else if (fn === ops.constructPath && args) {
      const m = multiply(state.ctm, toPage);
      const pathOps = args[0] as number[];
      const c = args[1] as number[];
      let j = 0;
      let current: Point[] | null = null;
      const start = () => {
        current = [];
        pending.push(current);
        return current;
      };
      for (const op of pathOps) {
        if (op === ops.moveTo) {
          start().push(apply(m, c[j], c[j + 1]));
          j += 2;
        } else if (op === ops.lineTo) {
          (current ?? start()).push(apply(m, c[j], c[j + 1]));
          j += 2;
        } else if (op === ops.curveTo) {
          const sub = current ?? start();
          for (let k = 0; k < 6; k += 2) sub.push(apply(m, c[j + k], c[j + k + 1]));
          j += 6;
        } else if (op === ops.curveTo2 || op === ops.curveTo3) {
          const sub = current ?? start();
          for (let k = 0; k < 4; k += 2) sub.push(apply(m, c[j + k], c[j + k + 1]));
          j += 4;
        } else if (op === ops.rectangle) {
          const [x, y, w, h] = [c[j], c[j + 1], c[j + 2], c[j + 3]];
          start().push(apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h));
          current = null;
          j += 4;
        }
      }
    } else if (paintOps.has(fn)) {
      const fill = state.fill;
      if (fill && keep(fill))
        for (const sub of pending) {
          if (sub.length < 3) continue;
          const xs = sub.map((p) => p.x);
          const ys = sub.map((p) => p.y);
          boxes.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), fill });
        }
      pending = [];
    } else if (dropOps.has(fn)) pending = [];
  }

  // Join touching shapes of the same colour, so a valve's two halves make one fill.
  const sameColour = (a: Rgb, b: Rgb) => a.every((v, k) => Math.abs(v - b[k]) < 0.02);
  const touching = (a: Box, b: Box) => a.x0 - JOIN <= b.x1 && b.x0 - JOIN <= a.x1 && a.y0 - JOIN <= b.y1 && b.y0 - JOIN <= a.y1;
  const merged: Box[] = [];
  for (const box of boxes) {
    let into = { ...box };
    for (let k = merged.length - 1; k >= 0; k--) {
      const other = merged[k];
      if (sameColour(other.fill, into.fill) && touching(other, into)) {
        into = { x0: Math.min(other.x0, into.x0), y0: Math.min(other.y0, into.y0), x1: Math.max(other.x1, into.x1), y1: Math.max(other.y1, into.y1), fill: into.fill };
        merged.splice(k, 1);
      }
    }
    merged.push(into);
  }
  return merged
    .filter((b) => Math.max(b.x1 - b.x0, b.y1 - b.y0) <= MAX_SIZE && Math.min(b.x1 - b.x0, b.y1 - b.y0) > 0.5)
    .map((b) => ({ rect: { x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 }, fill: b.fill }));
}
