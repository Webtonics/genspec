/**
 * Turns comments an engineer left on a drawing in Acrobat or Bluebeam into GenSpec
 * markups, by the house conventions:
 *
 *   "v12" by a valve                 the valve, with line-up number v12; a green or red
 *                                    fill on it (a comment, or painted into the page) sets
 *                                    it open or closed; with neither it is set closed and
 *                                    flagged for checking
 *   "Install a spade SP 3"           a spade (blind) tagged SP 3, plus the note
 *   "Install a blind SP 5"           a blind flange tagged SP 5, plus the note
 *   injection, fill, vent, drain,    the point at the callout's arrow, plus the note
 *   instrument point, recorder
 *   a highlighter stroke             the test pack scope along it, in the section whose
 *                                    colour is nearest
 *   "Test pack 1, Test pressure..."  left out: GenSpec draws its own legend from the calculations
 *   any other text                   a note callout
 *
 * Pure: the comments come in already in drawing coordinates (points from the top-left
 * of the sheet as shown), so the same rules run in the browser and in tests.
 */
import type { MarkupType, Point, ValvePosition } from '@/model/types';

export type Rgb = [number, number, number];

/** One comment, read from the PDF and placed in drawing coordinates. */
export type DrawingComment = {
  page: number;
  /** The PDF annotation subtype: FreeText, Text, Square, Circle, Polygon, PolyLine, Line, Ink, Highlight... */
  subtype: string;
  text?: string;
  /** Its rectangle on the sheet as shown. */
  rect: { x: number; y: number; width: number; height: number };
  /** Where a callout's leader points (its arrow end). */
  tip?: Point;
  /** Strokes: ink paths, polyline vertices, a line, or a highlight's centrelines. */
  strokes?: Point[][];
  /** Line or text colour, 0 to 1. */
  colour?: Rgb;
  /** Fill colour of a box, circle or polygon, 0 to 1. */
  fill?: Rgb;
  /** 0 to 1; highlighters are drawn see-through. */
  opacity?: number;
};

/** A markup to create, with any list fields it carries (a spade's blind type). */
export type ImportedMarkup = {
  type: MarkupType;
  page: number;
  points: Point[];
  tag?: string;
  text?: string;
  lineupNo?: string;
  valvePosition?: ValvePosition;
  /** A valve with no green or red fill drawn on it: set closed, to be checked. */
  positionUnmarked?: boolean;
  /** Index into the job's sections, for scope highlights matched by colour. */
  sectionIndex?: number;
  listFields?: Record<string, string>;
};

export type ImportSkip = { page: number; subtype: string; reason: string };

export type ImportPlan = { markups: ImportedMarkup[]; skipped: ImportSkip[] };

export type ImportContext = {
  /** The job's test medium: a fill point on a nitrogen job is the injection point. */
  medium: string;
  /** Scope colours of the job's sections in order, as hex, from the house practice. */
  scopeColours: string[];
  /**
   * Green or red shapes painted into the page itself rather than left as comments, as
   * comment-like fills (no text). Used to place and set valves like comment fills, but
   * never reported as left out.
   */
  drawnFills?: DrawingComment[];
  /** The valve tag printed on the drawing near a point, if any. */
  valveTagNear?: (page: number, at: Point) => string | undefined;
};

const LINEUP = /^\s*v\s*-?\s*(\d+\s*[a-z]?)\s*$/i;
const LEGEND = /^\s*test\s*pack\b.*\btest\s*pressure\b/i;
const ISOLATION = /\binstall\s+(?:an?\s+)?(spade|blind)\b(.*)$/i;
const POINT_RULES: { type: MarkupType; test: RegExp }[] = [
  { type: 'fill', test: /\binjection\b|\bfill(ing)?\s+point\b/i },
  { type: 'vent', test: /\bvent\b/i },
  { type: 'drain', test: /\bdrain\b/i },
  { type: 'recorder', test: /\brecorder\b|\bchart\b/i },
  { type: 'gauge', test: /\binstrument\s+point\b|\bgauge\b|\bpressure\s+indicator\b/i },
];

/** How far (points) a fill drawn on a valve may be from its line-up number box. */
const FILL_REACH = 60;
/** Largest ink scribble (points across) taken as a valve's colour fill. */
const MAX_SCRIBBLE = 40;

const centre = (r: DrawingComment['rect']): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const round = (p: Point): Point => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });

/**
 * Green or red, from a colour: the house valve fills. Undefined for anything else,
 * including the lime of a scope highlight.
 */
export function fillPosition(c: Rgb | undefined): ValvePosition | undefined {
  if (!c) return undefined;
  const [r, g, b] = c;
  if (g > 0.45 && r < 0.5 && g > r + 0.25 && g > b + 0.15) return 'open';
  if (r > 0.55 && r > g + 0.25 && r > b + 0.25) return 'closed';
  return undefined;
}

const hexRgb = (hex: string): Rgb => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
};

/** A see-through or highlighter stroke: the scope, not a drawn line. */
const isHighlighter = (c: DrawingComment) => c.subtype === 'Highlight' || (c.opacity !== undefined && c.opacity < 0.95);

