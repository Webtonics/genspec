import { isPolylineType } from '@/markup/ops';
import { fmtSize } from '@/markup/shapes';
import { FITTING_LABELS, MARKUP_TYPE_LABELS, TIE_IN_TYPE_LABELS, VALVE_POSITION_LABELS } from './options';
import type { IssuedRevision, Job, Markup, Point, RevisionEvent } from './types';

/** Next revision letter: A to B, Z to AA, AZ to BA. Numeric revisions count up: 0 to 1. */
export function nextRevision(rev: string): string {
  const r = rev.trim().toUpperCase();
  if (/^\d+$/.test(r)) return String(Number(r) + 1);
  if (!/^[A-Z]+$/.test(r)) return 'A';
  const chars = r.split('');
  let i = chars.length - 1;
  while (i >= 0) {
    if (chars[i] === 'Z') {
      chars[i] = 'A';
      i -= 1;
    } else {
      chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
      return chars.join('');
    }
  }
  return `A${chars.join('')}`;
}

/** The revision a job is first issued at: 0 for numeric revisions, else A. */
export const firstRevision = (job: Pick<Job, 'revision'>) => (/^\d+$/.test(job.revision.trim()) ? '0' : 'A');

/** The revision to stamp on a markup added now: none at the first issue, else the job's revision. */
export const revisionStamp = (job: Pick<Job, 'revision'>): string | undefined =>
  job.revision === firstRevision(job) ? undefined : job.revision;

/** Revisions in issue order: A, B ... Z, AA; 0, 1, 2. */
export function compareRevisions(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Number(a) - Number(b);
  return a.length - b.length || a.localeCompare(b);
}

export type RevisionRow = { rev: string; at?: string; description: string; by: string };

/** Revision table rows, oldest first: first issue, then each client comment and approval. */
export function revisionRows(job: Job, company: string): RevisionRow[] {
  const rows: RevisionRow[] = [{ rev: firstRevision(job), at: job.createdAt, description: 'First issue for review', by: company }];
  for (const e of job.history ?? []) {
    rows.push(
      e.kind === 'comment'
        ? { rev: e.rev, at: e.at, description: `Client comment: ${e.text}`, by: 'Client' }
        : { rev: e.rev, at: e.at, description: 'Approved', by: e.by },
    );
  }
  return rows;
}

/** Client comments raised at the job's current revision: these get revision clouds. */
export function currentRevisionComments(job: Job): Extract<RevisionEvent, { kind: 'comment' }>[] {
  return (job.history ?? []).filter((e): e is Extract<RevisionEvent, { kind: 'comment' }> => e.kind === 'comment' && e.rev === job.revision);
}

/** A revision triangle on a markup, with a cloud around it while its revision is current. */
export type RevisionMark = { markupId: string; rev: string; cloud: boolean; comment?: string; change?: string };

/**
 * Revision marks on the drawing, one per markup. A markup added after the first issue
 * carries a triangle with its revision letter, clouded while that revision is current;
 * once the job moves on, only the triangle stays. A markup edited after it was issued
 * carries the letter of the latest revision that changed it, the same way. A client
 * comment on a markup clouds it at the current revision.
 */
export function revisionMarks(job: Job): RevisionMark[] {
  const marks = new Map<string, RevisionMark>();
  for (const m of job.markups) {
    if (m.rev) marks.set(m.id, { markupId: m.id, rev: m.rev, cloud: m.rev === job.revision });
  }
  const live = new Set(job.markups.map((m) => m.id));
  for (const c of revisionChanges(job)) {
    if (c.kind !== 'edited' || !live.has(c.markup.id)) continue;
    const earlier = marks.get(c.markup.id);
    if (earlier && compareRevisions(earlier.rev, c.rev) > 0) continue;
    marks.set(c.markup.id, { markupId: c.markup.id, rev: c.rev, cloud: c.rev === job.revision, change: c.what.join('; ') });
  }
  for (const c of currentRevisionComments(job)) {
    if (c.markupId && live.has(c.markupId)) {
      marks.set(c.markupId, { markupId: c.markupId, rev: c.rev, cloud: true, comment: c.text });
    }
  }
  return [...marks.values()];
}

/** The markups an engineer placed: AI drafts are not part of an issue until accepted. */
const placed = (markups: Markup[]) => markups.filter((m) => !m.aiDraft);

/** The markups as issued at the job's revision, kept when the next revision starts. */
export const issueSnapshot = (job: Pick<Job, 'revision' | 'markups'>, at: string): IssuedRevision => ({
  rev: job.revision,
  at,
  markups: placed(job.markups),
});

/** A markup that moved further than this, in drawing points, has moved. */
const MOVE_TOLERANCE = 2;

const movedPoints = (a: Point[], b: Point[]) =>
  a.length !== b.length || a.some((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) > MOVE_TOLERANCE);

