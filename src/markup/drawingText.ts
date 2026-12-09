import type { Point } from '@/model/types';
import type { Matrix } from './lineSnap';

/**
 * A text run on the drawing, centred at (x, y) in page points from the top-left.
 * width is the run's length along its own direction and height its font height,
 * so for vertical text width runs up or down the page.
 */
export type DrawingText = { str: string; x: number; y: number; width: number; height: number };

/**
 * Valve tags as drawn on P&IDs, in two families:
 * - function letters ending in V, optionally after an area number: MV-101, KV-101,
 *   XV-2001, SDV-12, ESDV-301A, PSV-101, 82-ESDV-301, 82-SDV-302;
 * - an area number then a two letter valve type code: 45BA-195 (ball), 45GL-027
 *   (globe), 45CH-016 (check).
 */
export const VALVE_TAG_PATTERN = /^(?:\d{1,3}-?)?[A-Z]{0,4}V-\d{1,4}[A-Z]?$|^\d{1,3}[A-Z]{2}-\d{2,4}[A-Z]?$/;

/**
 * A text run placed on the page from its glyph matrix, already mapped into the
 * top-left page space (so the sheet's rotation is applied). The centre follows the
 * run's own direction, so vertical line numbers and text on rotated sheets land
 * where they are printed, not half a run away.
 *
 * m: the run's text matrix times the viewport transform. advance: its length along
 * the baseline. fontHeight: the glyph height, both in page points.
 */
export function placeTextRun(str: string, m: Matrix, advance: number, fontHeight: number): DrawingText {
  const alongLen = Math.hypot(m[0], m[1]) || 1;
  const upLen = Math.hypot(m[2], m[3]) || 1;
  const half = advance / 2;
  const rise = fontHeight / 2;
  return {
    str,
    x: m[4] + (m[0] / alongLen) * half + (m[2] / upLen) * rise,
    y: m[5] + (m[1] / alongLen) * half + (m[3] / upLen) * rise,
    width: advance,
    height: fontHeight,
  };
}

/**
 * The tag nearest to a point that matches the pattern, within maxDistance points.
 * Lets the valve tool pick up the client's own tag when placed on a drawn valve.
 */
export function nearestTag(
  texts: DrawingText[],
  point: Point,
  pattern: RegExp = VALVE_TAG_PATTERN,
  maxDistance = 40,
): string | undefined {
  let best: string | undefined;
  let bestDistance = maxDistance;
  for (const t of texts) {
    const str = t.str.trim().toUpperCase();
    if (!pattern.test(str)) continue;
    const d = Math.hypot(t.x - point.x, t.y - point.y);
    if (d <= bestDistance) {
      best = str;
      bestDistance = d;
    }
  }
  return best;
}
