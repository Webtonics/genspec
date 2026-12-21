import { ChevronRight, CircleHelp, Menu } from 'lucide-react';
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { cx } from '@/lib/cx';
import { useHelp } from '@/help/helpStore';
import { DASHBOARD_NAV, SETTINGS_NAV, getJobPage, jobPath } from '@/navigation';
import { useJob, useJobStore } from '@/store/jobStore';
import { useUiStore } from '@/store/uiStore';
import { ModeToggle } from './ModeToggle';

function Crumb({ to, children, className }: { to?: string; children: string; className?: string }) {
  return to ? (
    <Link to={to} className={cx('truncate text-muted transition-colors hover:text-ink', className)}>
      {children}
    </Link>
  ) : (
    <span className={cx('truncate font-medium text-ink', className)}>{children}</span>
  );
}

const Sep = ({ className }: { className?: string }) => (
  <ChevronRight size={14} className={cx('shrink-0 text-line-strong', className)} aria-hidden />
);

export function Header() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const jobs = useJobStore((s) => s.jobs);
  const navOpen = useUiStore((s) => s.navOpen);
  const setNavOpen = useUiStore((s) => s.setNavOpen);
  const helpOpen = useHelp((s) => s.open);
  const openHelp = useHelp((s) => s.openHelp);
  const closeHelp = useHelp((s) => s.close);

  // The header sits above the job routes, so read the job id from the URL directly.
  const jobMatch = matchPath('/jobs/:jobId/:page', pathname);
  const job = useJob(jobMatch?.params.jobId);
  const jobPage = getJobPage(jobMatch?.params.page);

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:gap-4 sm:px-6">
      <button
        type="button"
        onClick={() => setNavOpen(true)}
        aria-label="Open menu"
        aria-expanded={navOpen}
        aria-controls="main-nav"
        className="-ml-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
      >
        <Menu size={20} />
      </button>

      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        {job && jobPage ? (
          <>
            <Crumb to="/" className="max-xl:hidden">
              Jobs
            </Crumb>
            <Sep className="max-xl:hidden" />
            <Crumb to={jobPath(job.id, 'setup')} className="max-xl:hidden">
              {job.jobNo}
            </Crumb>
            <Sep className="max-xl:hidden" />
            <Crumb>{jobPage.label}</Crumb>
          </>
        ) : pathname.startsWith(SETTINGS_NAV.path) ? (
          <Crumb>{SETTINGS_NAV.label}</Crumb>
        ) : (
          <Crumb>{pathname === '/' ? DASHBOARD_NAV.label : 'Not found'}</Crumb>
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {job && jobPage && jobs.length > 1 && (
          <label className="flex min-w-0 items-center gap-2 text-xs text-muted">
            <span className="hidden lg:inline">Job</span>
            <select
              value={job.id}
              onChange={(e) => navigate(jobPath(e.target.value, jobPage.key))}
              aria-label="Switch job"
              className="h-8 w-28 cursor-pointer truncate rounded-lg border border-line bg-surface px-2 text-xs font-medium text-ink focus-visible:outline-2 focus-visible:outline-primary sm:w-auto sm:max-w-64"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.jobNo}: {j.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <ModeToggle />
        <button
          type="button"
          onClick={() => (helpOpen ? closeHelp() : openHelp('page'))}
          aria-expanded={helpOpen}
          aria-label="Help"
          title="Help: guides, next steps and a word list (press ?)"
          data-testid="help-button"
          className={cx(
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors sm:px-2.5',
            'focus-visible:outline-2 focus-visible:outline-primary',
            helpOpen ? 'border-primary/40 bg-primary/10 text-primary' : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2',
          )}
        >
          <CircleHelp size={15} />
          <span className="max-sm:hidden">Help</span>
        </button>
      </div>
    </header>
  );
}
