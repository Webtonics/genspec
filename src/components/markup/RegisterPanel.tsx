import { Check, ChevronDown, CircleAlert, Crosshair, LoaderCircle, MousePointerClick, RotateCw, ScanText, Sparkles, Trash, X } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { registerKey, useCachedRegister } from '@/ai/aiStore';
import { planAutoMarkup } from '@/ai/autoMarkup';
import { useAiStatus } from '@/ai/client';
import { type PageSize, designDataValues, locateTag, registerCount, suggestionViews } from '@/ai/drawingRegister';
import { SECTION_FIELDS, sameValue } from '@/ai/jobDraft';
import { isScannedPage } from '@/ai/renderPage';
import type { DrawingRegister } from '@/ai/types';
import { cx } from '@/lib/cx';
import { fmtDate, fmtValue, plural } from '@/lib/format';
import type { DrawingText } from '@/markup/drawingText';
import type { Segment } from '@/markup/lineSnap';
import { scoreAi } from '@/markup/scoreAi';
import { pageTurn } from '@/markup/sheet';
import { MARKUP_TYPE_LABELS } from '@/model/options';
import type { Job, Point } from '@/model/types';
import { drawingKey, extractPageSegments, loadPdf } from '@/pdf/pdf';
import { usePdfDocument, usePdfPage } from '@/pdf/usePdf';
import { useJobStore } from '@/store/jobStore';
import { useRules } from '@/store/settingsStore';
import { AiBadge, AiErrorNotice, AiOffNotice } from '../ai/AiPieces';
import { Button, IconButton } from '../ui/Button';
import { acceptAllDrafts, markUpForMe, readPage, removeAllDrafts, useAiRuns } from './aiActions';
import { MarkupIcon } from './MarkupGlyph';
import { useStudio } from './studioStore';

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{Math.max(0, Math.round((now - since) / 1000))} s</span>;
}