/** Blank and unset are the same: nothing on the drawing. */
const val = <T>(v: T | undefined): T | undefined => (v === '' ? undefined : v);
const sizeText = (s?: string) => fmtSize(s) || 'none';
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * What changed on a markup between two issues, in plain words, or nothing when the drawing
 * shows it the same. A line-up number written on when a pack is approved is the number the
 * valve already showed, so only a change from one number to another counts.
 */
export function markupEdits(before: Markup, after: Markup, job: Pick<Job, 'sections' | 'markups'>): string[] {
  const what: string[] = [];
  const differs = (k: keyof Markup) => val(before[k]) !== val(after[k]);
  if (before.type !== after.type) what.push(`was a ${lower(MARKUP_TYPE_LABELS[before.type])}`);
  if (before.tag !== after.tag) what.push(`tag changed from ${before.tag}`);
  if (before.page !== after.page) what.push(`moved to page ${after.page}`);
  else if (movedPoints(before.points, after.points)) what.push(isPolylineType(after.type) || after.type === 'removal' ? 'redrawn' : 'moved');
  if ((before.rotation ?? 0) !== (after.rotation ?? 0)) what.push('turned');
  if (differs('valvePosition') && after.valvePosition) {
    const was = before.valvePosition ? `, was ${lower(VALVE_POSITION_LABELS[before.valvePosition])}` : '';
    what.push(`now ${lower(VALVE_POSITION_LABELS[after.valvePosition])}${was}`);
  }
  if (differs('size')) what.push(`size ${sizeText(before.size)} to ${sizeText(after.size)}`);
  if (differs('size2')) what.push(`second size ${sizeText(before.size2)} to ${sizeText(after.size2)}`);
  if (differs('fitting') && after.fitting) what.push(`now a ${lower(FITTING_LABELS[after.fitting])}`);
  if (differs('tieInType')) what.push(after.tieInType ? `tie-in type now ${lower(TIE_IN_TYPE_LABELS[after.tieInType])}` : 'tie-in type cleared');
  if (differs('text')) what.push(after.type === 'offSheet' ? `now continues on ${after.text?.trim() || 'another drawing'}` : 'note reworded');
  if (differs('toPage')) what.push(after.toPage ? `now continues on page ${after.toPage}` : 'now continues on another drawing');
  if (differs('line')) what.push(`line number ${before.line?.trim() || 'none'} to ${after.line?.trim() || 'none'}`);
  if (Boolean(before.highlight) !== Boolean(after.highlight)) what.push(after.highlight ? 'highlighted' : 'highlight removed');
  if (val(before.lineupNo) && val(after.lineupNo) && before.lineupNo !== after.lineupNo) {
    what.push(`line-up number ${before.lineupNo} to ${after.lineupNo}`);
  }
  if (Boolean(before.isNew) !== Boolean(after.isNew)) what.push(after.isNew ? 'marked as new' : 'no longer new');
  if (differs('isolates')) {
    const tieIn = job.markups.find((m) => m.id === after.isolates);
    what.push(after.isolates ? `now isolates ${tieIn?.tag ?? 'another tie-in'}` : 'no longer isolates a tie-in');
  }
  if (differs('sectionId')) {
    const section = job.sections.find((s) => s.id === after.sectionId);
    what.push(after.sectionId ? `now in ${section?.name ?? 'another test section'}` : 'taken out of its test section');
  }
  if (differs('notes')) what.push('notes changed');
  return what;
}

/** An issued markup edited in a later revision (as it stood after the edits), or deleted in it. */
export type MarkupChange =
  | { kind: 'edited'; rev: string; markup: Markup; before: Markup; what: string[] }
  | { kind: 'deleted'; rev: string; markup: Markup };

/**
 * What each revision changed on markups that were already issued, oldest first: edits,
 * then deletions. Additions are stamped on the markup itself (rev). Each revision is
 * compared with the markups as the one before it was issued; revisions issued before
 * GenSpec kept those have nothing to compare with.
 */
export function revisionChanges(job: Job): MarkupChange[] {
  const issued = job.issued ?? [];
  const out: MarkupChange[] = [];
  issued.forEach((base, i) => {
    const next = issued[i + 1];
    const rev = next?.rev ?? job.revision;
    if (rev === base.rev) return;
    const now = new Map(placed(next ? next.markups : job.markups).map((m) => [m.id, m]));
    const deleted: MarkupChange[] = [];
    for (const before of base.markups) {
      const after = now.get(before.id);
      if (!after) {
        deleted.push({ kind: 'deleted', rev, markup: before });
        continue;
      }
      const what = markupEdits(before, after, job);
      if (what.length > 0) out.push({ kind: 'edited', rev, markup: after, before, what });
    }
    out.push(...deleted);
  });
  return out;
}

/** Markups deleted in the current revision: a cloud and triangle stay where each was until the next revision. */
export function deletedMarks(job: Job): { rev: string; markup: Markup }[] {
  return revisionChanges(job)
    .filter((c) => c.kind === 'deleted' && c.rev === job.revision)
    .map((c) => ({ rev: c.rev, markup: c.markup }));
}
