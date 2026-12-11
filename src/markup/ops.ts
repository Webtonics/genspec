/**
 * Pure markup operations. Every edit returns a new markups array with tags
 * renumbered, so the studio can commit it to the job and to undo history.
 */
import { uid } from '@/model/factory';
import type { FittingKind, Markup, MarkupType, Point, ValvePosition } from '@/model/types';
import { bounds, distanceToPolyline, roundPoint } from './geometry';
import { retag } from './tags';

export type PolylineType = Extract<MarkupType, 'boundary' | 'purgeRoute' | 'scope' | 'newLine'>;
/** Markups drawn from points clicked one after another: polylines, callouts and removal boxes. */
export type DraftType = PolylineType | 'callout' | 'removal';
export type SymbolType = Exclude<MarkupType, DraftType>;

export const isPolylineType = (type: string): type is PolylineType =>
  type === 'boundary' || type === 'purgeRoute' || type === 'scope' || type === 'newLine';
export const isDraftType = (type: string): type is DraftType => isPolylineType(type) || type === 'callout' || type === 'removal';
export const isSymbolType = (type: string): type is SymbolType => !isDraftType(type) && type !== 'select' && type !== 'pan';

/**
 * Clicks that finish a draft by themselves: a callout (arrow tip, then text box) and a
 * removal box (two corners). Polylines take as many as the engineer wants.
 */
export const draftPointsToFinish = (type: DraftType): number | null => (type === 'callout' || type === 'removal' ? 2 : null);

/** Design change (redline) markups. They describe the drawing, not a test section. */
export const DESIGN_CHANGE_TYPES: readonly MarkupType[] = ['newLine', 'newMark', 'fitting', 'dbb', 'tieIn', 'offSheet', 'removal'];
export const isDesignChangeType = (type: MarkupType) => DESIGN_CHANGE_TYPES.includes(type);

/** Markups that can isolate a tie-in, for the isolation list. */
export const ISOLATION_TYPES: readonly MarkupType[] = ['dbb', 'valve', 'blind'];

/**
 * The tie-in an isolation point protects: the one chosen for it, else, for a double block
 * and bleed (always an isolation), the nearest tie-in on its sheet.
 */
export function isolatedTieIn(markups: Markup[], m: Markup): Markup | undefined {
  if (m.isolates) return markups.find((t) => t.id === m.isolates && t.type === 'tieIn');
  if (m.type !== 'dbb') return undefined;
  const p = m.points[0];
  let best: { t: Markup; d: number } | undefined;
  for (const t of markups) {
    if (t.type !== 'tieIn' || t.page !== m.page) continue;
    const d = Math.hypot(t.points[0].x - p.x, t.points[0].y - p.y);
    if (!best || d < best.d) best = { t, d };
  }
  return best?.t;
}

/** A new pipe this close to a tie-in or valve (in drawing points) is taken as the line it is on. */
const NEW_LINE_REACH = 30;

/** The new pipe a tie-in connects or a valve sits on: the nearest one on its sheet, within reach. */
export function newLineAt(markups: Markup[], item: Markup): Markup | undefined {
  const p = item.points[0];
  let best: { m: Markup; d: number } | undefined;
  for (const m of markups) {
    if (m.type !== 'newLine' || m.page !== item.page) continue;
    const d = distanceToPolyline(p, m.points);
    if (d <= NEW_LINE_REACH && (!best || d < best.d)) best = { m, d };
  }
  return best?.m;
}

/** Symbols that sit on a pipe and turn with it on vertical lines. */
const ROTATABLE: readonly MarkupType[] = ['valve', 'blind', 'joint', 'fitting', 'dbb', 'offSheet', 'newMark'];
export const isRotatable = (type: MarkupType) => ROTATABLE.includes(type);

/** Fittings with a direction: big end and small end, branch side, closed end. */
const DIRECTED_FITTINGS: readonly FittingKind[] = ['reducer', 'reducingTee', 'cap'];

/**
 * Turns before a symbol looks the same again: 180 degrees for symmetric ones (a valve
 * reads the same both ways), 360 for ones with a direction, which take all four quarters.
 */
export function rotationPeriod(m: Pick<Markup, 'type' | 'fitting'>): 180 | 360 {
  // The off-sheet arrow points one way; the new construction dot hangs on one side.
  if (m.type === 'offSheet' || m.type === 'newMark') return 360;
  if (m.type === 'fitting') return DIRECTED_FITTINGS.includes(m.fitting ?? 'reducer') ? 360 : 180;
  return 180;
}

/** Valves placed for a test boundary isolate it, so they start closed. */
export const DEFAULT_VALVE_POSITION: ValvePosition = 'closed';

export type NewMarkup = {
  type: MarkupType;
  page: number;
  points: Point[];
  sectionId?: string;
  /** A known tag, e.g. read from the drawing. Stored as locked. */
  tag?: string;
  valvePosition?: ValvePosition;
  /** Callout note. */
  text?: string;
  /** Fitting kind, for the Fitting tool. */
  fitting?: FittingKind;
  /** A valve placed with the design change tools: new work. */
  isNew?: boolean;
  /** The revision it is added in, when after the first issue. */
  rev?: string;
};

