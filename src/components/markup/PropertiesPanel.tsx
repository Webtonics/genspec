import { GLOSSARY_BY_ID, MARKUP_TERM } from '@/help/glossary';
import { useHelp } from '@/help/helpStore';
import { Check, CircleAlert, CircleCheck, FileText, MessageSquarePlus, MessageSquareText, RotateCw, Sparkles, Trash, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { cx } from '@/lib/cx';
import { plural } from '@/lib/format';
import { ISOLATION_TYPES, groupByType, isDesignChangeType, isPolylineType, isRotatable, isolatedTieIn, rotationPeriod } from '@/markup/ops';
import { SYMBOL_SCALES, symbolScale } from '@/markup/sheet';
import { SHEET_CHECK_TONES, checkOffSheet } from '@/markup/crossSheet';
import { jobLineupNumbers, lineupFrozen } from '@/markup/lineup';
import { removalBox } from '@/markup/symbols';
import { FITTING_KINDS, FITTING_LABELS, MARKUP_TYPE_LABELS, TIE_IN_TYPES, TIE_IN_TYPE_LABELS, VALVE_POSITION_LABELS } from '@/model/options';
import type { FittingKind, Job, Markup, MarkupType, TieInType, ValvePosition } from '@/model/types';
import { houseCallout } from '@/rules/housePractice';
import { useJobListFields } from '@/store/listStore';
import { useHousePractice } from '@/store/settingsStore';
import { Button, IconButton } from '../ui/Button';
import { TONE_CLASSES } from '../ui/tone';
import { addCalloutFor, clearAllMarkups, deleteSelected, rotateSelected, sectionForNewMarkups, setSymbolScale, updateSelected } from './actions';
import { type ImportSummary, commentCount, importComments, setShowComments } from './importActions';
import { acceptDraft } from './aiActions';
import { MarkupIcon, positionAbbrev } from './MarkupGlyph';
import { useStudio } from './studioStore';
import { TOOLS } from './tools';
import { useDrawingUpload } from './useDrawingUpload';

const fieldLabel = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted';
const control =
  'w-full rounded-md border border-line bg-surface px-2.5 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-primary focus:ring-2 focus:ring-primary/20';

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div>
      <label className={fieldLabel} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
    </div>
  );
}

const SECTION_SELECT_ID = 'new-markup-section';

/** Redline items that can be tested with a section: new lines (see Job setup) and what sits on them. */
const SECTIONED_CHANGE_TYPES: readonly MarkupType[] = ['newLine', 'newMark', 'tieIn', 'dbb'];

