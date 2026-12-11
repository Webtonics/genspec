/**
 * Every markup symbol as simple primitives (lines, circles, polygons) and texts
 * around its anchor point, in PDF points. The Markup studio draws them as SVG and
 * the test pack as PDF from this one definition, so a symbol prints exactly as it
 * shows. Rotation turns the shape; texts stay upright and move beside it.
 */
import type { FittingKind, Markup, Point, ValvePosition } from '@/model/types';
import type { SymbolType } from './ops';

/**
 * markup: red (amber in SCADA); instrument: blue; sheet: the paper colour, white in print;
 * open: green, for an open valve in the house colours; lineup: orange, the line-up number box.
 */
export type Ink = 'markup' | 'instrument' | 'sheet' | 'open' | 'lineup';

/** House drawing style from Settings that changes how a symbol looks. */
export type SymbolStyle = { /** Open valves green, closed red. Off: closed solid, open hollow. */ valveColours?: boolean };

export type Prim =
  | { k: 'line'; a: Point; b: Point; w: number; ink: Ink; round?: boolean }
  | { k: 'circle'; c: Point; r: number; fill?: Ink; stroke?: Ink; w?: number }
  | { k: 'poly'; pts: Point[]; closed: boolean; fill?: Ink; stroke?: Ink; w?: number; round?: boolean };

/** Text beside or inside a symbol. halo: outlined in the paper colour so it reads over linework. */
export type SymbolText = {
  text: string;
  x: number;
  y: number;
  size: number;
  anchor: 'start' | 'middle' | 'end';
  ink: Ink;
  halo: boolean;
  weight?: 600 | 700;
};

/** What a symbol's look depends on. */
export type SymbolSpec = { type: SymbolType } & Pick<
  Markup,
  'valvePosition' | 'fitting' | 'tag' | 'size' | 'size2' | 'text' | 'rotation' | 'toPage' | 'line'
>;

export type Box = [x: number, y: number, width: number, height: number];

const P = (x: number, y: number): Point => ({ x, y });

/** Points around an ellipse, for a dot drawn as a polygon. */
function ellipse(cx: number, cy: number, rx: number, ry: number, steps = 16): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI;
    return P(Math.round((cx + rx * Math.cos(a)) * 100) / 100, Math.round((cy + ry * Math.sin(a)) * 100) / 100);
  });
}

/** Points along a circular arc, for shapes drawn as polygons. Angles in degrees, clockwise from +x (y down). */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps = 10): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return P(Math.round((cx + r * Math.cos(a)) * 100) / 100, Math.round((cy + r * Math.sin(a)) * 100) / 100);
  });
}

export const isClosed = (p?: ValvePosition) => p === 'closed' || p === 'locked closed';

export function positionAbbrev(p?: ValvePosition): string {
  return p === 'locked closed' ? 'LC' : p === 'locked open' ? 'LO' : p === 'open' ? 'OPEN' : 'CLOSED';
}

/** PI-101 gives ["PI", "101"] for the bubble. */
export function splitInstrumentTag(tag: string): [string, string] {
  const i = tag.indexOf('-');
  return i < 0 ? [tag, ''] : [tag.slice(0, i), tag.slice(i + 1)];
}

/** A size as printed: 16 gives 16", 1-1/2 gives 1-1/2". Blank stays blank. */
export function fmtSize(size?: string): string {
  const s = size?.trim() ?? '';
  return !s || s.endsWith('"') ? s : `${s}"`;
}

/** Symbol extent around its anchor before rotation: [x, y, width, height]. */
const BOXES: Record<Exclude<SymbolType, 'fitting'>, Box> = {
  blind: [-6.5, -17, 13, 23],
  vent: [-7, -18, 14, 21],
  drain: [-7.5, -3, 15, 22],
  fill: [-19, -19, 21.5, 21.5],
  gauge: [-11, -29.5, 22, 31.5],
  recorder: [-11, -29.5, 22, 31.5],
  valve: [-11.5, -8, 23, 16],
  joint: [-5.5, -9.5, 11, 19],
  dbb: [-24.5, -8, 49, 28],
  tieIn: [-2.5, -26, 27, 28.5],
  offSheet: [-14, -7, 28, 14],
  newMark: [-4, -7, 8, 24],
};