export function createMarkup(markups: Markup[], init: NewMarkup): { markups: Markup[]; markup: Markup } {
  const tag = init.tag?.trim();
  const markup: Markup = {
    id: uid('mk'),
    type: init.type,
    page: init.page,
    points: init.points.map(roundPoint),
    tag: tag ?? '',
    ...(tag ? { tagLocked: true } : {}),
    ...(init.sectionId ? { sectionId: init.sectionId } : {}),
    ...(init.type === 'valve' || init.type === 'dbb' ? { valvePosition: init.valvePosition ?? DEFAULT_VALVE_POSITION } : {}),
    ...(init.type === 'fitting' ? { fitting: init.fitting ?? 'reducer' } : {}),
    ...(init.type === 'valve' && init.isNew ? { isNew: true } : {}),
    ...(init.rev ? { rev: init.rev } : {}),
    ...(init.text?.trim() ? { text: init.text } : {}),
  };
  const next = retag([...markups, markup]);
  return { markups: next, markup: next[next.length - 1] };
}

export type MarkupPatch = Partial<Omit<Markup, 'id' | 'type'>>;

/**
 * Apply a patch. Setting a non-empty tag locks it; setting an empty tag hands the
 * markup back to auto numbering.
 */
export function updateMarkup(markups: Markup[], id: string, patch: MarkupPatch): Markup[] {
  const next = markups.map((m) => {
    if (m.id !== id) return m;
    const updated: Markup = { ...m, ...patch };
    if ('tag' in patch) {
      const tag = (patch.tag ?? '').trim();
      updated.tag = tag;
      if (tag) updated.tagLocked = true;
      else delete updated.tagLocked;
    }
    if (patch.points) updated.points = patch.points.map(roundPoint);
    if ('sectionId' in patch && !patch.sectionId) delete updated.sectionId;
    if ('notes' in patch && !patch.notes?.trim()) delete updated.notes;
    if ('text' in patch && !patch.text?.trim()) delete updated.text;
    if ('highlight' in patch && !patch.highlight) delete updated.highlight;
    if ('size' in patch && !patch.size?.trim()) delete updated.size;
    if ('size2' in patch && !patch.size2?.trim()) delete updated.size2;
    if ('tieInType' in patch && !patch.tieInType) delete updated.tieInType;
    if ('isNew' in patch && !patch.isNew) delete updated.isNew;
    if ('isolates' in patch && !patch.isolates) delete updated.isolates;
    if ('toPage' in patch && !patch.toPage) delete updated.toPage;
    if ('line' in patch && !patch.line?.trim()) delete updated.line;
    if ('valvePosition' in patch && !('positionUnmarked' in patch)) delete updated.positionUnmarked;
    if ('lineupNo' in patch) {
      const no = patch.lineupNo?.trim();
      if (no) updated.lineupNo = no;
      else delete updated.lineupNo;
    }
    if ('rotation' in patch && !patch.rotation) delete updated.rotation;
    return updated;
  });
  return retag(next);
}

export function deleteMarkup(markups: Markup[], id: string): Markup[] {
  // Isolation points linked to a deleted tie-in lose the link.
  const kept = markups
    .filter((m) => m.id !== id)
    .map((m) => {
      if (m.isolates !== id) return m;
      const unlinked = { ...m };
      delete unlinked.isolates;
      return unlinked;
    });
  return retag(kept);
}

/** Shift points by a delta, limited so the whole shape stays on the page. */
export function shiftPoints(points: Point[], delta: Point, page: { width: number; height: number }): Point[] {
  const b = bounds(points);
  const dx = Math.min(Math.max(delta.x, -b.minX), page.width - b.maxX);
  const dy = Math.min(Math.max(delta.y, -b.minY), page.height - b.maxY);
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** Move a whole markup, keeping every point on the page. */
export function translateMarkup(
  markups: Markup[],
  id: string,
  delta: Point,
  page: { width: number; height: number },
): Markup[] {
  const m = markups.find((x) => x.id === id);
  if (!m) return markups;
  return updateMarkup(markups, id, { points: shiftPoints(m.points, delta, page) });
}

export function moveVertex(markups: Markup[], id: string, index: number, point: Point): Markup[] {
  const m = markups.find((x) => x.id === id);
  if (!m || index < 0 || index >= m.points.length) return markups;
  return updateMarkup(markups, id, { points: m.points.map((p, i) => (i === index ? point : p)) });
}

/** The valve tool toggles between open and closed. Locked positions flip to the opposite plain state. */
export function toggleValvePosition(position: ValvePosition | undefined): ValvePosition {
  return position === 'open' || position === 'locked open' ? 'closed' : 'open';
}

/** A quarter turn clockwise, wrapping at the symbol's period (see rotationPeriod). */
export function nextRotation(rotation: number | undefined, period: 180 | 360 = 180): number {
  return ((rotation ?? 0) + 90) % period;
}

/** Markups grouped by type, in placement order. */
export function groupByType(markups: Markup[]): Map<MarkupType, Markup[]> {
  const groups = new Map<MarkupType, Markup[]>();
  for (const m of markups) groups.set(m.type, [...(groups.get(m.type) ?? []), m]);
  return groups;
}
