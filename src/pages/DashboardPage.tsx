import { BookOpen, FileStack, ListChecks, PenTool, PlayCircle, Plus, RotateCcw, Trash, X } from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type Flag, calculateJob } from '@/calc';
import { Button, IconButton, buttonClass } from '@/components/ui/Button';
import { FlagChip } from '@/components/ui/FlagChip';
import { Page, PageHeader } from '@/components/ui/Page';
import { StatusChip } from '@/components/ui/StatusChip';
import { startDemoTour } from '@/demo/tour';
import { useHelp } from '@/help/helpStore';
import { fmtDate, fmtNumber } from '@/lib/format';
import { MEDIUM_LABELS } from '@/model/options';
import { DEMO_JOB_IDS } from '@/model/seed';
import type { Job } from '@/model/types';
import { jobPath } from '@/navigation';
import { useJobStore } from '@/store/jobStore';
import { useRules } from '@/store/settingsStore';

const totalLengthKm = (jobs: Job[]) =>
  jobs.reduce((sum, job) => sum + job.sections.reduce((s, sec) => s + sec.lengthM, 0), 0) / 1000;

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface px-4 py-3 shadow-sm sm:px-5 sm:py-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight text-ink sm:text-2xl">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Metric({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 bg-surface px-3.5 py-2.5${wide ? ' col-span-2' : ''}`}>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function JobCard({ job, flag, onDelete }: { job: Job; flag: Flag | null; onDelete: () => void }) {
  return (
    <article
      data-tour={job.id === DEMO_JOB_IDS.hydrotest ? 'demo-job' : undefined}
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition hover:border-line-strong hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-4 sm:px-5 sm:pt-5">
        <div className="min-w-0">
          <div className="font-mono text-xs text-muted">
            {job.jobNo} · Rev {job.revision}
          </div>
          <h3 className="mt-1 text-base font-semibold leading-snug text-ink">
            <Link to={jobPath(job.id, 'markup')} className="hover:text-primary">
              {job.title}
            </Link>
          </h3>
          <div className="mt-0.5 text-sm text-muted">{job.client || 'No client set'}</div>
        </div>
        <StatusChip status={job.status} />
      </div>

      <dl className="grid grid-cols-4 gap-px border-y border-line bg-line">
        <Metric label="Medium" value={MEDIUM_LABELS[job.medium]} wide />
        <Metric label="Code" value={job.code} wide />
        <Metric label="Sections" value={job.sections.length} />
        <Metric label="Length" value={`${fmtNumber(totalLengthKm([job]), 2)} km`} />
        <Metric label="Markups" value={job.markups.length} />
        <Metric label="Drawing" value={job.drawing ? `${job.drawing.pageCount} pg` : 'None'} />
      </dl>

      <div className="flex items-center justify-between gap-3 px-4 pt-3 text-xs text-muted sm:px-5">
        <span className="truncate">
          {job.status === 'APPROVED' && job.approvedBy
            ? `Approved by ${job.approvedBy}${job.approvedAt ? ` on ${fmtDate(job.approvedAt)}` : ''}`
            : 'Awaiting engineer approval'}
        </span>
        {job.sections.length > 0 && (
          <Link to={jobPath(job.id, 'calculations')} className="shrink-0" title="Worst calculation flag across the test sections">
            <FlagChip flag={flag} />
          </Link>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 px-4 pt-3 pb-4 sm:px-5">
        <Link to={jobPath(job.id, 'markup')} className={buttonClass('primary', 'sm')}>
          <PenTool size={14} />
          Markup studio
        </Link>
        <Link to={jobPath(job.id, 'test-pack')} className={buttonClass('secondary', 'sm')}>
          <FileStack size={14} />
          Test pack
        </Link>
        <Link to={jobPath(job.id, 'setup')} className={buttonClass('ghost', 'sm')}>
          Setup
        </Link>
        <IconButton variant="danger" className="ml-auto" aria-label={`Delete job ${job.jobNo}`} title="Delete job" onClick={onDelete}>
          <Trash size={15} />
        </IconButton>
      </div>
    </article>
  );
}

/** Shown until closed: three ways in for someone new to pipeline testing or to GenSpec. */
function GettingStarted() {
  const dismissed = useHelp((s) => s.introDismissed);
  const dismiss = useHelp((s) => s.dismissIntro);
  const openHelp = useHelp((s) => s.openHelp);
  if (dismissed) return null;
  const ways = [
    {
      icon: PlayCircle,
      title: 'Take the guided demo',
      body: 'A short walk through every page on a sample job, with buttons that do each step for you.',
      action: 'Start the demo',
      run: startDemoTour,
    },
    {
      icon: BookOpen,
      title: 'Learn how a pipeline test works',
      body: 'A five-minute read: why new pipes are tested, what happens on site, and where GenSpec fits in.',
      action: 'Read the basics',
      run: () => openHelp('basics'),
    },
    {
      icon: ListChecks,
      title: 'Look up a word',
      body: 'Blind, barg, static head, line-up: every engineering word GenSpec uses, in plain English.',
      action: 'Open the word list',
      run: () => openHelp('glossary'),
    },
  ];
  return (
    <section className="relative mb-6 rounded-xl border border-primary/25 bg-primary/5 px-4 py-4 sm:px-5" data-testid="getting-started">
      <IconButton aria-label="Hide this introduction" title="Hide. Help in the top bar has it all." className="absolute top-2.5 right-2.5" onClick={dismiss}>
        <X size={16} />
      </IconButton>
      <h2 className="pr-10 text-base font-semibold text-ink">New to pipeline testing? Start here</h2>
      <p className="mt-1 pr-10 text-sm text-muted">
        You do not need to be an engineer to follow along. Help in the top bar explains every page, and underlined words show their meaning when clicked.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {ways.map((w) => (
          <div key={w.title} className="flex flex-col rounded-lg bg-surface px-4 py-3.5 shadow-sm ring-1 ring-line">
            <w.icon size={18} className="text-primary" />
            <h3 className="mt-2 text-sm font-semibold text-ink">{w.title}</h3>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{w.body}</p>
            <Button size="sm" className="mt-3 self-start" onClick={() => w.run()}>
              {w.action}
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DashboardPage() {
  const jobs = useJobStore((s) => s.jobs);
  const createJob = useJobStore((s) => s.createJob);
  const deleteJob = useJobStore((s) => s.deleteJob);
  const resetDemoData = useJobStore((s) => s.resetDemoData);
  const rules = useRules();
  const navigate = useNavigate();
  const flags = useMemo(() => new Map(jobs.map((j) => [j.id, calculateJob(j, rules).worst])), [jobs, rules]);

  const newJob = () => navigate(jobPath(createJob().id, 'setup'));
  const confirmDelete = (job: Job) => {
    if (window.confirm(`Delete ${job.jobNo} "${job.title}"? This cannot be undone.`)) deleteJob(job.id);
  };

  const forReview = jobs.filter((j) => j.status === 'FOR REVIEW').length;

  return (
    <Page>
      <PageHeader
        title="Jobs"
        description="Pre-commissioning jobs for GPPSL. Each job is one data model: its drawings, markups, lists and calculations are all generated from it, so they always agree."
        actions={
          <>
            <Button onClick={startDemoTour}>
              <PlayCircle size={16} />
              Demo mode
            </Button>
            <Button variant="primary" onClick={newJob}>
              <Plus size={16} />
              New job
            </Button>
          </>
        }
      />

      <GettingStarted />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Jobs" value={jobs.length} />
        <Stat label="For review" value={forReview} hint="Awaiting engineer approval" />
        <Stat label="Approved" value={jobs.length - forReview} />
        <Stat label="Pipeline under test" value={`${fmtNumber(totalLengthKm(jobs), 1)} km`} hint="Across all test sections" />
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-ink">No jobs yet</h2>
          <p className="mt-1 text-sm text-muted">Create a job, or restore the two demo jobs.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={newJob}>
              <Plus size={16} />
              New job
            </Button>
            <Button onClick={resetDemoData}>
              <RotateCcw size={15} />
              Restore demo jobs
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} flag={flags.get(job.id) ?? null} onDelete={() => confirmDelete(job)} />
          ))}
        </div>
      )}
    </Page>
  );
}
