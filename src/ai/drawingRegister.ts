/**
 * Ties the AI's drawing register back to the drawing: finds each tag in the PDF
 * text layer (so Locate points at the real label), maps suggestions to markup
 * tools, and checks which suggestions the engineer has already marked up.
 */
import type { DrawingText } from '@/markup/drawingText';
import type { Markup, MarkupType, Point } from '@/model/types';
import type { RuleSet } from '@/rules';
import type { TestCode } from '@/model/types';
import { type SectionValues, proposeSectionValues } from './jobDraft';
import type { DrawingRegister, SheetPosition } from './types';

/** Upper case, no spaces, plain quotes and hyphens, so typographic variants of one tag compare equal. */
export function normalizeTag(s: string): string {
  return s
    .toUpperCase()
    .replace(/[\u2033\u201C\u201D\u02BA]|''/g, '"')
    .replace(/[\u2032\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '');
}

const center = (t: DrawingText): Point => ({ x: t.x, y: t.y });

/**
 * Where a tag is printed, in page points. Tries an exact text run, then a word
 * within a run, then two or three runs side by side on one line (tags drawn in
 * pieces), then an instrument bubble (letters over number), then a run containing
 * the tag. null when the page has no such text.
 */
export function locateTag(tag: string, texts: DrawingText[]): Point | null {
  const want = normalizeTag(tag);
  if (!want) return null;
  const runs = texts.map((t) => ({ t, n: normalizeTag(t.str) }));

  const exact = runs.find((r) => r.n === want);
  if (exact) return center(exact.t);

  const word = runs.find((r) => r.t.str.toUpperCase().split(/[\s,;()]+/).some((w) => normalizeTag(w) === want));
  if (word) return center(word.t);

  const sorted = [...texts].sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i];
    let joined = normalizeTag(first.str);
    let last = first;
    for (let k = 1; k <= 2; k++) {
      const next = sorted
        .filter((t) => t !== last && Math.abs(t.y - first.y) <= Math.max(first.height, 1) / 2 && t.x > last.x)
        .sort((a, b) => a.x - b.x)[0];
      if (!next || next.x - next.width / 2 - (last.x + last.width / 2) > Math.max(first.height, 4) * 1.5) break;
      joined += normalizeTag(next.str);
      last = next;
      if (joined === want) return { x: (first.x - first.width / 2 + last.x + last.width / 2) / 2, y: first.y };
      if (!want.startsWith(joined)) break;
    }
  }

  // ISA instrument bubbles print the letters above the number: PI over 101 is PI-101.
  const bubble = /^([A-Z]{1,5})-?(\d{1,5}[A-Z]?)$/.exec(want);
  if (bubble) {
    const [, letters, number] = bubble;
    for (const top of runs) {
      if (top.n !== letters) continue;
      const reach = Math.max(top.t.height, 4) * 2.5;
      const below = runs.find(
        (r) =>
          r.n === number &&
          r.t.y > top.t.y &&
          r.t.y - top.t.y <= reach &&
          Math.abs(r.t.x - top.t.x) <= Math.max(top.t.width, r.t.width) / 2 + 4,
      );
      if (below) return { x: (top.t.x + below.t.x) / 2, y: (top.t.y + below.t.y) / 2 };
    }
  }

  if (want.length >= 4) {
    const partial = runs.find((r) => r.n.includes(want));
    if (partial) return center(partial.t);
  }
  return null;
}

export type SuggestionView = Omit<DrawingRegister['suggestions'][number], 'at'> & {
  type: MarkupType;
  /** Where it goes on the page, in points: where its tag is printed, or the model's estimate when the tag is not in the PDF text. */
  at: Point | null;
  /** at is the model's estimate from the image, not a printed tag. */
  estimated: boolean;
  done: boolean;
};

export type PageSize = { width: number; height: number };

