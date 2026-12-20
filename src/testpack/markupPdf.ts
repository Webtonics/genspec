/**
 * Draws the markup layer onto a PDF page on top of the embedded client drawing.
 * Shapes, sizes and label positions mirror the Markup studio overlay (shared
 * shapes in src/markup/shapes.ts), in engineering colours.
 */
import {
  type Color,
  LineJoinStyle,
  TextRenderingMode,
  popGraphicsState,
  pushGraphicsState,
  setLineJoin,
  setLineWidth,
  setStrokingColor,
  setTextRenderingMode,
} from 'pdf-lib';
import { calloutLayout } from '@/markup/callout';
import { cloudPath, polylinePath, pointAlong } from '@/markup/geometry';
import { type SymbolType, isSymbolType } from '@/markup/ops';
import { type HouseStyle, PLAIN_STYLE, SCOPE_WIDTH, scopeColourFor } from '@/markup/houseStyle';
import { type Ink, type Prim, lineupBadge, symbolPrims, symbolTexts } from '@/markup/shapes';
import { newLineLabel, removalBox, removalHatch, removalLabel, revisionCloudCorners } from '@/markup/symbols';
import type { Markup, Point } from '@/model/types';
import { COLORS, type Canvas, hex } from './pdfKit';

const INK: Record<Ink, Color> = {
  markup: COLORS.markup,
  instrument: COLORS.instrument,
  sheet: COLORS.white,
  open: COLORS.valveOpen,
  lineup: COLORS.lineup,
};

/**
 * Text with a white halo so it reads over the drawing's linework: one pass drawn
 * as a thick white outline (text render mode stroke), then the text on top.
 */
export function haloText(cv: Canvas, text: string, x: number, y: number, size: number, color: Color, anchor: 'start' | 'middle' | 'end' = 'start') {
  const align = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
  cv.page.pushOperators(
    pushGraphicsState(),
    setTextRenderingMode(TextRenderingMode.Outline),
    setLineWidth(size * 0.32),
    setLineJoin(LineJoinStyle.Round),
    setStrokingColor(COLORS.white),
  );
  cv.text(text, x, y, { size, font: 'bold', color: COLORS.white, align });
  cv.page.pushOperators(popGraphicsState());
  cv.text(text, x, y, { size, font: 'bold', color, align });
}

/** Draw primitives around `at`, scaled (the drawing's symbol size) then rotated. */
function drawPrims(cv: Canvas, prims: Prim[], at: Point, rotation: number, scale = 1) {
  const r = (rotation * Math.PI) / 180;
  const cos = Math.cos(r) * scale;
  const sin = Math.sin(r) * scale;
  const t = (p: Point): Point => ({ x: at.x + p.x * cos - p.y * sin, y: at.y + p.x * sin + p.y * cos });
  const w = (width: number | undefined) => (width === undefined ? undefined : width * scale);
  for (const pr of prims) {
    if (pr.k === 'line') {
      const a = t(pr.a);
      const b = t(pr.b);
      cv.line(a.x, a.y, b.x, b.y, { color: INK[pr.ink], width: pr.w * scale });
    } else if (pr.k === 'circle') {
      const c = t(pr.c);
      cv.circle(c.x, c.y, pr.r * scale, { fill: pr.fill && INK[pr.fill], stroke: pr.stroke && INK[pr.stroke], width: w(pr.w) });
    } else {
      cv.path(polylinePath(pr.pts.map(t), pr.closed), 0, 0, {
        fill: pr.fill && INK[pr.fill],
        stroke: pr.stroke && INK[pr.stroke],
        width: w(pr.w),
      });
    }
  }
}

/** A symbol with its texts: shape scaled and rotated, texts scaled and kept upright. A valve gets its line-up number. */
function drawSymbol(cv: Canvas, m: Markup & { type: SymbolType }, at: Point, scale = 1, house: HouseStyle = PLAIN_STYLE) {
  drawPrims(cv, symbolPrims(m, { valveColours: house.valveColours }), at, m.rotation ?? 0, scale);
  const no = house.lineup.get(m.id);
  if (no) {
    const { box, text } = lineupBadge(m, no);
    cv.rect(at.x + box[0] * scale, at.y + box[1] * scale, box[2] * scale, box[3] * scale, { fill: COLORS.white, stroke: COLORS.lineup, width: 1.1 * scale });
    cv.text(text.text, at.x + text.x * scale, at.y + text.y * scale, { size: text.size * scale, font: 'bold', color: INK[text.ink], align: 'center' });
  }
  for (const t of symbolTexts(m)) {
    const x = at.x + t.x * scale;
    const y = at.y + t.y * scale;
    if (t.halo) haloText(cv, t.text, x, y, t.size * scale, INK[t.ink], t.anchor);
    else cv.text(t.text, x, y, { size: t.size * scale, font: 'bold', color: INK[t.ink], align: t.anchor === 'middle' ? 'center' : t.anchor === 'end' ? 'right' : 'left' });
  }
}