const FITTING_BOXES: Record<FittingKind, Box> = {
  reducer: [-7, -7.5, 14, 15],
  reducingTee: [-11, -12, 22, 15],
  cap: [-9, -6.5, 15.5, 13],
  crossing: [-12, -7.5, 24, 9],
  cut: [-6, -7.5, 12, 15],
};

export function symbolBox(type: SymbolType, fitting?: FittingKind): Box {
  return type === 'fitting' ? FITTING_BOXES[fitting ?? 'reducer'] : BOXES[type];
}

/** Turn a point a multiple of 90 degrees clockwise (y down) about the anchor. */
function turn(p: Point, rotation: number): Point {
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return P(-p.y, p.x);
    case 180:
      return P(-p.x, -p.y);
    case 270:
      return P(p.y, -p.x);
    default:
      return p;
  }
}

/** Symbol box after rotation (a quarter turn or more) and scaling, still relative to the anchor. */
export function rotatedBox(type: SymbolType, rotation = 0, scale = 1, fitting?: FittingKind): Box {
  const [x, y, w, h] = symbolBox(type, fitting).map((v) => v * scale);
  const corners = [P(x, y), P(x + w, y + h)].map((p) => turn(p, rotation));
  const minX = Math.min(corners[0].x, corners[1].x);
  const minY = Math.min(corners[0].y, corners[1].y);
  return [minX, minY, Math.abs(corners[1].x - corners[0].x), Math.abs(corners[1].y - corners[0].y)];
}

/** Valve body: two triangles meeting at (cx, cy), along x, half length l and half height h. */
function bowtie(cx: number, cy: number, l: number, h: number, fill: Ink, w = 1.5): Prim[] {
  return [
    { k: 'poly', pts: [P(cx - l, cy - h), P(cx - l, cy + h), P(cx, cy)], closed: true, fill, stroke: 'markup', w },
    { k: 'poly', pts: [P(cx + l, cy - h), P(cx + l, cy + h), P(cx, cy)], closed: true, fill, stroke: 'markup', w },
  ];
}

/** The same along y, for a valve on a vertical branch. */
function bowtieUpright(cx: number, cy: number, l: number, h: number, fill: Ink, w = 1.2): Prim[] {
  return [
    { k: 'poly', pts: [P(cx - h, cy - l), P(cx + h, cy - l), P(cx, cy)], closed: true, fill, stroke: 'markup', w },
    { k: 'poly', pts: [P(cx - h, cy + l), P(cx + h, cy + l), P(cx, cy)], closed: true, fill, stroke: 'markup', w },
  ];
}

function fittingPrims(kind: FittingKind): Prim[] {
  switch (kind) {
    case 'reducer':
      // Large end on the left, small end on the right.
      return [{ k: 'poly', pts: [P(-6, -6.5), P(6, -3.5), P(6, 3.5), P(-6, 6.5)], closed: true, fill: 'sheet', stroke: 'markup', w: 1.5 }];
    case 'reducingTee':
      // Run along the pipe, smaller branch off the top.
      return [
        { k: 'line', a: P(-10, 0), b: P(10, 0), w: 2.2, ink: 'markup' },
        { k: 'line', a: P(0, 0), b: P(0, -11), w: 1.6, ink: 'markup' },
        { k: 'circle', c: P(0, 0), r: 2.4, fill: 'markup' },
      ];
    case 'cap':
      // Pipe end closed off on the right.
      return [
        { k: 'line', a: P(-8, 0), b: P(-2, 0), w: 1.6, ink: 'markup' },
        { k: 'poly', pts: arc(-2, 0, 5.5, -90, 90), closed: true, fill: 'markup' },
      ];
    case 'crossing':
      // The new line hops over the one it crosses: no connection.
      return [{ k: 'poly', pts: [P(-11, 0), ...arc(0, 0, 6, 180, 360), P(11, 0)], closed: false, stroke: 'markup', w: 1.6, round: true }];
    case 'cut':
      // Two bars across the pipe where it is cut.
      return [
        { k: 'line', a: P(-4.5, 6.5), b: P(-0.5, -6.5), w: 1.8, ink: 'markup' },
        { k: 'line', a: P(0.5, 6.5), b: P(4.5, -6.5), w: 1.8, ink: 'markup' },
      ];
  }
}