function NewMarkupSection({ job }: { job: Job }) {
  const choice = useStudio((s) => s.newSectionId);
  const setNewSection = useStudio((s) => s.setNewSection);
  return (
    <div className="border-b border-line px-4 py-3">
      <Field label="New markups go to" htmlFor={SECTION_SELECT_ID}>
        <select
          id={SECTION_SELECT_ID}
          value={sectionForNewMarkups(job, choice) ?? ''}
          onChange={(e) => setNewSection(e.target.value || null)}
          className={cx(control, 'h-8 cursor-pointer')}
        >
          {job.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="">Unassigned</option>
        </select>
      </Field>
    </div>
  );
}

/** Text field that commits on blur or Enter, so one edit is one undo step. */
function CommitInput({
  id,
  value,
  onCommit,
  multiline,
  placeholder,
  className,
  autoFocus,
}: {
  id: string;
  value: string;
  onCommit: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  // Focus after the click that opened the field has finished: that click's own focus
  // change (onto the drawing) would otherwise take it straight back.
  useEffect(() => {
    if (!autoFocus) return;
    const timer = window.setTimeout(() => document.getElementById(id)?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [autoFocus, id]);
  const commit = () => text !== value && onCommit(text);
  const props = {
    id,
    value: text,
    placeholder,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        setText(value);
        e.currentTarget.blur();
      }
      if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
        e.preventDefault();
        e.currentTarget.blur();
      }
    },
  };
  return multiline ? (
    <textarea {...props} rows={3} className={cx(control, 'resize-y py-2 leading-snug', className)} />
  ) : (
    <input {...props} className={cx(control, 'h-9', className)} />
  );
}

const POSITION_ORDER: ValvePosition[] = ['open', 'closed', 'locked open', 'locked closed'];

/** Labels for a markup's size fields, or null when it has none. Second label null: one size only. */
function sizeLabels(m: Markup): [string, string | null] | null {
  switch (m.type) {
    case 'newLine':
    case 'newMark':
    case 'tieIn':
      return ['Size (in)', null];
    case 'dbb':
      return ['Valve size (in)', 'Bleed size (in)'];
    case 'valve':
      // Existing valves are marked for the line-up only; a new valve needs its size.
      return m.isNew || m.size ? ['Valve size (in)', null] : null;
    case 'fitting': {
      const kind = m.fitting ?? 'reducer';
      if (kind === 'reducer') return ['Large end (in)', 'Small end (in)'];
      if (kind === 'reducingTee') return ['Run (in)', 'Branch (in)'];
      return ['Size (in)', null];
    }
    default:
      return null;
  }
}

function SizeFields({ job, markup }: { job: Job; markup: Markup }) {
  const labels = sizeLabels(markup);
  if (!labels) return null;
  const [first, second] = labels;
  return (
    <div className={cx('grid gap-3', second && 'grid-cols-2')}>
      <Field label={first} htmlFor="markup-size">
        <CommitInput id="markup-size" value={markup.size ?? ''} placeholder="e.g. 16" onCommit={(size) => updateSelected(job.id, { size })} />
      </Field>
      {second && (
        <Field label={second} htmlFor="markup-size2">
          <CommitInput
            id="markup-size2"
            value={markup.size2 ?? ''}
            placeholder={markup.type === 'dbb' ? 'e.g. 1' : 'e.g. 12'}
            onCommit={(size2) => updateSelected(job.id, { size2 })}
          />
        </Field>
      )}
    </div>
  );
}

/** Where an off-sheet connector leads, the line it carries, and whether the other end is there. */
function OffSheetFields({ job, markup }: { job: Job; markup: Markup }) {
  const focusMarkup = useStudio((s) => s.focusMarkup);
  const pageCount = job.drawing?.pageCount ?? 1;
  const check = checkOffSheet(job.markups, markup, pageCount);
  const tone = SHEET_CHECK_TONES[check.status];
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter((p) => p !== markup.page);
  const partner = check.partner;
  return (
    <>
      {pageCount > 1 && (
        <Field label="Continues on" htmlFor="markup-to-page">
          <select
            id="markup-to-page"
            value={markup.toPage ?? ''}
            onChange={(e) => updateSelected(job.id, { toPage: Number(e.target.value) || undefined })}
            className={cx(control, 'h-9 cursor-pointer')}
          >
            <option value="">Another drawing</option>
            {pages.map((p) => (
              <option key={p} value={p}>
                Page {p} of this drawing
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={pageCount === 1 ? 'Continues on' : markup.toPage ? 'Drawing no. (optional)' : 'Drawing no.'} htmlFor="markup-text">
        <CommitInput
          id="markup-text"
          autoFocus={!markup.text && !markup.toPage}
          value={markup.text ?? ''}
          placeholder="e.g. DEC-EXP-PID-2002"
          onCommit={(text) => updateSelected(job.id, { text })}
        />
        <p className="mt-1.5 text-xs text-muted">
          {markup.toPage
            ? `Printed by the arrow. Left empty, "Sheet ${markup.toPage}" is printed.`
            : 'The drawing the line continues on, printed by the arrow.'}
        </p>
      </Field>
      <Field label="Line no." htmlFor="markup-line">
        <CommitInput
          id="markup-line"
          value={markup.line ?? ''}
          placeholder={'e.g. 16"-SW-4808-03'}
          onCommit={(line) => updateSelected(job.id, { line })}
          className="font-mono"
        />
        <p className="mt-1.5 text-xs text-muted">The line it carries, printed under the arrow. Both ends should name the same line.</p>
      </Field>
      <div
        data-testid="sheet-check"
        data-status={check.status}
        className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-xs ring-1 ring-inset', TONE_CLASSES[tone])}
      >
        {tone === 'green' ? <CircleCheck size={14} className="mt-px shrink-0" /> : <CircleAlert size={14} className="mt-px shrink-0" />}
        <span className="min-w-0 flex-1 leading-relaxed">{check.label}</span>
        {partner && (
          <button
            type="button"
            className="shrink-0 cursor-pointer font-semibold underline-offset-2 hover:underline"
            onClick={() => focusMarkup(partner.id, partner.page)}
          >
            Show
          </button>
        )}
      </div>
    </>
  );
}

/** The tie-in a valve, blind or double block and bleed isolates, for the isolation list. */
function IsolatesField({ job, markup }: { job: Job; markup: Markup }) {
  const tieIns = job.markups.filter((m) => m.type === 'tieIn');
  if (!ISOLATION_TYPES.includes(markup.type) || tieIns.length === 0) return null;
  const isDbb = markup.type === 'dbb';
  const nearest = isDbb ? isolatedTieIn(job.markups, { ...markup, isolates: undefined }) : undefined;
  return (
    <Field label="Isolates tie-in" htmlFor="markup-isolates">
      <select
        id="markup-isolates"
        value={markup.isolates ?? ''}
        onChange={(e) => updateSelected(job.id, { isolates: e.target.value || undefined })}
        className={cx(control, 'h-9 cursor-pointer')}
      >
        <option value="">{isDbb ? (nearest ? `Nearest (${nearest.tag})` : 'Nearest (none on this sheet)') : 'None'}</option>
        {tieIns.map((t) => (
          <option key={t.id} value={t.id}>
            {t.tag}
            {t.page !== markup.page ? ` (page ${t.page})` : ''}
          </option>
        ))}
      </select>
      <p className="mt-1.5 text-xs text-muted">
        {isDbb
          ? 'A double block and bleed is always on the isolation list, against the nearest tie-in on its sheet unless you choose one.'
          : 'Puts it on the isolation list for that tie-in.'}
      </p>
    </Field>
  );
}

/** The note this point gets the house way ("Install a spade SP3"), added in one click. */
function HouseCalloutField({ job, markup }: { job: Job; markup: Markup }) {
  const hp = useHousePractice();
  const fields = useJobListFields(job.id);
  const text = houseCallout(hp, markup, { medium: job.medium, blindType: fields[markup.id]?.blindType });
  if (!text) return null;
  const onDrawing = job.markups.some((m) => m.type === 'callout' && m.page === markup.page && m.text?.trim() === text);
  return (
    <Field label="House callout">
      <p className="text-xs text-ink" data-testid="house-callout">
        {text}
      </p>
      <Button size="sm" className="mt-1.5" disabled={onDrawing} onClick={() => addCalloutFor(job.id, markup.id, text)}>
        <MessageSquarePlus size={13} />
        {onDrawing ? 'On the drawing' : 'Add house callout'}
      </Button>
    </Field>
  );
}

/** A valve's line-up number: automatic until typed, frozen when the pack is approved. */
function LineupField({ job, markup }: { job: Job; markup: Markup }) {
  const hp = useHousePractice();
  const auto = jobLineupNumbers(job, { prefix: hp.lineupPrefix, lateSuffix: hp.lateSuffix }).get(markup.id) ?? '';
  const frozen = lineupFrozen(job);
  const fixed = Boolean(markup.lineupNo);
  return (
    <Field label="Line-up no." htmlFor="markup-lineup">
      <CommitInput
        id="markup-lineup"
        value={markup.lineupNo ?? auto}
        onCommit={(lineupNo) => updateSelected(job.id, { lineupNo: lineupNo === auto && !fixed ? undefined : lineupNo })}
        className="font-mono"
      />
      <p className="mt-1.5 text-xs text-muted" data-testid="lineup-hint">
        {fixed && frozen
          ? 'Frozen with the approved pack, so the issued line-up still reads true.'
          : fixed
            ? 'Typed number, kept when others renumber.'
            : frozen
              ? 'Added after the pack was approved, so it takes the nearest valve number with a letter.'
              : 'Numbered in placement order across every sheet. Frozen when the pack is approved.'}
      </p>
    </Field>
  );
}

function MarkupProperties({ job, markup }: { job: Job; markup: Markup }) {
  const select = useStudio((s) => s.select);
  const isLine = isPolylineType(markup.type);
  const isCallout = markup.type === 'callout';
  const isRemoval = markup.type === 'removal';
  const hasValves = markup.type === 'valve' || markup.type === 'dbb';
  const p = markup.points[0];
  const removal = isRemoval ? removalBox(markup.points) : null;
  const period = rotationPeriod(markup);

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-sheet ring-1 ring-line">
          <MarkupIcon type={markup.type} fitting={markup.fitting} className="size-9" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{MARKUP_TYPE_LABELS[markup.type]}</div>
          <div className="truncate font-mono text-lg font-semibold text-ink" data-testid="selected-tag">
            {markup.tag}
          </div>
        </div>
        <IconButton aria-label="Close properties" onClick={() => select(null)}>
          <X size={16} />
        </IconButton>
      </div>
      <MarkupMeaning type={markup.type} />

      {markup.aiDraft && (
        <div className="rounded-lg border border-dashed border-ai-draft bg-ai-draft/5 p-3" data-testid="draft-banner">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ai-draft">
            <Sparkles size={13} />
            AI draft
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink">
            Placed by Mark up for me. Drag it onto the right spot and check the tag and details, then accept it.
          </p>
          {markup.notes && <p className="mt-1 text-xs leading-relaxed text-muted">AI reason: {markup.notes}</p>}
          <Button size="sm" variant="primary" className="mt-2 w-full" onClick={() => acceptDraft(job.id, markup.id)} data-testid="accept-draft">
            <Check size={13} />
            Accept
          </Button>
        </div>
      )}
      {markup.imported && (
        <p className="flex items-center gap-1.5 text-xs text-muted" data-testid="imported-note">
          <MessageSquareText size={13} className="shrink-0" />
          Imported from the comments on the drawing. The AI is scored against it.
        </p>
      )}

      {isCallout && (
        <Field label="Note on the drawing" htmlFor="markup-text">
          <CommitInput
            id="markup-text"
            multiline
            autoFocus={!markup.text}
            value={markup.text ?? ''}
            placeholder={'e.g. 30" isolation valves with DBB arrangement and 1" drain'}
            onCommit={(text) => updateSelected(job.id, { text })}
          />
          <p className="mt-1.5 text-xs text-muted">Enter saves, Shift+Enter starts a new line. An empty note is not printed.</p>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={Boolean(markup.highlight)}
              onChange={(e) => updateSelected(job.id, { highlight: e.target.checked })}
              className="size-4 cursor-pointer accent-primary"
            />
            Highlight (yellow box), for an item that needs attention
          </label>
        </Field>
      )}

      {markup.type === 'fitting' && (
        <Field label="Fitting" htmlFor="markup-fitting">
          <select
            id="markup-fitting"
            value={markup.fitting ?? 'reducer'}
            onChange={(e) => updateSelected(job.id, { fitting: e.target.value as FittingKind })}
            className={cx(control, 'h-9 cursor-pointer')}
          >
            {FITTING_KINDS.map((k) => (
              <option key={k} value={k}>
                {FITTING_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>
      )}

      {markup.type === 'offSheet' && <OffSheetFields job={job} markup={markup} />}

      {markup.type === 'valve' && (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={Boolean(markup.isNew)}
            onChange={(e) => updateSelected(job.id, { isNew: e.target.checked })}
            className="size-4 cursor-pointer accent-primary"
          />
          New valve, part of the design change
        </label>
      )}

      <SizeFields job={job} markup={markup} />

      {markup.type === 'tieIn' && (
        <Field label="Tie-in type" htmlFor="markup-tie-in-type">
          <select
            id="markup-tie-in-type"
            value={markup.tieInType ?? ''}
            onChange={(e) => updateSelected(job.id, { tieInType: (e.target.value || undefined) as TieInType | undefined })}
            className={cx(control, 'h-9 cursor-pointer')}
          >
            <option value="">Not set</option>
            {TIE_IN_TYPES.map((t) => (
              <option key={t} value={t}>
                {TIE_IN_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label={markup.type === 'newLine' ? 'Line number' : 'Tag'} htmlFor="markup-tag">
        <CommitInput id="markup-tag" value={markup.tag} onCommit={(tag) => updateSelected(job.id, { tag })} className="font-mono" />
        <p className="mt-1.5 text-xs text-muted">
          {markup.tagLocked ? (
            <>
              Fixed tag, kept when others renumber.{' '}
              <button type="button" className="cursor-pointer font-medium text-primary hover:underline" onClick={() => updateSelected(job.id, { tag: '' })}>
                Use auto tag
              </button>
            </>
          ) : markup.type === 'newLine' ? (
            'Type the line number, e.g. 12"-EXP-002. Until then it is numbered NL-1, NL-2...'
          ) : (
            'Auto tag. Renumbers when markups of this type are deleted.'
          )}
        </p>
      </Field>

      {hasValves && <LineupField job={job} markup={markup} />}
      <HouseCalloutField job={job} markup={markup} />

      {hasValves && (
        <Field label={markup.type === 'dbb' ? 'Block valves' : 'Valve position'}>
          <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Valve position">
            {POSITION_ORDER.map((pos) => {
              const active = (markup.valvePosition ?? 'closed') === pos;
              return (
                <button
                  key={pos}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => updateSelected(job.id, { valvePosition: pos })}
                  className={cx(
                    'h-8 cursor-pointer rounded-md border text-xs font-medium transition-colors',
                    active ? 'border-primary bg-primary/10 text-primary' : 'border-line text-ink hover:bg-surface-2',
                  )}
                >
                  {VALVE_POSITION_LABELS[pos]}
                </button>
              );
            })}
          </div>
          {markup.positionUnmarked && (
            <p className="mt-1.5 text-xs text-amber-700" data-testid="position-unmarked">
              Open or closed was not marked on the engineer's drawing, so it is set closed. Pick the right position to clear this.
            </p>
          )}
          <p className="mt-1.5 text-xs text-muted">
            {markup.type === 'dbb'
              ? 'Both block valves. The bleed shows open while they are closed, to prove the isolation.'
              : 'With the Valve tool, click a marked valve to toggle open or closed.'}
          </p>
        </Field>
      )}

      <IsolatesField job={job} markup={markup} />

      {!isCallout && (!isDesignChangeType(markup.type) || SECTIONED_CHANGE_TYPES.includes(markup.type)) && (
        <Field label="Test section" htmlFor="markup-section">
          <select
            id="markup-section"
            value={markup.sectionId ?? ''}
            onChange={(e) => updateSelected(job.id, { sectionId: e.target.value || undefined })}
            className={cx(control, 'h-9 cursor-pointer')}
          >
            <option value="">Unassigned</option>
            {job.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      {!isCallout && (
        <Field label="Notes" htmlFor="markup-notes">
          <CommitInput
            id="markup-notes"
            multiline
            value={markup.notes ?? ''}
            placeholder={isRemoval ? 'e.g. Existing 16" line and its supports' : 'e.g. 600# spectacle blind, confirm rating'}
            onCommit={(notes) => updateSelected(job.id, { notes })}
          />
        </Field>
      )}

      {isRotatable(markup.type) && (
        <Field label="Orientation">
          <div className="flex items-center gap-3">
            <Button size="sm" onClick={() => rotateSelected(job.id)}>
              <RotateCw size={14} />
              Rotate 90°
            </Button>
            <span className="text-xs text-muted">
              {period === 180 ? (markup.rotation ? 'On a vertical line' : 'On a horizontal line') : `Turned ${markup.rotation ?? 0}° clockwise`} (R)
            </span>
          </div>
        </Field>
      )}

      <Field label="Position">
        <p className="font-mono text-xs text-muted">
          {isLine
            ? `${markup.points.length} points, page ${markup.page}`
            : removal
              ? `Page ${markup.page}, box ${removal.width.toFixed(0)} x ${removal.height.toFixed(0)} pt`
              : `Page ${markup.page}, ${isCallout ? 'arrow at ' : ''}x ${p.x.toFixed(1)} pt, y ${p.y.toFixed(1)} pt`}
        </p>
        {markup.rev && (
          <p className="mt-1 text-xs text-muted" data-testid="markup-rev">
            Added in revision {markup.rev}
            {markup.rev === job.revision ? ', so it is clouded with a triangle until the next revision.' : ', marked with its triangle.'}
          </p>
        )}
        {isCallout && <p className="mt-1 text-xs text-muted">Drag the note to move it with its arrow, or drag a square handle to move one end.</p>}
        {isRemoval && <p className="mt-1 text-xs text-muted">Drag the box to move it, or drag a corner handle to resize it.</p>}
      </Field>

      <Button variant="danger" className="w-full border border-line" onClick={() => deleteSelected(job.id)}>
        <Trash size={14} />
        Delete markup
      </Button>
    </div>
  );
}

const LIST_ORDER = TOOLS.map((t) => t.tool).filter((t): t is MarkupType => t !== 'select' && t !== 'pan');

function MarkupList({ job }: { job: Job }) {
  const focusMarkup = useStudio((s) => s.focusMarkup);
  const groups = groupByType(job.markups);

  return (
    <div className="p-4">
      <p className="rounded-lg bg-surface-2 px-3 py-2.5 text-xs leading-relaxed text-muted">
        Pick a tool and place it on the drawing. Select a markup to edit its tag, section and notes. The lists and test
        pack update as you go.
      </p>

      {job.markups.length === 0 ? (
        <p className="mt-6 text-center text-sm text-muted">No markups yet.</p>
      ) : (
        <div className="mt-5 space-y-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Markups</h3>
            <span className="text-xs text-muted" data-testid="markup-count">
              {job.markups.length} placed
            </span>
          </div>
          {LIST_ORDER.map((type) => {
            const items = groups.get(type);
            if (!items) return null;
            return (
              <section key={type}>
                <div className="mb-1.5 flex items-center gap-2">
                  <MarkupIcon type={type} className="size-5" />
                  <span className="text-xs font-semibold text-ink">{MARKUP_TYPE_LABELS[type]}</span>
                  <span className="ml-auto text-xs text-muted tabular-nums">{items.length}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => focusMarkup(m.id, m.page)}
                      title={m.aiDraft ? 'AI draft, not yet accepted' : undefined}
                      className={cx(
                        'cursor-pointer rounded-md border bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-ink transition-colors hover:border-primary hover:text-primary',
                        m.aiDraft ? 'border-dashed border-ai-draft' : 'border-line',
                      )}
                    >
                      {m.aiDraft && <span className="mr-1 font-sans text-[9px] font-bold text-ai-draft">AI</span>}
                      {m.tag}
                      {m.type === 'fitting' && <span className="ml-1 font-sans font-normal text-muted">{FITTING_LABELS[m.fitting ?? 'reducer']}</span>}
                      {(m.type === 'valve' || m.type === 'dbb') && (
                        <span className="ml-1 font-sans font-normal text-muted">{positionAbbrev(m.valvePosition)}</span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
          <Button
            variant="danger"
            size="sm"
            onClick={() => window.confirm('Remove every markup from this drawing? You can undo this.') && clearAllMarkups(job.id)}
          >
            <Trash size={13} />
            Clear all markups
          </Button>
        </div>
      )}
    </div>
  );
}

function DrawingInfo({ job }: { job: Job }) {
  const upload = useDrawingUpload(job.id);
  if (!job.drawing) return null;
  const scale = symbolScale(job.drawing);
  return (
    <div className="border-t border-line px-4 py-3">
      <div className="flex items-center gap-2.5">
        <FileText size={16} className="shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-ink" title={job.drawing.fileName}>
            {job.drawing.fileName}
          </div>
          <div className="text-[11px] text-muted">
            {job.drawing.pageCount} {job.drawing.pageCount === 1 ? 'page' : 'pages'}, original kept unaltered
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={upload.open} disabled={upload.busy}>
          Replace
        </Button>
      </div>
      {upload.error && <p className="mt-2 text-xs text-red-600">{upload.error}</p>}
      {upload.input}
      <div className="mt-2.5 flex items-center gap-2">
        <label htmlFor="symbol-scale" className="shrink-0 text-[11px] text-muted">
          Symbol size
        </label>
        <select
          id="symbol-scale"
          value={scale}
          onChange={(e) => setSymbolScale(job.id, Number(e.target.value))}
          title="Smaller symbols and labels suit dense drawings. Applies on screen and in the test pack."
          className={cx(control, 'h-7 min-w-0 flex-1 cursor-pointer px-1.5 text-xs')}
        >
          {SYMBOL_SCALES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <DrawingComments job={job} />
    </div>
  );
}

const reasonCounts = (skipped: ImportSummary['skipped']) => {
  const by = new Map<string, number>();
  for (const s of skipped) by.set(s.reason, (by.get(s.reason) ?? 0) + 1);
  return [...by].map(([reason, n]) => `${reason} (${n})`).join('; ');
};

/**
 * The engineer's own comments on the drawing (Acrobat, Bluebeam): import them as markups
 * by the house conventions, and show or hide the originals.
 */
function DrawingComments({ job }: { job: Job }) {
  const drawing = job.drawing;
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportSummary | { error: string } | null>(null);
  useEffect(() => {
    if (!drawing) return;
    let live = true;
    commentCount(drawing)
      .then((n) => live && setCount(n))
      .catch(() => live && setCount(0));
    return () => {
      live = false;
    };
  }, [drawing]);
  const imported = job.markups.filter((m) => m.imported).length;
  if (!drawing || (!count && !imported)) return null;

  const run = async () => {
    if (imported && !window.confirm(`Import again? This replaces the ${plural(imported, 'imported markup')}. Ctrl+Z brings them back.`)) return;
    setBusy(true);
    setResult(null);
    try {
      setResult((await importComments(job.id)) ?? { error: 'This job has no drawing.' });
    } catch {
      setResult({ error: 'The comments could not be read from this PDF.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="drawing-comments">
      <p className="text-[11px] text-muted">
        {plural(count ?? 0, 'comment')} on this drawing (Acrobat or Bluebeam)
        {imported > 0 && `, ${plural(imported, 'markup')} imported from them`}.
      </p>
      <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={run} disabled={busy || !count} data-testid="import-comments">
        {busy ? 'Importing...' : imported ? 'Import comments again' : 'Import comments as markups'}
      </Button>
      {result && 'error' in result && <p className="mt-2 text-xs text-red-600">{result.error}</p>}
      {result && !('error' in result) && (
        <div className="mt-2 text-xs" data-testid="import-summary">
          <p className="font-medium text-ink">
            Imported {plural(result.added, 'markup')}
            {result.added > 0 &&
              `: ${Object.entries(result.byType)
                .map(([type, n]) => `${MARKUP_TYPE_LABELS[type as MarkupType]} ${n}`)
                .join(', ')}`}
            .
          </p>
          {result.unmarkedValves > 0 && (
            <p className="mt-0.5 text-amber-700" data-testid="unmarked-valves">
              {plural(result.unmarkedValves, 'valve')} had no green or red fill on the drawing, so {result.unmarkedValves === 1 ? 'it is set closed. Check it.' : 'they are set closed. Check each one.'}
            </p>
          )}
          {result.replaced > 0 && <p className="mt-0.5 text-muted">Replaced {plural(result.replaced, 'earlier imported markup')}.</p>}
          {result.skipped.length > 0 && (
            <p className="mt-0.5 text-muted">
              Not imported: {reasonCounts(result.skipped)}.
            </p>
          )}
        </div>
      )}
      <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-ink">
        <input
          type="checkbox"
          checked={drawing.showComments !== false}
          onChange={(e) => setShowComments(job.id, e.target.checked)}
          className="size-4 cursor-pointer accent-primary"
          data-testid="show-comments"
        />
        Show the drawing's own comments
      </label>
    </div>
  );
}

export function PropertiesPanel({ job }: { job: Job }) {
  const selectedId = useStudio((s) => s.selectedId);
  const selected = job.markups.find((m) => m.id === selectedId);
  return (
    <aside className="flex min-h-0 flex-1 flex-col bg-surface md:w-80 md:flex-none md:border-l md:border-line" aria-label="Markup properties">
      <NewMarkupSection job={job} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selected ? <MarkupProperties key={selected.id} job={job} markup={selected} /> : <MarkupList job={job} />}
      </div>
      <DrawingInfo job={job} />
    </aside>
  );
}

/** One plain-English line on what the selected kind of markup is, with a link to the word list. */
function MarkupMeaning({ type }: { type: MarkupType }) {
  const showTerm = useHelp((st) => st.showTerm);
  const entry = GLOSSARY_BY_ID[MARKUP_TERM[type]];
  if (!entry) return null;
  return (
    <p className="rounded-md bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted ring-1 ring-line" data-testid="markup-meaning">
      {entry.plain}{' '}
      <button type="button" onClick={() => showTerm(entry.id)} className="cursor-pointer font-medium text-primary hover:underline">
        More
      </button>
    </p>
  );
}
