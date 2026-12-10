/**
 * Markup extents shared by the on-screen overlay and the PDF export: hit areas,
 * selection and revision clouds. Symbol shapes themselves live in ./shapes.
 */
import type { Markup, Point } from '@/model/types';
import { calloutBounds } from './callout';
import { bounds } from './geometry';
import { isPolylineType, isSymbolType } from './ops';
import { fmtSize, rotatedBox } from './shapes';

export { fmtSize, isClosed, positionAbbrev, rotatedBox, splitInstrumentTag, symbolBox } from './shapes';

/** Extent of a markup in drawing points, e.g. for clouding it. scale is the drawing's symbol size. */
export function markupBounds(m: Markup, scale = 1) {
  if (isPolylineType(m.type) || m.type === 'removal') return bounds(m.points);
  if (m.type === 'callout') return calloutBounds(m.points, m.text, scale);
  if (!isSymbolType(m.type)) return bounds(m.points);
  const [x, y, w, h] = rotatedBox(m.type, m.rotation, scale, m.fitting);
  const p = m.points[0];
  return { minX: p.x + x, minY: p.y + y, maxX: p.x + x + w, maxY: p.y + y + h };
}

/** Corners of the revision cloud around a markup; the triangle sits at the top right one. */
export function revisionCloudCorners(m: Markup, pad = 9, scale = 1) {
  const b = markupBounds(m, scale);
  return [
    { x: b.minX - pad, y: b.minY - pad },
    { x: b.maxX + pad, y: b.minY - pad },
    { x: b.maxX + pad, y: b.maxY + pad },
    { x: b.minX - pad, y: b.maxY + pad },
  ];
}

/** Removal box: the two corners the engineer clicked, in either order. */
export function removalBox(points: Point[]) {
  const b = bounds(points.slice(0, 2));
  return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY };
}

/**
 * Hatching across a removal box: 45 degree strokes `spacing` apart, clipped to the box,
 * so what is removed is struck through and still readable underneath.
 */
export function removalHatch(points: Point[], spacing = 7): [Point, Point][] {
  const { x, y, width, height } = removalBox(points);
  const [minX, minY, maxX, maxY] = [x, y, x + width, y + height];
  const out: [Point, Point][] = [];
  if (width < 1 || height < 1) return out;
  // Strokes run "/": along x + y = c.
  for (let c = minX + minY + spacing / 2; c < maxX + maxY; c += spacing) {
    const x1 = Math.max(minX, c - maxY);
    const x2 = Math.min(maxX, c - minY);
    if (x2 - x1 < 0.5) continue;
    out.push([
      { x: x1, y: c - x1 },
      { x: x2, y: c - x2 },
    ]);
  }
  return out;
}

/** New pipe label: size and line number, 16" SW-4808-05. A tag that already carries the size is left alone. */
export function newLineLabel(m: Pick<Markup, 'tag' | 'size'>): string {
  const size = fmtSize(m.size);
  return size && !m.tag.includes('"') ? `${size} ${m.tag}` : m.tag;
}

/** Label over a removal box. */
export const removalLabel = (m: Pick<Markup, 'tag'>) => `${m.tag} REMOVE`;