/** The symbol as primitives around (0, 0), before rotation. */
export function symbolPrims(spec: Pick<SymbolSpec, 'type' | 'valvePosition' | 'fitting'>, style: SymbolStyle = {}): Prim[] {
  const openInk: Ink = style.valveColours ? 'open' : 'sheet';
  switch (spec.type) {
    case 'blind':
      // Spectacle blind: solid blank on the line, open spacer ring beside it.
      return [
        { k: 'line', a: P(0, 0), b: P(0, -11), w: 1.6, ink: 'markup' },
        { k: 'circle', c: P(0, -11), r: 4.2, fill: 'sheet', stroke: 'markup', w: 1.6 },
        { k: 'circle', c: P(0, 0), r: 4.6, fill: 'markup' },
      ];
    case 'vent':
      return [
        { k: 'circle', c: P(0, 0), r: 2, fill: 'markup' },
        { k: 'line', a: P(0, 0), b: P(0, -15), w: 1.6, ink: 'markup' },
        { k: 'poly', pts: [P(-5, -9.5), P(0, -16), P(5, -9.5)], closed: false, stroke: 'markup', w: 1.6, round: true },
      ];
    case 'drain':
      return [
        { k: 'circle', c: P(0, 0), r: 2, fill: 'markup' },
        { k: 'line', a: P(0, 0), b: P(0, 10), w: 1.6, ink: 'markup' },
        { k: 'poly', pts: [P(-6, 10), P(6, 10), P(0, 17.5)], closed: true, fill: 'sheet', stroke: 'markup', w: 1.5, round: true },
      ];
    case 'fill':
      // Hose connection with the flow arrow pointing into the line.
      return [
        { k: 'circle', c: P(-14, -14), r: 3.6, fill: 'sheet', stroke: 'markup', w: 1.5 },
        { k: 'line', a: P(-11.4, -11.4), b: P(-4, -4), w: 1.6, ink: 'markup' },
        { k: 'poly', pts: [P(0, 0), P(-7, -2.6), P(-2.6, -7)], closed: true, fill: 'markup' },
      ];
    case 'gauge':
    case 'recorder':
      return [
        { k: 'line', a: P(0, 0), b: P(0, -9), w: 1.2, ink: 'instrument' },
        { k: 'circle', c: P(0, -18.5), r: 9.5, fill: 'sheet', stroke: 'instrument', w: 1.4 },
        ...(spec.type === 'recorder' ? [{ k: 'line' as const, a: P(-5.5, -9.6), b: P(5.5, -9.6), w: 1.2, ink: 'instrument' as const, round: true }] : []),
      ];
    case 'valve':
      return bowtie(0, 0, 10, 6.5, isClosed(spec.valvePosition) ? 'markup' : openInk);
    case 'joint':
      return [
        { k: 'line', a: P(-2.6, -8), b: P(-2.6, 8), w: 2.2, ink: 'markup' },
        { k: 'line', a: P(2.6, -8), b: P(2.6, 8), w: 2.2, ink: 'markup' },
      ];
    case 'fitting':
      return fittingPrims(spec.fitting ?? 'reducer');
    case 'dbb': {
      // Two block valves in a row with the bleed between them. Isolating (blocks closed)
      // the bleed is open to prove the isolation; with the blocks open it is shut.
      const closed = isClosed(spec.valvePosition);
      const block: Ink = closed ? 'markup' : openInk;
      return [
        ...bowtie(-14, 0, 9, 6.5, block),
        ...bowtie(14, 0, 9, 6.5, block),
        { k: 'line', a: P(-5, 0), b: P(5, 0), w: 1.5, ink: 'markup' },
        { k: 'line', a: P(0, 0), b: P(0, 7), w: 1.3, ink: 'markup' },
        ...bowtieUpright(0, 11, 4, 3.5, closed ? openInk : 'markup'),
        { k: 'line', a: P(0, 15), b: P(0, 19.5), w: 1.3, ink: 'markup' },
      ];
    }
    case 'tieIn':
      // Exact point on the line, with a hexagon bubble carrying the tie-in number up and to
      // the right on a short leader, clear of the line and of a branch leaving it.
      return [
        { k: 'circle', c: P(0, 0), r: 2.2, fill: 'markup' },
        { k: 'line', a: P(0, 0), b: P(8.43, -10.23), w: 1.2, ink: 'markup' },
        {
          k: 'poly',
          pts: [P(23.5, -17), P(18.75, -25.2), P(9.25, -25.2), P(4.5, -17), P(9.25, -8.8), P(18.75, -8.8)],
          closed: true,
          fill: 'sheet',
          stroke: 'markup',
          w: 1.4,
        },
      ];
    case 'offSheet':
      // Arrow-shaped flag pointing the way the line continues.
      return [{ k: 'poly', pts: [P(-13, -6), P(7, -6), P(13, 0), P(7, 6), P(-13, 6)], closed: true, fill: 'sheet', stroke: 'markup', w: 1.4 }];
    case 'newMark':
      // The engineer's mark for a newly constructed line: two bars across it, a red dot below.
      return [
        { k: 'line', a: P(-1.7, -6), b: P(-1.7, 9.5), w: 1.4, ink: 'markup' },
        { k: 'line', a: P(1.7, -6), b: P(1.7, 9.5), w: 1.4, ink: 'markup' },
        { k: 'poly', pts: ellipse(0, 13, 3.2, 3.9), closed: true, fill: 'markup' },
      ];
  }
}

