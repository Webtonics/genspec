import { BookOpen, Check, ChevronRight, CircleHelp, ListChecks, PlayCircle, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { calculateJob } from '@/calc';
import { startDemoTour } from '@/demo/tour';
import { GLOSSARY_BY_ID, type GlossaryEntry, searchGlossary } from '@/help/glossary';
import { BASICS, PAGE_GUIDES, helpKeyForPath } from '@/help/guides';
import { type HelpTab, useHelp } from '@/help/helpStore';
import { jobProgress, nextStep } from '@/help/progress';
import { cx } from '@/lib/cx';
import { JOB_PAGE_BY_KEY, jobPath } from '@/navigation';
import { useJob, useJobStore } from '@/store/jobStore';
import { useRules } from '@/store/settingsStore';
import { Button, IconButton } from '../ui/Button';

const TABS: { tab: HelpTab; label: string }[] = [
  { tab: 'page', label: 'This page' },
  { tab: 'job', label: 'This job' },
  { tab: 'basics', label: 'Basics' },
  { tab: 'glossary', label: 'Word list' },
];

/** Chips for glossary words; each opens the word list at its entry. */
function TermChips({ ids, label = 'Words used here' }: { ids: string[]; label?: string }) {
  const showTerm = useHelp((s) => s.showTerm);
  const entries = ids.map((id) => GLOSSARY_BY_ID[id]).filter(Boolean);
  if (!entries.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">{label}</h3>
      <div className="flex flex-wrap gap-1.5">
        {entries.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => showTerm(e.id)}
            className="cursor-pointer rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:bg-primary/10 hover:text-primary hover:ring-primary/30"
          >
            {e.term}
          </button>
        ))}
      </div>
    </div>
  );
}

