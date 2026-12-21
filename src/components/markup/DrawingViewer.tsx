import { Term } from '@/components/help/Term';
import { MARKUP_TERM } from '@/help/glossary';
import { Check, LoaderCircle, Shapes, Trash, Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { calculateJob } from '@/calc';
import { useCoarsePointer } from '@/hooks/useMediaQuery';
import { bounds } from '@/markup/geometry';
import { houseStyle, scopeLegend } from '@/markup/houseStyle';
import { isDraftType } from '@/markup/ops';
import { pageTurn } from '@/markup/sheet';
import { cx } from '@/lib/cx';
import { fmtNumber } from '@/lib/format';
import { FITTING_KINDS, FITTING_LABELS, MARKUP_TYPE_LABELS } from '@/model/options';
import type { Job, MarkupType } from '@/model/types';
import { usePdfDocument, usePdfPage } from '@/pdf/usePdf';
import { useHousePractice, useRules } from '@/store/settingsStore';
import { Button, IconButton } from '../ui/Button';
import { deleteSelected, finishDraft } from './actions';
import { MarkupIcon, positionAbbrev } from './MarkupGlyph';
import { MarkupOverlay } from './MarkupOverlay';
import { PdfCanvas, ScadaPdfFilter } from './PdfCanvas';
import { useStudio } from './studioStore';
import { setMarkupTypes, toolDef } from './tools';

/** Space around the page inside the scroll area, px. Phones get less so the page fits larger. */
const PAD = 40;
const PAD_NARROW = 12;

/** Scroll area with the page centred, zoom anchored to the cursor, fit on load. */
export function DrawingViewer({ job }: { job: Job }) {
  const { doc, error } = usePdfDocument(job.drawing);
  const pageNumber = useStudio((s) => s.pageNumber);
  const turn = pageTurn(job.drawing, pageNumber);
  const { page, size, texts } = usePdfPage(doc, pageNumber, turn);
  const sheetKey = `${pageNumber}:${turn}`;
  const zoom = useStudio((s) => s.zoom);
  const fitNonce = useStudio((s) => s.fitNonce);
  const focus = useStudio((s) => s.focus);
  const locate = useStudio((s) => s.locate);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lastScroll = useRef({ left: 0, top: 0 });
  const prevZoom = useRef(zoom);
  const fittedFor = useRef(-1);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [renderedSheet, setRenderedSheet] = useState<string | null>(null);

  // Track the visible area.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewport({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ctrl or pinch and scroll zooms around the pointer.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      useStudio.getState().zoomBy(Math.exp(-e.deltaY * 0.002), { x: e.clientX - rect.left, y: e.clientY - rect.top });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pad = viewport.width > 0 && viewport.width < 640 ? PAD_NARROW : PAD;
  const pageW = (size?.width ?? 0) * zoom;
  const pageH = (size?.height ?? 0) * zoom;
  const contentW = Math.max(viewport.width, pageW + 2 * pad);
  const contentH = Math.max(viewport.height, pageH + 2 * pad);
  const offsetAt = (z: number) => ({
    x: (Math.max(viewport.width, (size?.width ?? 0) * z + 2 * pad) - (size?.width ?? 0) * z) / 2,
    y: (Math.max(viewport.height, (size?.height ?? 0) * z + 2 * pad) - (size?.height ?? 0) * z) / 2,
  });

  // Fit the whole page when the drawing loads or when asked.
  useLayoutEffect(() => {
    if (!size || viewport.width === 0 || fittedFor.current === fitNonce) return;
    fittedFor.current = fitNonce;
    const z = Math.min((viewport.width - 2 * pad) / size.width, (viewport.height - 2 * pad) / size.height);
    useStudio.getState().zoomTo(z);
  }, [size, viewport.width, viewport.height, fitNonce]);

  // Keep the point under the anchor (pointer, or the centre) fixed while zooming.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const prev = prevZoom.current;
    prevZoom.current = zoom;
    if (!el || !size || prev === zoom) return;
    const anchor = useStudio.getState().zoomAnchor ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    const before = offsetAt(prev);
    const after = offsetAt(zoom);
    const pageX = (lastScroll.current.left + anchor.x - before.x) / prev;
    const pageY = (lastScroll.current.top + anchor.y - before.y) / prev;
    el.scrollLeft = pageX * zoom + after.x - anchor.x;
    el.scrollTop = pageY * zoom + after.y - anchor.y;
    lastScroll.current = { left: el.scrollLeft, top: el.scrollTop };
    // offsetAt only depends on size and viewport, read at the same render.
  }, [zoom]);

  // Scroll a markup chosen from the list into view.
  useEffect(() => {
    const el = scrollRef.current;
    const m = focus && job.markups.find((x) => x.id === focus.id);
    if (!el || !m || !size || m.page !== pageNumber) return;
    const b = bounds(m.points);
    const off = offsetAt(zoom);
    el.scrollTo({
      left: off.x + ((b.minX + b.maxX) / 2) * zoom - el.clientWidth / 2,
      top: off.y + ((b.minY + b.maxY) / 2) * zoom - el.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [focus, size, pageNumber]);

  // Scroll to a spot asked for by the drawing register (Locate).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !locate || !size || locate.page !== pageNumber) return;
    const off = offsetAt(zoom);
    el.scrollTo({
      left: off.x + locate.point.x * zoom - el.clientWidth / 2,
      top: off.y + locate.point.y * zoom - el.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [locate, size, pageNumber]);

  const offset = offsetAt(zoom);
  const ready = renderedSheet === sheetKey;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 bg-viewer" data-tour="drawing">
        <div
          ref={scrollRef}
          data-testid="drawing-scroll"
          className="absolute inset-0 overflow-auto bg-[radial-gradient(rgb(0_0_0/0.07)_1px,transparent_1px)] bg-size-[18px_18px] scada:bg-[radial-gradient(rgb(0_232_123/0.06)_1px,transparent_1px)]"
          onScroll={(e) => {
            lastScroll.current = { left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
          }}
        >
          {page && size && (
            <div className="relative" style={{ width: contentW, height: contentH }}>
              <div
                data-testid="pdf-page"
                data-ready={ready ? 'true' : 'false'}
                className="absolute bg-sheet shadow-[0_10px_40px_rgb(0_0_0/0.22)] ring-1 ring-black/10"
                style={{ left: offset.x, top: offset.y, width: pageW, height: pageH }}
              >
                <PdfCanvas
                  key={sheetKey}
                  page={page}
                  zoom={zoom}
                  turn={turn}
                  comments={job.drawing?.showComments !== false}
                  onRendered={() => setRenderedSheet(sheetKey)}
                />
                <MarkupOverlay job={job} size={size} texts={texts} scrollRef={scrollRef} />
                {locate && locate.page === pageNumber && (
                  <LocatePulse key={locate.nonce} x={locate.point.x * zoom} y={locate.point.y * zoom} label={locate.label} />
                )}
              </div>
            </div>
          )}
        </div>

        {(!page || !ready) && !error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="flex items-center gap-2 rounded-lg bg-surface px-4 py-2.5 text-sm text-muted shadow-lg ring-1 ring-line">
              <LoaderCircle size={16} className="animate-spin" />
              Rendering drawing
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center p-8">
            <div className="max-w-md rounded-xl bg-surface p-6 text-center shadow-lg ring-1 ring-line">
              <h2 className="text-sm font-semibold text-ink">The drawing could not be opened</h2>
              <p className="mt-1 text-sm text-muted">{error}</p>
            </div>
          </div>
        )}

        <MarkupLegend job={job} />
        <DraftBar jobId={job.id} />
        <FittingBar />
        <SelectionBar job={job} />
        <ScadaPdfFilter />
      </div>
      <StatusBar />
    </div>
  );
}

/** Pulsing ring on a located tag, gone after a few seconds. */
function LocatePulse({ x, y, label }: { x: number; y: number; label: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <div className="pointer-events-none absolute z-20" style={{ left: x, top: y }} data-testid="locate-pulse" aria-hidden>
      <span className="absolute -top-8 -left-8 size-16 animate-ping rounded-full border-4 border-primary/70" />
      <span className="absolute -top-8 -left-8 size-16 rounded-full border-2 border-primary bg-primary/5" />
      <span className="absolute -top-3 left-10 rounded bg-primary px-1.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-primary-fg shadow-md">
        {label}
      </span>
    </div>
  );
}

const LEGEND_LABELS: Record<MarkupType, string> = {
  boundary: 'Boundary',
  purgeRoute: 'Purge route',
  scope: 'Scope',
  blind: 'Blind',
  vent: 'Vent',
  drain: 'Drain',
  fill: 'Fill point',
  valve: 'Valve',
  joint: 'Joint',
  gauge: 'Gauge',
  recorder: 'Recorder',
  callout: 'Note',
  newLine: 'New pipe',
  newMark: 'New mark',
  fitting: 'Fitting',
  dbb: 'DBB',
  tieIn: 'Tie-in',
  offSheet: 'Off-sheet',
  removal: 'Removal',
};

/** Small floating key to the markup symbols, with counts for this job. */
function MarkupLegend({ job }: { job: Job }) {
  const show = useStudio((s) => s.showLegend);
  const toggle = useStudio((s) => s.toggleLegend);
  const toolSet = useStudio((s) => s.toolSet);
  const counts = new Map<MarkupType, number>();
  for (const m of job.markups) counts.set(m.type, (counts.get(m.type) ?? 0) + 1);
  // The tools on show, then anything else already on the job.
  const shown = setMarkupTypes(toolSet);
  const legendTypes = [...shown, ...setMarkupTypes(toolSet === 'test' ? 'change' : 'test').filter((t) => !shown.includes(t) && counts.has(t))];
  // Each highlighted test pack with its colour and calculated test pressure, as the test pack prints it.
  const rules = useRules();
  const housePractice = useHousePractice();
  const scopes = useMemo(
    () => scopeLegend(job, job.markups, calculateJob(job, rules), houseStyle(job, housePractice)),
    [job, rules, housePractice],
  );

  if (!show) {
    return (
      <button
        type="button"
        onClick={toggle}
        className="absolute bottom-3 left-3 z-10 flex cursor-pointer items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-medium text-ink shadow-md ring-1 ring-line hover:bg-surface-2 max-md:hidden"
      >
        <Shapes size={14} />
        Legend
      </button>
    );
  }

  return (
    <div className="absolute top-3 left-3 z-10 w-60 rounded-lg bg-surface/95 shadow-lg ring-1 ring-line backdrop-blur md:top-auto md:bottom-3">
      <div className="flex items-center justify-between border-b border-line py-1.5 pr-1.5 pl-3">
        <span className="text-xs font-semibold text-ink">Legend</span>
        <button
          type="button"
          onClick={toggle}
          aria-label="Hide legend"
          className="grid size-6 cursor-pointer place-items-center rounded text-muted hover:bg-surface-2 hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 p-2.5">
        {legendTypes.map((type) => {
          const n = counts.get(type) ?? 0;
          return (
            <li key={type} className={cx('flex items-center gap-1.5 text-[11px]', n ? 'text-ink' : 'text-muted')}>
              <span className="grid size-6 shrink-0 place-items-center rounded bg-sheet ring-1 ring-line">
                <MarkupIcon type={type} className="size-5" />
              </span>
              <span className="truncate">{LEGEND_LABELS[type]}</span>
              <span className="ml-auto font-semibold tabular-nums">{n || ''}</span>
            </li>
          );
        })}
      </ul>
      {scopes.length > 0 && (
        <div className="border-t border-line px-2.5 py-2" data-testid="scope-legend">
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-muted uppercase">Test packs</div>
          <ul className="space-y-1">
            {scopes.map((s) => (
              <li key={s.sectionId ?? 'none'} className="flex items-center gap-1.5 text-[11px] text-ink">
                <span className="h-2.5 w-4 shrink-0 rounded-sm" style={{ background: s.colour, opacity: 0.75 }} />
                <span className="font-semibold">{s.name}</span>
                <span className="ml-auto text-muted tabular-nums">
                  {s.highPointBarg !== undefined ? `test ${fmtNumber(s.highPointBarg, 2)} barg` : 'not calculated'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The fitting the Fitting tool places: reducer, reducing tee, cap, crossing or cut point. */
function FittingBar() {
  const tool = useStudio((s) => s.tool);
  const kind = useStudio((s) => s.fittingKind);
  const setKind = useStudio((s) => s.setFittingKind);
  if (tool !== 'fitting') return null;
  return (
    <div
      role="radiogroup"
      aria-label="Fitting to place"
      data-testid="fitting-bar"
      className="absolute left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-xl bg-surface p-1 shadow-lg ring-1 ring-line max-md:bottom-3 md:top-3"
    >
      {FITTING_KINDS.map((k) => {
        const active = k === kind;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setKind(k)}
            className={cx(
              'flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium whitespace-nowrap transition-colors',
              active ? 'bg-primary/10 text-primary ring-1 ring-primary/50' : 'text-ink hover:bg-surface-2',
            )}
          >
            <MarkupIcon type="fitting" fitting={k} className="size-5" />
            {FITTING_LABELS[k]}
          </button>
        );
      })}
    </div>
  );
}

/** Finish, step back or cancel a boundary or purge route being drawn. Needed on touch, where there is no double-click or Enter. */
function DraftBar({ jobId }: { jobId: string }) {
  const tool = useStudio((s) => s.tool);
  const draft = useStudio((s) => s.draft);
  const setDraft = useStudio((s) => s.setDraft);
  if (!draft.length || !isDraftType(tool)) return null;
  return (
    <div
      data-testid="draft-bar"
      className="absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-surface p-1 pl-3 text-xs shadow-lg ring-1 ring-line max-md:bottom-3 md:top-3"
    >
      <span className="mr-1 whitespace-nowrap text-muted tabular-nums">
        {draft.length} {draft.length === 1 ? 'point' : 'points'}
      </span>
      <IconButton aria-label="Remove last point" title="Remove last point" onClick={() => setDraft(draft.slice(0, -1))}>
        <Undo2 size={15} />
      </IconButton>
      <Button size="sm" variant="ghost" onClick={() => setDraft([])}>
        Cancel
      </Button>
      <Button size="sm" variant="primary" disabled={draft.length < 2} onClick={() => finishDraft(jobId)}>
        <Check size={14} />
        Finish
      </Button>
    </div>
  );
}

/** Phones only: the selected markup, with edit and delete, while the panel sheet is closed. */
function SelectionBar({ job }: { job: Job }) {
  const selectedId = useStudio((s) => s.selectedId);
  const sheetOpen = useStudio((s) => s.sheetOpen);
  const drafting = useStudio((s) => s.draft.length > 0);
  const select = useStudio((s) => s.select);
  const markup = job.markups.find((m) => m.id === selectedId);
  if (!markup || sheetOpen || drafting) return null;
  const open = () => {
    const studio = useStudio.getState();
    studio.setPanel('properties');
    studio.setSheetOpen(true);
  };
  return (
    <div
      data-testid="selection-bar"
      className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-1.5 rounded-xl bg-surface p-1.5 pl-2 shadow-lg ring-1 ring-line md:hidden"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sheet ring-1 ring-line">
        <MarkupIcon type={markup.type} className="size-7" />
      </span>
      <button type="button" onClick={open} className="min-w-0 flex-1 cursor-pointer px-1 text-left">
        <span className="block truncate text-[10px] font-semibold tracking-wider text-muted uppercase">
          {MARKUP_TYPE_LABELS[markup.type]}
          {markup.aiDraft && <span className="text-ai-draft"> · AI draft</span>}
        </span>
        <span className="block truncate font-mono text-sm font-semibold text-ink">
          {markup.tag}
          {markup.type === 'valve' && (
            <span className="ml-1.5 font-sans text-xs font-normal text-muted">{positionAbbrev(markup.valvePosition)}</span>
          )}
        </span>
      </button>
      <Button size="sm" onClick={open}>
        Edit
      </Button>
      <IconButton variant="danger" aria-label={`Delete ${markup.tag}`} onClick={() => deleteSelected(job.id)}>
        <Trash size={15} />
      </IconButton>
      <IconButton aria-label="Clear selection" onClick={() => select(null)}>
        <X size={15} />
      </IconButton>
    </div>
  );
}

/** What the current tool does, pointer position in points, and zoom. */
function StatusBar() {
  const tool = useStudio((s) => s.tool);
  const toolSet = useStudio((s) => s.toolSet);
  const cursor = useStudio((s) => s.cursor);
  const zoom = useStudio((s) => s.zoom);
  const draftLength = useStudio((s) => s.draft.length);
  const spaceHeld = useStudio((s) => s.spaceHeld);
  const touch = useCoarsePointer();
  const points = `${draftLength} ${draftLength === 1 ? 'point' : 'points'} placed.`;

  const hint = spaceHeld
    ? 'Release Space to go back to the tool.'
    : draftLength && tool === 'callout'
      ? touch
        ? 'Now tap where the note goes.'
        : 'Now click where the note goes. Esc cancels.'
      : draftLength && tool === 'removal'
      ? touch
        ? 'Now tap the opposite corner.'
        : 'Now click the opposite corner. Esc cancels.'
      : draftLength
      ? touch
        ? `${points} Keep tapping, then tap Finish.`
        : `${points} Keep clicking, then double-click or Enter to finish. Esc cancels.`
      : touch
        ? toolDef(tool, toolSet).touchHint
        : toolDef(tool, toolSet).hint;

  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-4 border-t border-line bg-surface px-3 text-xs leading-snug text-muted sm:h-8 sm:px-4">
      {/* Two lines on phones so the hint is not cut short; the bar keeps one height so the drawing does not jump. */}
      <span className="line-clamp-2 min-w-0 sm:line-clamp-1">
        <span className="font-semibold text-ink">
          {tool === 'select' || tool === 'pan' ? toolDef(tool).label : <Term id={MARKUP_TERM[tool]}>{toolDef(tool).label}</Term>}:
        </span>{' '}
        {hint}
      </span>
      <span className="shrink-0 whitespace-nowrap font-mono tabular-nums">
        {cursor && <span className="max-sm:hidden">{`x ${cursor.x.toFixed(1)}  y ${cursor.y.toFixed(1)} pt  ·  `}</span>}
        {Math.round(zoom * 100)}%
      </span>
    </div>
  );
}