/** A whole-sheet position from the model in page points, or null when missing or off the sheet. */
export function sheetPoint(at: SheetPosition | null | undefined, page: PageSize | undefined): Point | null {
  if (!at || !page || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
  if (at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1) return null;
  return { x: at.x * page.width, y: at.y * page.height };
}

/** How close a markup must be to the suggested tag to count as done, in points. */
const DONE_DISTANCE = 90;

/**
 * Every place a tag or label is printed, left to right then top to bottom. Labels
 * such as 2" VENT appear several times on one sheet. Falls back to locateTag for
 * tags drawn in pieces or in instrument bubbles.
 */
export function locateTagAll(tag: string, texts: DrawingText[]): Point[] {
  const runs = findTagRuns(tag, texts);
  if (runs.length) return runs.map(center);
  const one = locateTag(tag, texts);
  return one ? [one] : [];
}

/**
 * The text runs that print a tag, left to right. Runs that are exactly the tag win;
 * a tag mentioned inside a sentence (a drawing note) only counts when it is printed
 * nowhere on its own.
 */
export function findTagRuns(tag: string, texts: DrawingText[]): DrawingText[] {
  const want = normalizeTag(tag);
  if (!want) return [];
  const byPosition = (a: DrawingText, b: DrawingText) => a.x - b.x || a.y - b.y;
  const exact = texts.filter((t) => normalizeTag(t.str) === want);
  if (exact.length) return exact.sort(byPosition);
  return texts.filter((t) => t.str.toUpperCase().split(/[\s,;()]+/).some((w) => normalizeTag(w) === want)).sort(byPosition);
}

/**
 * Each suggestion with where it goes and whether it is already marked up. pageSize
 * lets a suggestion whose tag is not in the PDF text fall back to the model's
 * estimated position, so scans and sheets with outlined text still work.
 */
export function suggestionViews(
  register: DrawingRegister,
  texts: DrawingText[],
  markups: Markup[],
  page: number,
  pageSize?: PageSize,
): SuggestionView[] {
  const onPage = markups.filter((m) => m.page === page);
  // The n-th suggestion at a repeated label goes to its n-th occurrence on the sheet (for Locate).
  const used = new Map<string, number>();
  // Suggestions of one kind at one tag count as done in order, one per markup of that kind near any
  // place the tag is printed. So it agrees with Mark up for me whichever occurrence that used.
  const groupIndex = new Map<string, number>();
  const groupDone = new Map<string, number>();
  return register.suggestions.map(({ at: position, ...s }) => {
    const want = s.nearTag ? normalizeTag(s.nearTag) : '';
    const printed = s.nearTag ? locateTagAll(s.nearTag, texts) : [];
    const guess = printed.length || s.action === 'boundary' ? null : sheetPoint(position, pageSize);
    const all = guess ? [guess] : printed;
    const n = used.get(want) ?? 0;
    used.set(want, n + 1);
    const at = all[n] ?? all[0] ?? null;

    const group = `${s.action}|${want}`;
    const index = groupIndex.get(group) ?? 0;
    groupIndex.set(group, index + 1);
    if (!groupDone.has(group)) {
      const count = onPage.filter((m) => {
        if (m.type !== s.action) return false;
        if (s.action === 'boundary') return true;
        if (s.action === 'valve' && want && normalizeTag(m.tag) === want) return true;
        return all.some((o) => m.points.some((p) => Math.hypot(p.x - o.x, p.y - o.y) <= DONE_DISTANCE));
      }).length;
      groupDone.set(group, count);
    }
    return { ...s, type: s.action, at, estimated: Boolean(guess), done: index < (groupDone.get(group) ?? 0) };
  });
}

/** Design data from the drawing notes as section values (units converted, nothing filled from rules). */
export function designDataValues(register: DrawingRegister, code: TestCode, rules: RuleSet): { values: SectionValues; notes: string[] } {
  const d = register.designData;
  return proposeSectionValues(
    {
      name: d.lineTag,
      nps: null,
      od: d.pipeOd,
      wt: d.wallThickness,
      length: d.length,
      designPressure: d.designPressure,
      maxAllowableTest: null,
      highPointElevation: d.highPointElevation,
      lowPointElevation: d.lowPointElevation,
      hold: null,
    },
    { code, rules, fillFromRules: false },
  );
}

/** Total tagged items read from the page. */
export function registerCount(r: DrawingRegister): number {
  return r.lines.length + r.equipment.length + r.valves.length + r.instruments.length;
}