function PageTab() {
  const { pathname } = useLocation();
  const key = helpKeyForPath(pathname);
  if (!key) return <p className="text-sm text-muted">There is no guide for this screen. Try the Basics tab.</p>;
  const guide = PAGE_GUIDES[key];
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-ink">{guide.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink">{guide.purpose}</p>
      </div>
      <div>
        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-muted uppercase">How to use it</h3>
        <ol className="space-y-2.5">
          {guide.steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-ink">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
      {guide.lookFor && (
        <div className="rounded-lg border-l-4 border-amber-500 bg-amber-50 px-4 py-3 scada:border-[#FFB020] scada:bg-[#FFB020]/10">
          <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-amber-900 uppercase scada:text-[#FFB020]">Watch out for</h3>
          <ul className="space-y-1.5">
            {guide.lookFor.map((tip, i) => (
              <li key={i} className="text-sm leading-relaxed text-amber-950 scada:text-amber-100">
                {tip}
              </li>
            ))}
          </ul>
        </div>
      )}
      <TermChips ids={guide.terms} />
    </div>
  );
}

function JobTab() {
  const { pathname } = useLocation();
  const routeJob = useJob(matchPath('/jobs/:jobId/*', pathname)?.params.jobId);
  const activeJob = useJobStore((s) => s.jobs.find((j) => j.id === s.activeJobId) ?? s.jobs[0]);
  const job = routeJob ?? activeJob;
  const rules = useRules();
  const steps = useMemo(() => (job ? jobProgress(job, calculateJob(job, rules).worst) : []), [job, rules]);
  if (!job) return <p className="text-sm text-muted">No jobs yet. Create one from the dashboard and its checklist appears here.</p>;

  const done = steps.filter((s) => s.done).length;
  const next = nextStep(steps);
  return (
    <div className="space-y-4">
      <div>
        <div className="font-mono text-xs text-muted">
          {job.jobNo} · Rev {job.revision}
        </div>
        <h2 className="mt-0.5 text-base font-semibold text-ink">{job.title || 'Untitled job'}</h2>
        <p className="mt-1 text-sm text-muted">The steps to a finished hydrotest pack, ticked off from what the job holds.</p>
      </div>
      <div>
        <div className="flex justify-between text-xs font-medium text-muted">
          <span>
            {done} of {steps.length} done
          </span>
          {!next && <span className="text-emerald-700 scada:text-[#00E87B]">Complete</span>}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
      </div>
      <ol className="space-y-1.5" data-testid="job-progress">
        {steps.map((step) => {
          const isNext = step === next;
          return (
            <li key={step.id}>
              <Link
                to={jobPath(job.id, step.page)}
                data-done={step.done || undefined}
                className={cx(
                  'group flex gap-3 rounded-lg px-3 py-2.5 ring-1 transition-colors',
                  isNext ? 'bg-primary/5 ring-primary/40' : 'ring-transparent hover:bg-surface-2',
                )}
              >
                <span
                  className={cx(
                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                    step.done ? 'bg-emerald-600 text-white scada:bg-[#00E87B] scada:text-[#0B0F0E]' : 'ring-2 ring-line-strong',
                  )}
                >
                  {step.done && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('block text-sm font-medium', step.done ? 'text-muted' : 'text-ink')}>
                    {step.label}
                    {isNext && <span className="ml-2 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-fg uppercase">Next</span>}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{step.detail}</span>
                </span>
                <span
                  title={`Go to ${JOB_PAGE_BY_KEY[step.page].label}`}
                  className="mt-0.5 flex shrink-0 items-center gap-0.5 self-start text-[11px] font-medium text-muted group-hover:text-primary"
                >
                  <span className="max-sm:hidden">{JOB_PAGE_BY_KEY[step.page].label}</span>
                  <ChevronRight size={13} />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function BasicsTab() {
  return (
    <div className="space-y-6">
      <p className="text-sm leading-relaxed text-muted">
        A five-minute read for anyone new to pipeline testing. No engineering background needed.
      </p>
      {BASICS.map((section) => (
        <section key={section.title}>
          <h2 className="text-sm font-semibold text-ink">{section.title}</h2>
          <div className="mt-1.5 space-y-2">
            {section.body.map((p, i) => (
              <p key={i} className="text-sm leading-relaxed text-ink">
                {p}
              </p>
            ))}
          </div>
          {section.terms && (
            <div className="mt-3">
              <TermChips ids={section.terms} label="Words to know" />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

function GlossaryItem({ entry, focused }: { entry: GlossaryEntry; focused: boolean }) {
  const showTerm = useHelp((s) => s.showTerm);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focused]);
  return (
    <article
      ref={ref}
      id={`term-${entry.id}`}
      className={cx('scroll-mt-2 rounded-lg px-3 py-3 ring-1 transition-colors', focused ? 'bg-primary/5 ring-primary/40' : 'ring-transparent')}
    >
      <h3 className="text-sm font-semibold text-ink">{entry.term}</h3>
      {entry.aka && <div className="mt-0.5 text-xs text-muted">Also: {entry.aka.join(', ')}</div>}
      <p className="mt-1 text-sm leading-relaxed text-ink">{entry.plain}</p>
      {entry.why && <p className="mt-1.5 text-sm leading-relaxed text-muted">{entry.why}</p>}
      {entry.related && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span className="text-muted">See also</span>
          {entry.related.map((id) => (
            <button key={id} type="button" onClick={() => showTerm(id)} className="cursor-pointer font-medium text-primary hover:underline">
              {GLOSSARY_BY_ID[id]?.term ?? id}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function GlossaryTab() {
  const termId = useHelp((s) => s.termId);
  const [query, setQuery] = useState('');
  // Following a link to a word clears the search, so the word is in the list.
  useEffect(() => {
    if (termId) setQuery('');
  }, [termId]);
  const entries = searchGlossary(query);
  return (
    <div>
      <label className="relative block">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, for example blind or barg"
          aria-label="Search the word list"
          className="h-9 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm text-ink outline-none placeholder:text-muted hover:border-line-strong focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
      </label>
      <div className="mt-3 space-y-1" data-testid="glossary">
        {entries.length ? (
          entries.map((e) => <GlossaryItem key={e.id} entry={e} focused={e.id === termId} />)
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted">Nothing matches "{query}".</p>
        )}
      </div>
    </div>
  );
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

/**
 * The Help panel: slides in from the right on every screen. A guide to the current page,
 * the current job's checklist, the basics of pipeline testing and a plain-English word list.
 * Opens from the header, from "How this page works" links, or with the ? key.
 */
export function HelpDrawer() {
  const { open, tab, setTab, close, openHelp } = useHelp();
  const body = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) {
        e.preventDefault();
        if (useHelp.getState().open) close();
        else openHelp();
      } else if (e.key === 'Escape' && useHelp.getState().open) {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, openHelp]);

  // A new tab, or a new page under the "This page" tab, starts at the top.
  useEffect(() => {
    if (useHelp.getState().termId) return;
    body.current?.scrollTo({ top: 0 });
  }, [tab, pathname]);

  return (
    <>
      <div
        aria-hidden
        onClick={close}
        className={cx('fixed inset-0 z-40 bg-black/30 transition-opacity duration-200 md:hidden', open ? 'opacity-100' : 'pointer-events-none opacity-0')}
      />
      <aside
        role="dialog"
        aria-label="Help"
        aria-hidden={!open}
        data-testid="help-drawer"
        className={cx(
          'fixed inset-y-0 right-0 z-40 flex w-full max-w-[440px] flex-col border-l border-line bg-surface shadow-2xl transition-[translate,visibility] duration-200',
          open ? 'translate-x-0' : 'invisible translate-x-full',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
          <CircleHelp size={18} className="text-primary" />
          <h2 className="text-sm font-semibold text-ink">Help</h2>
          <span className="text-xs text-muted max-sm:hidden">Press ? to open or close</span>
          <IconButton aria-label="Close help" className="ml-auto" onClick={close}>
            <X size={17} />
          </IconButton>
        </div>
        <div role="tablist" aria-label="Help sections" className="flex shrink-0 gap-1 border-b border-line px-3">
          {TABS.map((t) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={tab === t.tab}
              onClick={() => setTab(t.tab)}
              className={cx(
                '-mb-px cursor-pointer border-b-2 px-2.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm',
                tab === t.tab ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {open && (tab === 'page' ? <PageTab /> : tab === 'job' ? <JobTab /> : tab === 'basics' ? <BasicsTab /> : <GlossaryTab />)}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-4 py-3">
          <Button
            size="sm"
            onClick={() => {
              if (startDemoTour()) close();
            }}
          >
            <PlayCircle size={14} />
            Guided demo
          </Button>
          {tab !== 'basics' && (
            <Button size="sm" variant="ghost" onClick={() => setTab('basics')}>
              <BookOpen size={14} />
              How a test works
            </Button>
          )}
          {tab !== 'job' && (
            <Button size="sm" variant="ghost" onClick={() => setTab('job')}>
              <ListChecks size={14} />
              What to do next
            </Button>
          )}
        </div>
      </aside>
    </>
  );
}

/** "How this page works": opens the Help panel at the current page's guide. */
export function PageHelpLink({ className }: { className?: string }) {
  const openHelp = useHelp((s) => s.openHelp);
  return (
    <button
      type="button"
      onClick={() => openHelp('page')}
      className={cx('inline-flex cursor-pointer items-center gap-1 font-medium text-primary hover:underline', className)}
    >
      <CircleHelp size={13} />
      How this page works
    </button>
  );
}
