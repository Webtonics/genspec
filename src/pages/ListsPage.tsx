import { FileSpreadsheet, Link2, LoaderCircle } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { calculateJob } from '@/calc';
import { JobPageHeader } from '@/components/JobPageHeader';
import { ListTable } from '@/components/lists/ListTable';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Page';
import { Page } from '@/components/ui/Page';
import { useCurrentJob } from '@/hooks/useCurrentJob';
import { cx } from '@/lib/cx';
import { buildLists } from '@/lists/buildLists';
import { LIST_BY_KEY, LIST_DEFS, LIST_KEYS, LIST_SET_LABELS, type ListKey, isListKey } from '@/lists/definitions';
import { downloadLists } from '@/lists/exportXlsx';
import { houseStyle } from '@/markup/houseStyle';
import { useJobListFields } from '@/store/listStore';
import { useHousePractice, useRules } from '@/store/settingsStore';

export function ListsPage() {
  const job = useCurrentJob();
  const rules = useRules();
  const fields = useJobListFields(job.id);
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const active: ListKey = isListKey(tabParam) ? tabParam : 'blinds';
  const [exporting, setExporting] = useState<'tab' | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const calc = useMemo(() => calculateJob(job, rules), [job, rules]);
  const housePractice = useHousePractice();
  const lineup = useMemo(() => houseStyle(job, housePractice).lineup, [job, housePractice]);
  const lists = useMemo(() => buildLists(job, fields, calc, new Date(), lineup), [job, fields, calc, lineup]);
  const def = LIST_BY_KEY[active];

  // Bring the open tab into view along the tab bar, sideways only so the page itself never jumps.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = tabsRef.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !tab) return;
    const box = bar.getBoundingClientRect();
    const at = tab.getBoundingClientRect();
    if (at.left < box.left) bar.scrollLeft += at.left - box.left - 16;
    else if (at.right > box.right) bar.scrollLeft += at.right - box.right + 16;
  }, [active]);

  const exportLists = async (which: 'tab' | 'all') => {
    setError(null);
    setExporting(which);
    try {
      await downloadLists(job, lists, which === 'all' ? LIST_KEYS : [active]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The export failed.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <Page className="max-w-[1600px]">
      <JobPageHeader
        job={job}
        pageKey="lists"
        actions={
          <>
            <Button onClick={() => exportLists('tab')} disabled={exporting !== null}>
              {exporting === 'tab' ? <LoaderCircle size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
              Export {def.title.toLowerCase()}
            </Button>
            <Button variant="primary" onClick={() => exportLists('all')} disabled={exporting !== null}>
              {exporting === 'all' ? <LoaderCircle size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
              Export all (.xlsx)
            </Button>
          </>
        }
      />
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <div ref={tabsRef} role="tablist" aria-label="Lists" data-tour="list-tabs" className="mb-4 flex gap-1 overflow-x-auto border-b border-line scrollbar-thin">
        {LIST_DEFS.map((d, i) => {
          const selected = d.key === active;
          const count = lists[d.key].length;
          // Each group of lists (test pack, design change) starts with its name.
          const groupStart = i === 0 || LIST_DEFS[i - 1].set !== d.set;
          return (
            <Fragment key={d.key}>
              {groupStart && (
                <span
                  className={cx(
                    'flex shrink-0 items-center self-center text-[10px] font-semibold tracking-wider whitespace-nowrap text-muted uppercase',
                    i === 0 ? 'pr-1' : 'ml-3 border-l border-line pr-1 pl-4',
                  )}
                >
                  {LIST_SET_LABELS[d.set]}
                </span>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setParams({ tab: d.key }, { replace: true })}
                className={cx(
                  '-mb-px flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors',
                  selected ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink',
                )}
              >
                {d.title}
                <span
                  className={cx(
                    'min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums',
                    selected ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-muted ring-1 ring-line',
                  )}
                >
                  {count}
                </span>
              </button>
            </Fragment>
          );
        })}
      </div>

      <p className="mb-3 text-sm text-muted">{def.description}</p>

      <Card className="overflow-hidden">
        <ListTable job={job} def={def} rows={lists[active]} />
      </Card>

      <p className="mt-3 text-xs leading-relaxed text-muted">
        Rows come straight from the markups, so they follow the drawing. Columns marked{' '}
        <Link2 size={12} className="inline-block align-[-2px] text-primary" aria-label="with the link icon" /> edit the markup
        itself. Grey values are defaults that follow the job until changed.
      </p>
    </Page>
  );
}
