import type { Job, RevisionEvent } from './types';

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
export type RevisionMark = { markupId: string; rev: string; cloud: boolean; comment?: string };

/**
 * Revision marks on the drawing, one per markup. A markup added after the first issue
 * carries a triangle with its revision letter, clouded while that revision is current;
 * once the job moves on, only the triangle stays. A client comment on a markup clouds
 * it at the current revision.
 */
export function revisionMarks(job: Job): RevisionMark[] {
  const marks = new Map<string, RevisionMark>();
  for (const m of job.markups) {
    if (m.rev) marks.set(m.id, { markupId: m.id, rev: m.rev, cloud: m.rev === job.revision });
  }
  for (const c of currentRevisionComments(job)) {
    if (c.markupId && job.markups.some((m) => m.id === c.markupId)) {
      marks.set(c.markupId, { markupId: c.markupId, rev: c.rev, cloud: true, comment: c.text });
    }
  }
  return [...marks.values()];
}