/** AI drawing register for the current page: tags, design data and suggested test limits. */
export function RegisterPanel({ job }: { job: Job }) {
  const status = useAiStatus();
  const pageNumber = useStudio((s) => s.pageNumber);
  const setPanel = useStudio((s) => s.setPanel);
  const { doc } = usePdfDocument(job.drawing);
  const turn = pageTurn(job.drawing, pageNumber);
  const { page, texts, size } = usePdfPage(doc, pageNumber, turn);
  const cached = useCachedRegister(job.id, pageNumber, job.drawing ? drawingKey(job.drawing) : undefined, turn);
  const run = useAiRuns((s) => s.runs[registerKey(job.id, pageNumber)]);
  const busy = run?.phase === 'render' || run?.phase === 'read';
  const canRead = Boolean(job.drawing && status?.enabled) && !busy;
  const read = () => readPage(job.id, pageNumber);
  const readAndMarkUp = () => readPage(job.id, pageNumber, { thenMarkUp: true });
  const scanned = page ? isScannedPage(texts) : false;
  const pageSize: PageSize | undefined = size;

  return (
    <aside
      className="flex min-h-0 flex-1 flex-col bg-surface md:w-80 md:flex-none md:border-l md:border-line lg:w-96"
      aria-label="Drawing register"
      data-testid="register-panel"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
        <ScanText size={16} className="text-ink" />
        <h2 className="text-sm font-semibold text-ink">Drawing register</h2>
        <AiBadge />
        <IconButton aria-label="Close drawing register" title="Back to properties" className="ml-auto" onClick={() => setPanel('properties')}>
          <X size={16} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {status === null ? (
          <div className="m-4 h-24 animate-pulse rounded-lg bg-surface-2" />
        ) : !status.enabled ? (
          <AiOffNotice className="m-4" />
        ) : busy ? (
          <div className="m-4 rounded-lg border border-line bg-surface-2 px-4 py-4 text-sm" data-testid="register-busy">
            <p className="flex items-center gap-2 font-medium text-ink">
              <LoaderCircle size={16} className="animate-spin" />
              {run.phase === 'render' ? 'Preparing the page' : `Reading page ${pageNumber} with ${status.model}`}
              <span className="ml-auto text-xs font-normal text-muted">
                <Elapsed since={run.started} />
              </span>
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {scanned
                ? 'Scanned page: the whole sheet and four zoomed quarters are sent, so small print can be read.'
                : 'The sheet image and its text layer are sent. The PDF text gives the tags exactly.'}{' '}
              This usually takes 15 to 60 seconds. You can keep working.
            </p>
          </div>
        ) : cached ? (
          <RegisterView job={job} register={cached.register} texts={texts} pageNumber={pageNumber} pageSize={pageSize} />
        ) : (
          <div className="space-y-3 p-4 text-sm">
            {run?.phase === 'error' && <AiErrorNotice error={run.error} onRetry={read} />}
            <p className="leading-relaxed text-ink">
              Reads page {pageNumber} of the client drawing, scanned or not, and lists line numbers, equipment, valves, instruments and design data from the
              notes, with suggested test limits. Mark up for me then places them on the drawing as drafts for you to check.
            </p>
            <p className="text-xs leading-relaxed text-muted">
              The page image is sent to OpenAI to be read. Check that the client agreement allows this for their drawings. Every markup it places stays an
              AI draft until an engineer accepts it.
            </p>
            <Button variant="primary" className="w-full" disabled={!canRead} onClick={readAndMarkUp} data-testid="read-and-markup">
              <Sparkles size={15} />
              Read and mark up page {pageNumber}
            </Button>
            <Button variant="ghost" className="w-full" disabled={!canRead} onClick={read} data-testid="read-page">
              <ScanText size={15} />
              Only read the page
            </Button>
          </div>
        )}
      </div>

      {cached && !busy && status?.enabled && (
        <div className="shrink-0 border-t border-line px-4 py-2.5 text-xs text-muted">
          {run?.phase === 'error' && (
            <div className="mb-2">
              <AiErrorNotice error={run.error} onRetry={read} />
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              Read by {cached.model}, {fmtDate(cached.at)}. Suggestions only: check them against the drawing.
            </span>
            <Button size="sm" variant="ghost" disabled={!canRead} onClick={read} title="Read the page again">
              <RotateCw size={13} />
              Read again
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}

/** Places the open suggestions as AI drafts, then accept or remove them in one go. */
function MarkUpForMe({ job, pageNumber, open }: { job: Job; pageNumber: number; open: number }) {
  const key = registerKey(job.id, pageNumber);
  const working = useAiRuns((s) => s.runs[key]?.phase === 'markup');
  const summary = useAiRuns((s) => s.summaries[key]);
  const drafts = job.markups.filter((m) => m.aiDraft && m.page === pageNumber).length;

  return (
    <div className="space-y-2.5 border-b border-line bg-ai-draft/5 px-4 py-3" data-testid="markup-for-me">
      {open > 0 && (
        <>
          <Button variant="primary" className="w-full" disabled={working} onClick={() => markUpForMe(job.id, pageNumber)} data-testid="auto-markup">
            {working ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />}
            Mark up for me
          </Button>
          <p className="text-xs leading-relaxed text-muted">
            Places the {plural(open, 'open suggestion')} on the drawing as AI drafts, each snapped to the nearest line beside its tag.
          </p>
        </>
      )}
      {summary && (
        <div className="text-xs" data-testid="markup-summary">
          <p className="font-medium text-ink">Placed {plural(summary.added, 'draft markup')}.</p>
          {summary.skipped.length > 0 && (
            <p className="mt-0.5 text-muted">Not placed: {summary.skipped.map((s) => `${s.label} (${s.why})`).join('; ')}.</p>
          )}
        </div>
      )}
      {drafts > 0 && (
        <div className="rounded-lg bg-surface px-3 py-2.5 ring-1 ring-ai-draft/40" data-testid="draft-actions">
          <p className="text-xs text-ink">
            <span className="font-semibold text-ai-draft">{plural(drafts, 'AI draft')}</span> on this page, outlined on the drawing. Move or delete any that are
            wrong, then accept them. Approval waits until every draft is accepted.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="primary" className="flex-1" onClick={() => acceptAllDrafts(job.id)} data-testid="accept-drafts">
              <Check size={13} />
              Accept all
            </Button>
            <Button
              size="sm"
              className="flex-1"
              data-testid="remove-drafts"
              onClick={() => window.confirm(`Remove the ${plural(drafts, 'AI draft')}? Ctrl+Z brings them back.`) && removeAllDrafts(job.id)}
            >
              <Trash size={13} />
              Remove all
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

/**
 * How the AI's read of this page compares with the engineer's own markups, imported from
 * the comments on their marked-up drawing. The AI side is where Mark up for me would place
 * its suggestions on a clean sheet; nothing is added to the drawing. Each shared pack
 * becomes a scored example.
 */
function AiScore({
  job,
  pageNumber,
  register,
  texts,
  pageSize,
}: {
  job: Job;
  pageNumber: number;
  register: DrawingRegister;
  texts: DrawingText[];
  pageSize?: PageSize;
}) {
  const hasReference = job.markups.some((m) => m.imported && m.page === pageNumber);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const drawing = job.drawing;
  const turn = pageTurn(drawing, pageNumber);
  useEffect(() => {
    if (!hasReference || !drawing) return;
    let live = true;
    setSegments(null);
    loadPdf(drawing)
      .then((doc) => doc.getPage(pageNumber))
      .then((page) => extractPageSegments(page, turn))
      .catch(() => [])
      .then((found) => live && setSegments(found));
    return () => {
      live = false;
    };
  }, [hasReference, drawing, pageNumber, turn]);
  const score = useMemo(() => {
    if (!hasReference || !segments || !pageSize) return null;
    const placed = planAutoMarkup({ register, texts, segments, page: pageNumber, pageSize, markups: [] }).added;
    return scoreAi(job.markups, placed, pageNumber);
  }, [hasReference, segments, pageSize, register, texts, pageNumber, job.markups]);
  if (!score) return null;
  return (
    <div className="border-b border-line px-4 py-3 text-xs" data-testid="ai-score">
      <p className="font-medium text-ink">
        Score against the engineer's markups: the AI found {score.matched} of {score.reference} ({percent(score.found)}), and {percent(score.right)} of what it would place is right.
      </p>
      {score.positionsChecked > 0 && (
        <p className="mt-0.5 text-muted">
          Valve positions agree on {score.positionsAgree} of {score.positionsChecked}.
        </p>
      )}
      <table className="mt-2 w-full text-left">
        <thead className="text-muted">
          <tr>
            <th className="font-normal">Item</th>
            <th className="text-right font-normal">Engineer</th>
            <th className="text-right font-normal">Found</th>
            <th className="text-right font-normal">Missed</th>
            <th className="text-right font-normal">Extra</th>
          </tr>
        </thead>
        <tbody className="tabular-nums text-ink">
          {score.rows.map((r) => (
            <tr key={r.type} data-score-type={r.type}>
              <td>{MARKUP_TYPE_LABELS[r.type]}</td>
              <td className="text-right">{r.reference}</td>
              <td className="text-right">{r.matched}</td>
              <td className={cx('text-right', r.missed > 0 && 'text-amber-600')}>{r.missed}</td>
              <td className={cx('text-right', r.extra > 0 && 'text-amber-600')}>{r.extra}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Group({ title, count, defaultOpen = true, children }: { title: string; count?: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left hover:bg-surface-2"
      >
        <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">{title}</span>
        {count !== undefined && <span className="text-[11px] font-semibold text-muted tabular-nums">{count}</span>}
        <ChevronDown size={14} className={cx('ml-auto text-muted transition-transform', open ? '' : '-rotate-90')} />
      </button>
      {open && <div className="pb-3">{children}</div>}
    </section>
  );
}

function LocateButton({ at, label, pageNumber }: { at: Point | null; label: string; pageNumber: number }) {
  const locatePoint = useStudio((s) => s.locatePoint);
  return (
    <IconButton
      aria-label={`Locate ${label}`}
      title={at ? `Show ${label} on the drawing` : 'Not found in the PDF text (scanned page or misread tag)'}
      disabled={!at}
      onClick={() => at && locatePoint(at, pageNumber, label)}
    >
      <Crosshair size={15} />
    </IconButton>
  );
}

function TagRows({ items, texts, pageNumber }: { items: { tag: string; kind?: string; detail?: string | null; chip?: string }[]; texts: DrawingText[]; pageNumber: number }) {
  if (!items.length) return <p className="px-4 text-xs text-muted">None read on this page.</p>;
  return (
    <ul>
      {items.map((item, i) => (
        <li key={`${item.tag}-${i}`} className="flex items-center gap-2 py-1 pr-2 pl-4 hover:bg-surface-2" data-tag={item.tag}>
          <span className="font-mono text-xs font-semibold text-ink">{item.tag}</span>
          {item.chip && (
            <span className="rounded bg-ink px-1 py-px text-[9px] font-bold tracking-wide text-surface uppercase" title="Normally closed">
              {item.chip}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-xs text-muted" title={[item.kind, item.detail].filter(Boolean).join(': ')}>
            {[item.kind, item.detail].filter(Boolean).join(': ')}
          </span>
          <LocateButton at={locateTag(item.tag, texts)} label={item.tag} pageNumber={pageNumber} />
        </li>
      ))}
    </ul>
  );
}

function RegisterView({
  job,
  register,
  texts,
  pageNumber,
  pageSize,
}: {
  job: Job;
  register: DrawingRegister;
  texts: DrawingText[];
  pageNumber: number;
  pageSize?: PageSize;
}) {
  const setTool = useStudio((s) => s.setTool);
  const locatePoint = useStudio((s) => s.locatePoint);
  const suggestions = useMemo(
    () => suggestionViews(register, texts, job.markups, pageNumber, pageSize),
    [register, texts, job.markups, pageNumber, pageSize],
  );
  const done = suggestions.filter((s) => s.done).length;
  const d = register.drawing;

  return (
    <div data-testid="register-view">
      {(d.number || d.title) && (
        <div className="border-b border-line px-4 py-3">
          <div className="font-mono text-sm font-semibold text-ink">
            {d.number ?? 'Drawing'}
            {d.revision && <span className="ml-2 text-xs font-normal text-muted">Rev {d.revision}</span>}
          </div>
          {d.title && <div className="mt-0.5 text-xs text-muted">{d.title}</div>}
          {d.client && <div className="text-xs text-muted">{d.client}</div>}
          <div className="mt-1.5 text-xs text-muted">{registerCount(register)} tagged items read</div>
        </div>
      )}

      {/* Only suggestions it can place: one with no tag found on the sheet is left for the engineer to place. */}
      <MarkUpForMe job={job} pageNumber={pageNumber} open={suggestions.filter((s) => !s.done && (s.at !== null || s.type === 'boundary')).length} />
      <AiScore job={job} pageNumber={pageNumber} register={register} texts={texts} pageSize={pageSize} />

      <Group title="Suggested test limits" count={suggestions.length}>
        {suggestions.length === 0 ? (
          <p className="px-4 text-xs text-muted">No suggestions for this page.</p>
        ) : (
          <>
            <p className="px-4 pb-2 text-xs text-muted">
              {done} of {suggestions.length} marked up. Place picks the tool and shows the spot; you click where the symbol goes.
            </p>
            <ul data-testid="suggestions">
              {suggestions.map((s, i) => (
                <li key={i} className={cx('flex gap-2.5 py-2 pr-2 pl-4', s.done && 'opacity-60')} data-suggestion={s.type}>
                  <span className="grid size-7 shrink-0 place-items-center rounded bg-sheet ring-1 ring-line">
                    <MarkupIcon type={s.type} className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ink">
                      {MARKUP_TYPE_LABELS[s.type]}
                      {s.nearTag && <span className="font-mono font-normal text-muted"> at {s.nearTag}</span>}
                    </div>
                    <div className="mt-0.5 text-xs leading-snug text-muted">{s.reason}</div>
                    {s.estimated && !s.done && (
                      <div className="mt-0.5 text-[11px] text-muted italic" title="The tag is not in the PDF text, so the spot comes from the AI reading the image">
                        Spot estimated from the image
                      </div>
                    )}
                  </div>
                  {s.done ? (
                    <span className="mt-0.5 flex h-7 shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 scada:text-[#00E87B]">
                      <Check size={13} />
                      Done
                    </span>
                  ) : (
                    <div className="flex shrink-0 items-start">
                      <LocateButton at={s.at} label={s.nearTag ?? MARKUP_TYPE_LABELS[s.type]} pageNumber={pageNumber} />
                      <IconButton
                        aria-label={`Place ${MARKUP_TYPE_LABELS[s.type]}${s.nearTag ? ` at ${s.nearTag}` : ''}`}
                        title="Pick the tool and show the spot"
                        onClick={() => {
                          setTool(s.type);
                          if (s.at) locatePoint(s.at, pageNumber, s.nearTag ?? MARKUP_TYPE_LABELS[s.type]);
                        }}
                      >
                        <MousePointerClick size={15} />
                      </IconButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Group>

      <DesignData job={job} register={register} />

      <Group title="Valves" count={register.valves.length}>
        <TagRows
          texts={texts}
          pageNumber={pageNumber}
          items={register.valves.map((v) => ({ tag: v.tag, kind: v.kind, detail: v.description, chip: v.normallyClosed ? 'NC' : undefined }))}
        />
      </Group>
      <Group title="Equipment" count={register.equipment.length} defaultOpen={false}>
        <TagRows texts={texts} pageNumber={pageNumber} items={register.equipment.map((e) => ({ tag: e.tag, kind: e.kind, detail: e.description }))} />
      </Group>
      <Group title="Instruments" count={register.instruments.length} defaultOpen={false}>
        <TagRows texts={texts} pageNumber={pageNumber} items={register.instruments.map((e) => ({ tag: e.tag, kind: e.kind, detail: e.description }))} />
      </Group>
      <Group title="Line numbers" count={register.lines.length} defaultOpen={false}>
        <TagRows
          texts={texts}
          pageNumber={pageNumber}
          items={register.lines.map((l) => ({ tag: l.tag, kind: [l.size, l.service].filter(Boolean).join(' ') || undefined }))}
        />
      </Group>

      {register.notes.length > 0 && (
        <Group title="Notes from the AI" count={register.notes.length} defaultOpen={false}>
          <ul className="list-disc space-y-1 pr-4 pl-8 text-xs text-ink">
            {register.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}

/** Design data from the drawing notes, compared with a test section and applied on request. */
function DesignData({ job, register }: { job: Job; register: DrawingRegister }) {
  const rules = useRules();
  const updateSection = useJobStore((s) => s.updateSection);
  const [sectionId, setSectionId] = useState(job.sections[0]?.id ?? '');
  const [applied, setApplied] = useState<string | null>(null);
  const { values, notes } = useMemo(() => designDataValues(register, job.code, rules), [register, job.code, rules]);
  const section = job.sections.find((s) => s.id === sectionId) ?? job.sections[0];
  const rows = SECTION_FIELDS.flatMap((f) => (values[f.key] ? [{ ...f, proposal: values[f.key]! }] : []));
  const differences = section ? rows.filter((r) => !sameValue(section[r.key], r.proposal.value)) : [];
  const code = register.designData.designCode;

  if (!rows.length && !code) return null;

  return (
    <Group title="Design data from the notes" count={rows.length}>
      <div className="space-y-2 px-4" data-testid="design-data">
        {section && (
          <label className="flex items-center gap-2 text-xs text-muted">
            Compare with
            <select
              value={section.id}
              onChange={(e) => {
                setSectionId(e.target.value);
                setApplied(null);
              }}
              aria-label="Section to compare"
              className="h-7 cursor-pointer rounded-md border border-line bg-surface px-1.5 font-mono text-xs text-ink"
            >
              {job.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <table className="w-full text-xs">
          <tbody>
            {code && (
              <tr className="border-b border-line">
                <td className="py-1.5 pr-2 text-muted">Design code</td>
                <td className="py-1.5 font-mono text-ink">{code}</td>
                <td className="py-1.5 text-right">{code.replace(/\s/g, '').includes(job.code.replace(/\s/g, '')) ? <Match /> : <Differs text={`Job: ${job.code}`} />}</td>
              </tr>
            )}
            {rows.map((r) => {
              const same = section ? sameValue(section[r.key], r.proposal.value) : false;
              return (
                <tr key={r.key} className="border-b border-line last:border-0" data-field={r.key}>
                  <td className="py-1.5 pr-2 text-muted">{r.label}</td>
                  <td className="py-1.5 font-mono text-ink" title={r.proposal.working ?? `As written: ${r.proposal.source}`}>
                    {fmtValue(r.proposal.value)} {r.unit}
                    {r.proposal.working && <span className="block font-sans text-[10px] text-muted">{r.proposal.source}</span>}
                  </td>
                  <td className="py-1.5 text-right">
                    {section && (same ? <Match /> : <Differs text={`${section.name}: ${fmtValue(section[r.key])}`} />)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {notes.map((n) => (
          <p key={n} className="flex gap-1.5 text-xs text-amber-800 scada:text-[#FFB020]">
            <CircleAlert size={13} className="mt-0.5 shrink-0" />
            {n}
          </p>
        ))}
        {section &&
          (applied ? (
            <p className="flex items-center gap-1.5 text-xs text-emerald-700 scada:text-[#00E87B]">
              <Check size={13} />
              {applied}
            </p>
          ) : differences.length === 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-emerald-700 scada:text-[#00E87B]" data-testid="design-data-match">
              <Check size={13} />
              {section.name} agrees with the drawing notes.
            </p>
          ) : (
            <Button
              size="sm"
              className="w-full"
              data-testid="apply-design-data"
              onClick={() => {
                const patch = Object.fromEntries(differences.map((r) => [r.key, r.proposal.value]));
                updateSection(job.id, section.id, patch);
                setApplied(`Updated ${differences.length} ${differences.length === 1 ? 'value' : 'values'} on ${section.name}. Calculations have rerun.`);
              }}
            >
              Use {differences.length} drawing {differences.length === 1 ? 'value' : 'values'} for {section.name}
            </Button>
          ))}
      </div>
    </Group>
  );
}

function Match() {
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 scada:text-[#00E87B]">
      <Check size={12} />
      Match
    </span>
  );
}

function Differs({ text }: { text: string }) {
  return <span className="text-[11px] font-medium whitespace-nowrap text-amber-800 scada:text-[#FFB020]">{text}</span>;
}
