/**
 * How a client drawing is shown and printed: a quarter turn per sheet for scans
 * that come in sideways, and a symbol size for dense drawings. Both are display
 * settings on the job's drawing; the PDF itself is never changed.
 */
import type { Drawing, Markup, Point } from '@/model/types';
import { isRotatable, nextRotation, rotationPeriod } from './ops';

export type Quarter = 0 | 90 | 180 | 270;

/** Any angle snapped to a quarter turn in 0 to 270, as PDF /Rotate values are. */
export function normalizeRotation(angle: number): Quarter {
  const r = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  return r as Quarter;
}

/** The extra clockwise turn the engineer gave a sheet, on top of the PDF's own rotation. */
export function pageTurn(drawing: Pick<Drawing, 'turns'> | undefined, page: number): Quarter {
  return normalizeRotation(drawing?.turns?.[page] ?? 0);
}

/** The drawing with one sheet turned to an absolute extra turn. A zero turn is dropped. */
export function withPageTurn<D extends Drawing>(drawing: D, page: number, turn: number): D {
  const turns: Record<number, number> = { ...drawing.turns };
  const q = normalizeRotation(turn);
  if (q) turns[page] = q;
  else delete turns[page];
  const { turns: _old, ...rest } = drawing;
  return (Object.keys(turns).length ? { ...rest, turns } : rest) as D;
}

/**
 * A point on a sheet shown `size` wide and high, after the sheet turns a quarter
 * clockwise: the top-left corner goes to the top-right.
 */
export function turnPoint(p: Point, size: { width: number; height: number }): Point {
  return { x: Math.round((size.height - p.y) * 10) / 10, y: p.x };
}

/**
 * Markups on one page after that sheet turns a quarter clockwise, so each stays on
 * the same spot of the drawing. Valves, blinds, joints and fittings turn with their
 * pipe; vents, drains, instruments and tie-in bubbles stay upright, as they are drawn.
 */
export function turnMarkups(markups: Markup[], page: number, size: { width: number; height: number }): Markup[] {
  if (!markups.some((m) => m.page === page)) return markups;
  return markups.map((m) => {
    if (m.page !== page) return m;
    const next: Markup = { ...m, points: m.points.map((p) => turnPoint(p, size)) };
    if (isRotatable(m.type)) {
      const r = nextRotation(m.rotation, rotationPeriod(m));
      if (r) next.rotation = r;
      else delete next.rotation;
    }
    return next;
  });
}

/** Symbol sizes offered for a drawing, as a fraction of the standard size. */
export const SYMBOL_SCALES = [
  { value: 0.5, label: 'Small (50%)' },
  { value: 0.75, label: 'Reduced (75%)' },
  { value: 1, label: 'Standard' },
  { value: 1.25, label: 'Large (125%)' },
] as const;

/** Symbol and label size for a drawing: 1 unless the engineer chose another. */
export function symbolScale(drawing: Pick<Drawing, 'symbolScale'> | undefined): number {
  const s = drawing?.symbolScale;
  return s && Number.isFinite(s) && s > 0 ? Math.min(Math.max(s, 0.25), 2) : 1;
}