/** A note callout: leader with an open arrow, then the boxed note. An empty note prints nothing. */
function drawCallout(cv: Canvas, m: Markup, origin: Point, scale = 1) {
  if (!m.text?.trim()) return;
  const L = calloutLayout(m.points, m.text, scale);
  const o = (p: Point): Point => ({ x: origin.x + p.x, y: origin.y + p.y });
  if (L.leader) {
    const [a, b] = L.leader.map(o);
    cv.line(a.x, a.y, b.x, b.y, { color: COLORS.markup, width: L.strokeWidth });
  }
  if (L.arrow) cv.path(polylinePath(L.arrow.map(o)), 0, 0, { stroke: COLORS.markup, width: L.strokeWidth });
  cv.rect(origin.x + L.box.x, origin.y + L.box.y, L.box.width, L.box.height, {
    fill: m.highlight ? COLORS.highlight : COLORS.white,
    stroke: COLORS.markup,
    width: L.strokeWidth,
  });
  for (const line of L.lines) cv.text(line.text, origin.x + line.x, origin.y + line.y, { size: L.fontSize, color: COLORS.markup });
}

function drawBoundary(cv: Canvas, m: Markup, origin: Point, sectionName?: string, scale = 1) {
  const closed = m.points.length >= 3;
  cv.path(cloudPath(m.points, closed), origin.x, origin.y, {
    stroke: COLORS.markup,
    width: 1.8,
    ...(closed ? { fill: COLORS.markup, opacity: 0.045 } : {}),
  });
  const top = m.points.reduce((best, p) => (p.y < best.y ? p : best), m.points[0]);
  haloText(cv, sectionName ? `${m.tag} · ${sectionName}` : m.tag, origin.x + top.x, origin.y + top.y - 9 * scale, 8 * scale, COLORS.markup);
}

function drawPurgeRoute(cv: Canvas, m: Markup, origin: Point, scale = 1) {
  const d = polylinePath(m.points);
  cv.path(d, origin.x, origin.y, { stroke: COLORS.highlight, width: 9, strokeOpacity: 0.45, round: true });
  cv.path(d, origin.x, origin.y, { stroke: COLORS.markup, width: 1.6, dash: [6, 4] });
  const end = pointAlong(m.points, 1);
  const a = end.angle;
  const tip = end.point;
  const back = { x: tip.x - Math.cos(a) * 9, y: tip.y - Math.sin(a) * 9 };
  const nx = -Math.sin(a) * 4.5;
  const ny = Math.cos(a) * 4.5;
  cv.path(polylinePath([tip, { x: back.x + nx, y: back.y + ny }, { x: back.x - nx, y: back.y - ny }], true), origin.x, origin.y, {
    fill: COLORS.markup,
  });
  const mid = pointAlong(m.points, 0.5).point;
  haloText(cv, m.tag, origin.x + mid.x, origin.y + mid.y - 9 * scale, 7.5 * scale, COLORS.markup, 'middle');
}

/** New pipe: solid heavy line with its size and line number. */
function drawNewLine(cv: Canvas, m: Markup, origin: Point, scale = 1) {
  if (m.points.length < 2) return;
  cv.path(polylinePath(m.points), origin.x, origin.y, { stroke: COLORS.markup, width: 2.6, round: true });
  const mid = pointAlong(m.points, 0.5).point;
  haloText(cv, newLineLabel(m), origin.x + mid.x, origin.y + mid.y - 6 * scale, 7.5 * scale, COLORS.markup, 'middle');
}