/** Index of the house scope colour nearest a highlighter colour. */
function nearestScope(colour: Rgb | undefined, scopeColours: string[]): number {
  if (!colour || scopeColours.length === 0) return 0;
  let best = 0;
  let bestD = Infinity;
  scopeColours.forEach((hex, i) => {
    const c = hexRgb(hex);
    const d = (c[0] - colour[0]) ** 2 + (c[1] - colour[1]) ** 2 + (c[2] - colour[2]) ** 2;
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** Drops points closer than `min` to the last one kept, so a hand-drawn ink stroke stays light. */
function thin(points: Point[], min = 6): Point[] {
  const out: Point[] = [];
  for (const p of points) if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.y - out[out.length - 1].y) >= min) out.push(round(p));
  const last = points[points.length - 1];
  if (last && out.length && (out[out.length - 1].x !== round(last).x || out[out.length - 1].y !== round(last).y)) out.push(round(last));
  return out;
}

/** The note itself: its box where the comment was, its leader to the callout's arrow. */
function note(c: DrawingComment, text: string): ImportedMarkup {
  const corner = round({ x: c.rect.x, y: c.rect.y });
  const tip = c.tip ? round(c.tip) : { x: corner.x + 2, y: corner.y + 2 };
  return { type: 'callout', page: c.page, points: [tip, corner], text };
}

export function planCommentImport(comments: DrawingComment[], ctx: ImportContext): ImportPlan {
  const markups: ImportedMarkup[] = [];
  const skipped: ImportSkip[] = [];
  // Solid green or red shapes drawn on valves, or a small ink scribble filling one; a
  // see-through stroke is scope, and a long ink line is a drawn line.
  const scribble = (c: DrawingComment) => c.subtype === 'Ink' && Math.max(c.rect.width, c.rect.height) <= MAX_SCRIBBLE;
  const fills = [
    ...comments.filter((c) => !c.text?.trim() && !isHighlighter(c) && fillPosition(c.fill ?? (scribble(c) ? c.colour : undefined))),
    ...(ctx.drawnFills ?? []).filter((f) => fillPosition(f.fill) && Math.max(f.rect.width, f.rect.height) <= MAX_SCRIBBLE),
  ];
  const usedFills = new Set<DrawingComment>();
  const tidy = (c: DrawingComment) => c.text?.replace(/\s+/g, ' ').trim() ?? '';

  // Each line-up number takes the fill drawn on its valve: closest pairs first across the
  // page, so on a crowded sheet a number never takes its neighbour's valve.
  const fillFor = new Map<DrawingComment, DrawingComment>();
  const pairs: { c: DrawingComment; f: DrawingComment; d: number }[] = [];
  for (const c of comments) {
    if (!LINEUP.test(tidy(c))) continue;
    const box = centre(c.rect);
    for (const f of fills) {
      if (f.page !== c.page) continue;
      const d = Math.hypot(centre(f.rect).x - box.x, centre(f.rect).y - box.y);
      if (d <= FILL_REACH) pairs.push({ c, f, d });
    }
  }
  pairs.sort((a, b) => a.d - b.d);
  for (const { c, f } of pairs) {
    if (fillFor.has(c) || usedFills.has(f)) continue;
    fillFor.set(c, f);
    usedFills.add(f);
  }

  for (const c of comments) {
    const text = tidy(c);
    if (text) {
      const lineup = LINEUP.exec(text);
      if (lineup) {
        // The valve is where its fill is drawn, if there is one near the number; else by the number.
        const fill = fillFor.get(c);
        const best = fill ? { f: fill } : undefined;
        const at = round(best ? centre(best.f.rect) : (c.tip ?? centre(c.rect)));
        markups.push({
          type: 'valve',
          page: c.page,
          points: [at],
          tag: ctx.valveTagNear?.(c.page, at),
          lineupNo: `v${lineup[1].replace(/\s+/g, '')}`,
          ...(best ? { valvePosition: fillPosition(best.f.fill ?? best.f.colour) } : { valvePosition: 'closed', positionUnmarked: true }),
        });
        continue;
      }
      if (LEGEND.test(text)) {
        skipped.push({ page: c.page, subtype: c.subtype, reason: 'the test pack legend (GenSpec draws its own from the calculations)' });
        continue;
      }
      const iso = ISOLATION.exec(text);
      if (iso) {
        const tag = /\b(SP\s*[\w-]+)/i.exec(iso[2])?.[1].replace(/\s+/g, ' ').toUpperCase();
        markups.push({
          type: 'blind',
          page: c.page,
          points: [round(c.tip ?? centre(c.rect))],
          tag,
          listFields: { blindType: iso[1].toLowerCase() === 'blind' ? 'Blind flange' : 'Spade' },
        });
        markups.push(note(c, text));
        continue;
      }
      const rule = POINT_RULES.find((r) => r.test.test(text));
      if (rule && c.tip) {
        markups.push({ type: rule.type, page: c.page, points: [round(c.tip)] });
        markups.push(note(c, text));
        continue;
      }
      markups.push(note(c, text));
      continue;
    }

    if (c.strokes?.length && isHighlighter(c)) {
      for (const stroke of c.strokes) {
        const points = thin(stroke);
        if (points.length >= 2) markups.push({ type: 'scope', page: c.page, points, sectionIndex: nearestScope(c.colour, ctx.scopeColours) });
      }
      continue;
    }
    if (fills.includes(c)) continue; // counted once the valves are done
    skipped.push({ page: c.page, subtype: c.subtype, reason: c.strokes?.length ? 'a drawn line, not a highlight' : 'no text to read' });
  }

  for (const f of fills) if (!usedFills.has(f) && comments.includes(f)) skipped.push({ page: f.page, subtype: f.subtype, reason: 'a colour fill with no line-up number near it' });
  return { markups, skipped };
}
