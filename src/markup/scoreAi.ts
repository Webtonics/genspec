/**
 * Scores the AI's read of a page against the engineer's own markups, imported from the
 * comments on their marked-up drawing. The AI side is where "Mark up for me" would place
 * its suggestions on a clean sheet, so the engineer's items already on the page do not
 * hide them. Per kind of item: how many the engineer marked, how many of those the AI
 * also placed (within reach), how many it missed and how many it added that the engineer
 * did not. Valves also check the open or closed position. Each pack the engineers share
 * becomes a scored example this way.
 */
import type { Markup, MarkupType } from '@/model/types';

/** The point items a test pack is built from; notes and scope lines are not scored. */
export const SCORED_TYPES: MarkupType[] = ['valve', 'blind', 'vent', 'drain', 'fill', 'gauge', 'recorder'];
/** How far apart (points) the AI's item and the engineer's may be and still be the same item. */
export const MATCH_REACH = 40;

export type TypeScore = { type: MarkupType; reference: number; suggested: number; matched: number; missed: number; extra: number };

export type AiScore = {
  rows: TypeScore[];
  reference: number;
  suggested: number;
  matched: number;
  /** Share of the engineer's items the AI found, 0 to 1. */
  found: number;
  /** Share of the AI's items the engineer also marked, 0 to 1. */
  right: number;
  /** Matched valves set the same way (open or closed) as the engineer's. */
  positionsAgree: number;
  positionsChecked: number;
};

const at = (m: Markup) => m.points[0];

/** Pairs the AI's items with the engineer's, nearest first, each used once. */
function pair(reference: Markup[], suggested: Markup[]): [Markup, Markup][] {
  const candidates: { r: Markup; s: Markup; d: number }[] = [];
  for (const r of reference)
    for (const s of suggested) {
      const d = Math.hypot(at(r).x - at(s).x, at(r).y - at(s).y);
      if (d <= MATCH_REACH) candidates.push({ r, s, d });
    }
  candidates.sort((a, b) => a.d - b.d);
  const used = new Set<Markup>();
  const out: [Markup, Markup][] = [];
  for (const c of candidates) {
    if (used.has(c.r) || used.has(c.s)) continue;
    used.add(c.r);
    used.add(c.s);
    out.push([c.r, c.s]);
  }
  return out;
}

const scored = (markups: Markup[], page: number) => markups.filter((m) => m.page === page && SCORED_TYPES.includes(m.type) && m.points.length > 0);

/**
 * The score for one page: the engineer's imported markups against the AI's placements.
 * Null when the page has none of the engineer's items to score against.
 */
export function scoreAi(engineer: Markup[], ai: Markup[], page: number): AiScore | null {
  const reference = scored(engineer, page).filter((m) => m.imported);
  const suggested = scored(ai, page);
  if (!reference.length) return null;

  const rows: TypeScore[] = [];
  let positionsAgree = 0;
  let positionsChecked = 0;
  for (const type of SCORED_TYPES) {
    const r = reference.filter((m) => m.type === type);
    const s = suggested.filter((m) => m.type === type);
    if (!r.length && !s.length) continue;
    const pairs = pair(r, s);
    if (type === 'valve')
      for (const [a, b] of pairs) {
        // A valve whose state the engineer did not mark has nothing to agree with.
        if (a.positionUnmarked) continue;
        positionsChecked++;
        if (a.valvePosition === b.valvePosition) positionsAgree++;
      }
    rows.push({ type, reference: r.length, suggested: s.length, matched: pairs.length, missed: r.length - pairs.length, extra: s.length - pairs.length });
  }
  const matched = rows.reduce((n, row) => n + row.matched, 0);
  return {
    rows,
    reference: reference.length,
    suggested: suggested.length,
    matched,
    found: matched / reference.length,
    right: suggested.length ? matched / suggested.length : 0,
    positionsAgree,
    positionsChecked,
  };
}
