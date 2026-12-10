import { DEMO_JOB_IDS, makeSampleDrawing } from '@/model/seed';
import type { Job } from '@/model/types';

/** Bump when the shape or seeded content of persisted job data changes, and add a step below. */
export const JOB_STORE_VERSION = 3;

export type PersistedJobState = { jobs: Job[]; activeJobId: string | null };

/**
 * Upgrade job data saved in localStorage by an older build, so existing browsers
 * pick up changes without losing their work.
 *
 * v1 to v2: the demo hydrotest job ships with the sample P&ID attached.
 * v2 to v3: the sample P&ID gains sheet 2 (receiver outlet to terminal storage). A job
 * still on the one-sheet sample gets the new file; sheet 1 is unchanged in layout, so
 * its markups, turns and symbol size stay as they are.
 */
export function migrateJobState(persisted: unknown, fromVersion: number): PersistedJobState {
  const state = persisted as Partial<PersistedJobState> | null;
  let jobs = Array.isArray(state?.jobs) ? state.jobs : [];

  if (fromVersion < 2) {
    jobs = jobs.map((job) =>
      job.id === DEMO_JOB_IDS.hydrotest && !job.drawing ? { ...job, drawing: makeSampleDrawing() } : job,
    );
  }

  if (fromVersion < 3) {
    const sample = makeSampleDrawing();
    jobs = jobs.map((job) =>
      job.drawing?.fileName === sample.fileName && job.drawing.pageCount === 1
        ? { ...job, drawing: { ...job.drawing, pdfBase64: sample.pdfBase64, pageCount: sample.pageCount } }
        : job,
    );
  }

  return { jobs, activeJobId: state?.activeJobId ?? jobs[0]?.id ?? null };
}
