/**
 * Layout of a note callout (a text box with a leader arrow to the item it is
 * about), shared by the studio overlay and the PDF export so the note wraps and
 * sits the same on screen and on paper. Sizes are PDF points at symbol scale 1.
 */
import type { Point } from '@/model/types';

/** Helvetica advance widths for ASCII 32 to 126, per 1000 em (from the standard font metrics). */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667,
  778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222,
  222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

export const CALLOUT_FONT = 'Helvetica, Arial, sans-serif';
const FONT_SIZE = 8;
const MAX_TEXT_WIDTH = 150;
const PAD_X = 4;
const PAD_Y = 3;
const LINE_HEIGHT = 1.22;
const ARROW_LENGTH = 7;
const ARROW_HALF_WIDTH = 3;
/** Shown, and used for the box size, while the note is still empty. */
export const CALLOUT_PLACEHOLDER = 'Type the note';

/** Width of a string in Helvetica at a font size, in points. */
export function textWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    units += c >= 32 && c <= 126 ? HELVETICA[c - 32] : 556;
  }
  return (units * size) / 1000;
}

/** Break a note into lines no wider than maxWidth. Line breaks typed by the engineer are kept. */
export function wrapNote(text: string, maxWidth: number, size: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size) <= maxWidth || !line) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
      // A single word wider than the box (a long tag) is split where it overflows.
      while (textWidth(line, size) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size) > maxWidth) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  // Drop blank lines at the end, keep blank lines between paragraphs.
  while (lines.length > 1 && !lines[lines.length - 1]) lines.pop();
  return lines;
}

export type CalloutLayout = {
  box: { x: number; y: number; width: number; height: number };
  /** Text lines with their baseline positions. */
  lines: { text: string; x: number; y: number }[];
  fontSize: number;
  /** From the box edge to the arrow tip, or null when the tip is inside the box. */
  leader: [Point, Point] | null;
  /** Open arrowhead: one wing, the tip, the other wing. */
  arrow: [Point, Point, Point] | null;
  /** No note typed yet: the lines hold the placeholder. */
  empty: boolean;
  strokeWidth: number;
};

/** Where everything of a callout goes. points[0] is the arrow tip, points[1] the box's top-left corner. */
export function calloutLayout(points: Point[], text: string | undefined, scale = 1): CalloutLayout {
  const tip = points[0];
  const corner = points[1] ?? points[0];
  const size = FONT_SIZE * scale;
  const padX = PAD_X * scale;
  const padY = PAD_Y * scale;
  const empty = !text?.trim();
  const wrapped = wrapNote(empty ? CALLOUT_PLACEHOLDER : (text ?? ''), MAX_TEXT_WIDTH * scale, size);
  const textW = Math.max(...wrapped.map((l) => textWidth(l, size)), size);
  const lineH = size * LINE_HEIGHT;
  const box = {
    x: corner.x,
    y: corner.y,
    width: textW + 2 * padX,
    height: 2 * padY + (wrapped.length - 1) * lineH + size,
  };
  const lines = wrapped.map((l, i) => ({ text: l, x: box.x + padX, y: box.y + padY + i * lineH + size * 0.8 }));

  // The leader leaves the box at the point of its outline nearest the tip.
  const from = {
    x: Math.min(Math.max(tip.x, box.x), box.x + box.width),
    y: Math.min(Math.max(tip.y, box.y), box.y + box.height),
  };
  const len = Math.hypot(tip.x - from.x, tip.y - from.y);
  let leader: CalloutLayout['leader'] = null;
  let arrow: CalloutLayout['arrow'] = null;
  if (len > 2 * scale) {
    leader = [from, tip];
    const ux = (tip.x - from.x) / len;
    const uy = (tip.y - from.y) / len;
    const a = Math.min(ARROW_LENGTH * scale, len * 0.6);
    const w = ARROW_HALF_WIDTH * scale * (a / (ARROW_LENGTH * scale));
    const back = { x: tip.x - ux * a, y: tip.y - uy * a };
    arrow = [
      { x: back.x - uy * w, y: back.y + ux * w },
      tip,
      { x: back.x + uy * w, y: back.y - ux * w },
    ];
  }
  return { box, lines, fontSize: size, leader, arrow, empty, strokeWidth: 1.1 * scale };
}

/** Extent of a callout: its box and its arrow tip. */
export function calloutBounds(points: Point[], text: string | undefined, scale = 1) {
  const { box } = calloutLayout(points, text, scale);
  const tip = points[0];
  return {
    minX: Math.min(box.x, tip.x),
    minY: Math.min(box.y, tip.y),
    maxX: Math.max(box.x + box.width, tip.x),
    maxY: Math.max(box.y + box.height, tip.y),
  };
}
