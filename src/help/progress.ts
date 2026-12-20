import type { Flag } from '@/calc';
import type { Job, MarkupType } from '@/model/types';
import type { JobPageKey } from '@/navigation';

/** One step of a hydrotest job, worked out from the job itself. */
export type ProgressStep = {
  id: string;
  label: string;
  done: boolean;
  /** Where the step is done. */
  page: JobPageKey;
  /** What to do next when the step is not done, or what was found when it is. */
  detail: string;
};

const count = (job: Job, type: MarkupType) => job.markups.filter((m) => m.type === type && !m.aiDraft).length;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The steps to a finished test pack, in working order, each ticked from what the job holds.
 * AI drafts do not count until an engineer accepts them. `worst` is the worst calculation
 * flag across the sections, or null when a section is missing inputs.
 */
export function jobProgress(job: Job, worst: Flag | null): ProgressStep[] {
  const sections = job.sections.length;
  const blinds = count(job, 'blind');
  const vents = count(job, 'vent');
  const drains = count(job, 'drain');
  const fills = count(job, 'fill');
  const gauges = count(job, 'gauge') + count(job, 'recorder');
  const drafts = job.markups.filter((m) => m.aiDraft).length;

  return [
    {
      id: 'details',
      label: 'Fill in the job details',
      done: Boolean(job.title.trim() && job.client.trim() && job.jobNo.trim()),
      page: 'setup',
      detail: job.title.trim() && job.client.trim() && job.jobNo.trim()
        ? 'Title, client and job number set.'
        : 'Give the job a title, client and job number. They go in every title block.',
    },
    {
      id: 'sections',
      label: 'Add the test sections',
      done: sections > 0,
      page: 'setup',
      detail: sections
        ? `${plural(sections, 'section')} set up.`
        : 'Add each length of pipe that is tested on its own, with its size, pressures and heights.',
    },
    {
      id: 'drawing',
      label: 'Upload the client drawing',
      done: Boolean(job.drawing),
      page: 'markup',
      detail: job.drawing ? `${job.drawing.fileName}, ${plural(job.drawing.pageCount, 'page')}.` : 'Upload the P&ID as a PDF in the Markup studio.',
    },
    {
      id: 'boundary',
      label: 'Draw the test boundary',
      done: count(job, 'boundary') > 0,
      page: 'markup',
      detail: count(job, 'boundary') ? 'Test boundary drawn.' : 'Use the Boundary tool to draw a cloud around everything being tested.',
    },
    {
      id: 'blinds',
      label: 'Seal off the ends with blinds',
      done: blinds > 0,
      page: 'markup',
      detail: blinds ? `${plural(blinds, 'blind')} placed.` : 'Place a blind wherever a pipe leaves the boundary.',
    },
    {
      id: 'ventsDrains',
      label: 'Add vents and drains',
      done: vents > 0 && drains > 0,
      page: 'markup',
      detail:
        vents && drains
          ? `${plural(vents, 'vent')} and ${plural(drains, 'drain')} placed.`
          : !vents && !drains
            ? 'Place a vent at each high point and a drain at each low point.'
            : !vents
              ? 'Place a vent at each high point, to let the air out.'
              : 'Place a drain at each low point, to empty the water.',
    },
    {
      id: 'fill',
      label: 'Mark the fill point',
      done: fills > 0,
      page: 'markup',
      detail: fills ? 'Fill point placed.' : 'Place the fill point where the pump hose connects.',
    },
    {
      id: 'gauges',
      label: 'Place the gauges and recorder',
      done: gauges > 0,
      page: 'markup',
      detail: gauges ? `${plural(gauges, 'instrument')} placed.` : 'Place at least one pressure gauge, and a recorder for the hold period.',
    },
    {
      id: 'drafts',
      label: 'Accept or remove AI drafts',
      done: drafts === 0,
      page: 'markup',
      detail: drafts ? `${plural(drafts, 'AI draft')} waiting for an engineer to accept, move or delete.` : 'No AI drafts waiting.',
    },
    {
      id: 'calcs',
      label: 'Check the calculations',
      done: sections > 0 && worst !== null && worst !== 'RED',
      page: 'calculations',
      detail:
        !sections || worst === null
          ? 'Some section inputs are missing, so the pressures cannot be worked out yet.'
          : worst === 'RED'
            ? 'A section is flagged RED: its low point would go over the max allowable pressure.'
            : worst === 'AMBER'
              ? 'A section is AMBER: close to the limit. Ask the engineer to confirm.'
              : 'Every section is GREEN.',
    },
    {
      id: 'approved',
      label: 'Engineer approves the test pack',
      done: job.status === 'APPROVED',
      page: 'test-pack',
      detail:
        job.status === 'APPROVED'
          ? `Approved by ${job.approvedBy ?? 'the engineer'}.`
          : 'Generate the test pack, then the engineer checks it and approves.',
    },
  ];
}

/** The first step not done yet, or null when the job is complete. */
export const nextStep = (steps: ProgressStep[]) => steps.find((s) => !s.done) ?? null;