const label = (text: string, x: number, y: number, anchor: SymbolText['anchor'] = 'start', size = 7): SymbolText => ({
  text,
  x,
  y,
  size,
  anchor,
  ink: 'markup',
  halo: true,
  weight: 700,
});

/** A label clear of the (rotated) symbol: above it on a horizontal line, to its right on a vertical one. */
function besideBox(type: SymbolType, rotation: number, fitting: FittingKind | undefined, text: string, size = 7): SymbolText {
  const [x, y, w, h] = rotatedBox(type, rotation, 1, fitting);
  return rotation % 180 === 0 ? label(text, x + w / 2, y - 2.5, 'middle', size) : label(text, x + w + 2.5, y + h / 2 + size * 0.35, 'start', size);
}

/** Size printed beside a fitting: 30" x 16" for a reducer or tee, 16" for the rest. */
export function fittingSizeLabel(m: Pick<Markup, 'size' | 'size2'>): string {
  const a = fmtSize(m.size);
  const b = fmtSize(m.size2);
  return a && b ? `${a} x ${b}` : a || b;
}

/** Texts around (0, 0) in drawing points before scaling: tags, valve states, sizes, bubble letters. */
export function symbolTexts(m: SymbolSpec): SymbolText[] {
  const rotation = m.rotation ?? 0;
  const vertical = rotation % 180 !== 0;
  const tag = m.tag ?? '';
  switch (m.type) {
    case 'blind':
      return tag ? [vertical ? label(tag, 2, 14) : label(tag, 8, -7)] : [];
    case 'vent':
      return tag ? [label(tag, 6, -12)] : [];
    case 'drain':
      return tag ? [label(tag, 7, 16)] : [];
    case 'fill':
      return tag ? [label(tag, -14, -21, 'middle')] : [];
    case 'joint':
      return tag ? [vertical ? label(tag, 10, -4) : label(tag, 6, -7)] : [];
    case 'valve': {
      const pos = positionAbbrev(m.valvePosition);
      // A new valve carries its size with the tag, like a double block and bleed.
      const sizeTag = [fmtSize(m.size), tag].filter(Boolean).join(' ');
      return [
        ...(sizeTag ? [vertical ? label(sizeTag, 10, -2) : label(sizeTag, 0, -10.5, 'middle')] : []),
        vertical ? label(pos, 10, 6.5, 'start', 5.6) : label(pos, 0, 16, 'middle', 5.6),
      ];
    }
    case 'gauge':
    case 'recorder':
    case 'tieIn': {
      const [letters, number] = splitInstrumentTag(tag);
      const ink: Ink = m.type === 'tieIn' ? 'markup' : 'instrument';
      const [cx, cy] = m.type === 'tieIn' ? [14, -17] : [0, -18.5];
      return [
        { text: letters, x: cx, y: cy + (number ? -1.3 : 2.3), size: number ? 6.6 : 7, anchor: 'middle', ink, halo: false, weight: 700 },
        ...(number ? [{ text: number, x: cx, y: cy + 5.9, size: 5.6, anchor: 'middle' as const, ink, halo: false, weight: 600 as const }] : []),
      ];
    }
    case 'fitting': {
      const size = fittingSizeLabel(m);
      return size ? [besideBox('fitting', rotation, m.fitting, size, 6)] : [];
    }
    case 'dbb': {
      // Tag and state like a valve; the bleed size by the bleed.
      const pos = positionAbbrev(m.valvePosition);
      const bleed = fmtSize(m.size2);
      const sizeTag = [fmtSize(m.size), tag].filter(Boolean).join(' ');
      if (!vertical) {
        return [
          ...(sizeTag ? [label(sizeTag, 0, -10.5, 'middle')] : []),
          label(pos, -5, 15, 'end', 5.6),
          ...(bleed ? [label(`${bleed} bleed`, 5, 15, 'start', 5.6)] : []),
        ];
      }
      return [
        ...(sizeTag ? [label(sizeTag, 10, -2)] : []),
        label(pos, 10, 6.5, 'start', 5.6),
        ...(bleed ? [label(`${bleed} bleed`, -21, 2, 'end', 5.6)] : []),
      ];
    }
    case 'offSheet': {
      // The drawing it continues on (or the sheet of this one) by the flag, the line it carries under it.
      const text = m.text?.trim() || (m.toPage ? `Sheet ${m.toPage}` : tag);
      const line = m.line?.trim();
      const texts = text ? [besideBox('offSheet', rotation, undefined, text)] : [];
      if (line) {
        const [x, y, w, h] = rotatedBox('offSheet', rotation);
        texts.push(vertical ? label(line, x + w + 2.5, y + h / 2 + 10.5, 'start', 5.6) : label(line, x + w / 2, y + h + 7, 'middle', 5.6));
      }
      return texts;
    }
    case 'newMark':
      // Printed bare, as the engineers draw it. The line it marks carries its own number.
      return [];
  }
}


/** A box with text in it, relative to a symbol's anchor before scaling. */
export type Badge = { box: Box; text: SymbolText };

/**
 * A valve's line-up number (v12) in a small box on the pipe just before the valve, clear of
 * its tag and position labels: blue number, orange box, as the engineers mark them.
 */
export function lineupBadge(m: Pick<SymbolSpec, 'type' | 'rotation' | 'fitting'>, no: string, size = 7): Badge {
  const [x] = rotatedBox(m.type, m.rotation ?? 0, 1, m.fitting);
  const w = Math.round((no.length * size * 0.62 + 4) * 10) / 10;
  const h = size + 3;
  const right = x - 2;
  return {
    box: [right - w, -h / 2, w, h],
    text: { text: no, x: right - w / 2, y: size * 0.36, size, anchor: 'middle', ink: 'instrument', halo: false, weight: 700 },
  };
}
