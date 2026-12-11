import { retag, setIsolationPrefix } from '@/markup/tags';
import { useJobStore } from './jobStore';
import { useMarkupHistory } from './markupHistoryStore';
import { useSettingsStore } from './settingsStore';

/** Renumbers every job's spades and blinds with the current prefix, undo history included. */
function renumberAllJobs() {
  useJobStore.setState((s) => ({
    jobs: s.jobs.map((job) => {
      const markups = retag(job.markups);
      return markups === job.markups ? job : { ...job, markups };
    }),
  }));
  for (const job of useJobStore.getState().jobs) useMarkupHistory.getState().transform(job.id, retag);
}

/**
 * Keeps the tags in step with the house practice: the spade and blind prefix is applied
 * at start-up and whenever it changes in Settings.
 */
export function bindHousePracticeToTags() {
  if (setIsolationPrefix(useSettingsStore.getState().housePractice.isolationPrefix)) renumberAllJobs();
  return useSettingsStore.subscribe((s, prev) => {
    if (s.housePractice.isolationPrefix === prev.housePractice.isolationPrefix) return;
    if (setIsolationPrefix(s.housePractice.isolationPrefix)) renumberAllJobs();
  });
}
