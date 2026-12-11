/**
 * Valve line-up numbers (v1, v2...), the house way: every valve in the pack is numbered
 * for the line-up and keeps its drawing tag. Numbers run in placement order across every
 * sheet until the pack is first approved; from then on they are frozen on the markups. A
 * valve added later takes the number of the nearest numbered valve on its sheet with a
 * letter (v41a, v41b), so nothing already issued is renumbered.
 */
import type { Job, Markup } from '@/model/types';

/** Valves, and double block and bleeds (one isolation, one line-up row). */
export const isLineupValve = (m: Pick<Markup, 'type'>) => m.type === 'valve' || m.type === 'dbb';

export type LineupOptions = { prefix: string; lateSuffix: boolean };

/** The pack has been approved at least once, so its line-up numbers are frozen. */
export const lineupFrozen = (job: Pick<Job, 'status' | 'history'>) =>
  job.status === 'APPROVED' || Boolean(job.history?.some((e) => e.kind === 'approval'));

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/** "v41a" gives 41; undefined when there is no number in it. */
const numberIn = (no: string): number | undefined => {
  const m = /(\d+)[a-z]*\s*$/i.exec(no);
  return m ? Number(m[1]) : undefined;
};

/** "v41a" gives "v41": the number a late valve's letter is added to. */
const withoutLetter = (no: string) => no.replace(/(\d)[a-z]+\s*$/i, '$1');

/**
 * Every valve's line-up number, by markup id. A number typed or frozen on the markup is
 * kept; the rest are worked out as above.
 */
export function lineupNumbers(markups: Markup[], frozen: boolean, opts: LineupOptions): Map<string, string> {
  const prefix = opts.prefix.trim() || 'v';
  const valves = markups.filter(isLineupValve);
  const out = new Map<string, string>();
  const taken = new Set<string>();
  for (const m of valves) {
    const own = m.lineupNo?.trim();
    if (own) {
      out.set(m.id, own);
      taken.add(own.toLowerCase());
    }
  }
  let highest = Math.max(0, ...[...taken].map((n) => numberIn(n) ?? 0));
  const nextNumber = (): string => {
    let no: string;
    do no = `${prefix}${++highest}`;
    while (taken.has(no.toLowerCase()));
    return no;
  };

  if (!frozen) {
    let n = 0;
    for (const m of valves) {
      if (out.has(m.id)) continue;
      let no: string;
      do no = `${prefix}${++n}`;
      while (taken.has(no.toLowerCase()));
      out.set(m.id, no);
      taken.add(no.toLowerCase());
    }
    return out;
  }

  const fixed = valves.filter((m) => m.lineupNo?.trim());
  for (const m of valves) {
    if (out.has(m.id)) continue;
    let no: string | undefined;
    if (opts.lateSuffix) {
      const p = m.points[0];
      let best: { m: Markup; d: number } | undefined;
      for (const f of fixed) {
        if (f.page !== m.page) continue;
        const d = Math.hypot(f.points[0].x - p.x, f.points[0].y - p.y);
        if (!best || d < best.d) best = { m: f, d };
      }
      if (best) {
        const base = withoutLetter(out.get(best.m.id) ?? '');
        const letter = [...LETTERS].find((l) => !taken.has(`${base}${l}`.toLowerCase()));
        if (letter) no = `${base}${letter}`;
      }
    }
    no ??= nextNumber();
    out.set(m.id, no);
    taken.add(no.toLowerCase());
  }
  return out;
}

/** The job's line-up numbers with the house options. */
export function jobLineupNumbers(job: Pick<Job, 'markups' | 'status' | 'history'>, opts: LineupOptions): Map<string, string> {
  return lineupNumbers(job.markups, lineupFrozen(job), opts);
}

/**
 * Writes each valve's current number onto it, so the numbers issued with the pack never
 * change. Returns the same array when every valve already carries its number.
 */
export function freezeLineup(markups: Markup[], numbers: Map<string, string>): Markup[] {
  let changed = false;
  const next = markups.map((m) => {
    const no = numbers.get(m.id);
    if (!no || m.lineupNo?.trim()) return m;
    changed = true;
    return { ...m, lineupNo: no };
  });
  return changed ? next : markups;
}

/**
 * Carries frozen line-up numbers from the job's markups onto an older saved state (undo
 * history), so stepping back never unfreezes them.
 */
export function carryLineup(from: Markup[]): (markups: Markup[]) => Markup[] {
  const frozen = new Map(from.flatMap((m) => (m.lineupNo ? [[m.id, m.lineupNo] as const] : [])));
  return (markups) => freezeLineup(markups, frozen);
}