/** Removal: dashed box struck through with hatching, the drawing still readable underneath. */
function drawRemoval(cv: Canvas, m: Markup, origin: Point, scale = 1) {
  if (m.points.length < 2) return;
  const box = removalBox(m.points);
  cv.rect(origin.x + box.x, origin.y + box.y, box.width, box.height, {
    fill: COLORS.markup,
    opacity: 0.05,
    stroke: COLORS.markup,
    strokeOpacity: 1,
    width: 1.2,
    dash: [5, 3],
  });
  for (const [a, b] of removalHatch(m.points)) {
    cv.line(origin.x + a.x, origin.y + a.y, origin.x + b.x, origin.y + b.y, { color: COLORS.markup, width: 0.9, opacity: 0.7 });
  }
  haloText(cv, removalLabel(m), origin.x + box.x, origin.y + box.y - 3 * scale, 7 * scale, COLORS.markup);
}

const isSymbolMarkup = (m: Markup): m is Markup & { type: SymbolType } => isSymbolType(m.type);

/** Test pack scope: a translucent band along the pipe in the section's colour. */
function drawScope(cv: Canvas, m: Markup, origin: Point, colour: string, scale = 1) {
  if (m.points.length < 2) return;
  cv.path(polylinePath(m.points), origin.x, origin.y, { stroke: hex(colour), width: SCOPE_WIDTH * scale, strokeOpacity: 0.5, round: true });
}

/**
 * Draw markups whose page coordinates (points from the drawing's top-left) are
 * placed at `origin` on the canvas. Scope highlights go at the bottom, then removal
 * boxes, lines and symbols, with callouts on top, as in the studio. scale is the
 * drawing's symbol size.
 */
export function drawMarkups(cv: Canvas, markups: Markup[], origin: Point, sectionNames: Map<string, string>, scale = 1, house: HouseStyle = PLAIN_STYLE) {
  for (const m of markups) if (m.type === 'scope') drawScope(cv, m, origin, scopeColourFor(house, m.sectionId), scale);
  for (const m of markups) if (m.type === 'removal') drawRemoval(cv, m, origin, scale);
  for (const m of markups) {
    if (m.type === 'newLine') drawNewLine(cv, m, origin, scale);
    else if (m.type === 'boundary') drawBoundary(cv, m, origin, m.sectionId ? sectionNames.get(m.sectionId) : undefined, scale);
    else if (m.type === 'purgeRoute') drawPurgeRoute(cv, m, origin, scale);
  }
  for (const m of markups.filter(isSymbolMarkup)) drawSymbol(cv, m, { x: origin.x + m.points[0].x, y: origin.y + m.points[0].y }, scale, house);
  for (const m of markups) if (m.type === 'callout') drawCallout(cv, m, origin, scale);
}

/** Revision delta: triangle with the revision letter, centred at (cx, cy). */
export function revisionTriangle(cv: Canvas, cx: number, cy: number, rev: string, size = 15) {
  const h = (size * Math.sqrt(3)) / 2;
  cv.path(
    polylinePath(
      [
        { x: cx, y: cy - (2 * h) / 3 },
        { x: cx + size / 2, y: cy + h / 3 },
        { x: cx - size / 2, y: cy + h / 3 },
      ],
      true,
    ),
    0,
    0,
    { fill: COLORS.white, stroke: COLORS.markup, width: 1.4 },
  );
  cv.text(rev, cx, cy + h / 3 - 2.6, { size: size * 0.5, font: 'bold', color: COLORS.markup, align: 'center' });
}

/** Revision triangle at a markup's top right corner, with a cloud around the markup when asked. */
export function revisionMark(cv: Canvas, m: Markup, origin: Point, rev: string, cloud: boolean, scale = 1) {
  const pts = revisionCloudCorners(m, 9, scale);
  if (cloud) cv.path(cloudPath(pts, true, 9), origin.x, origin.y, { stroke: COLORS.markup, width: 1.4 });
  revisionTriangle(cv, origin.x + pts[1].x + 4, origin.y + pts[1].y - 4, rev, 14);
}

/** Where a markup was deleted in the current revision: a cloud with the triangle, and its tag struck through. */
export function deletedMark(cv: Canvas, m: Markup, origin: Point, rev: string, scale = 1) {
  revisionMark(cv, m, origin, rev, true, scale);
  const pts = revisionCloudCorners(m, 9, scale);
  const cx = origin.x + (pts[0].x + pts[2].x) / 2;
  const cy = origin.y + (pts[0].y + pts[2].y) / 2;
  const half = cv.measure(m.tag, 7, 'bold') / 2 + 1.5;
  cv.text(m.tag, cx, cy + 2.5, { size: 7, font: 'bold', color: COLORS.markup, align: 'center' });
  cv.line(cx - half, cy, cx + half, cy, { color: COLORS.markup, width: 0.9 });
}
