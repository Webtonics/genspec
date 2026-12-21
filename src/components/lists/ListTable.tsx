import { Term } from '@/components/help/Term';
import { Crosshair, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cx } from '@/lib/cx';
import { type ListRow, displayValue, editTarget, storedValue } from '@/lists/buildLists';
import { type ListColumn, type ListDef } from '@/lists/definitions';
import { updateMarkup } from '@/markup/ops';
import type { Job, TieInType, ValvePosition } from '@/model/types';
import { jobPath } from '@/navigation';
import { useListStore } from '@/store/listStore';
import { useMarkupHistory } from '@/store/markupHistoryStore';

/** Column headings that explain themselves when clicked: column key to glossary word. */
const COLUMN_TERM: Record<string, string> = {
  section: 'testSection',
  testPosition: 'blind',
  fill: 'lineup',
  test: 'lineup',
  drain: 'lineup',
  lineupNo: 'lineup',
  rating: 'rating',
  gasket: 'gasket',
  target: 'torque',
  certNo: 'calibration',
  calDue: 'calibration',
  calStatus: 'calibration',
  tieIn: 'tieIn',
  isolation: 'isolation',
  isoState: 'isolation',
  lockNo: 'locked',
  testPressure: 'testPressure',
};
import { TONE_CLASSES } from '../ui/tone';

const CELL =
  'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm text-ink outline-none transition-colors ' +
  'placeholder:italic placeholder:text-muted/40 hover:border-line focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20';

/** Write one cell: markup fields through undo history, list fields to the list store. */
function writeCell(job: Job, def: ListDef, col: ListColumn, row: ListRow, value: string) {
  const target = row.record ? null : editTarget(def.key, col, row.markup);
  if (!target) return;
  if (target.kind === 'markup') {
    const patch =
      target.field === 'sectionId'
        ? { sectionId: value || undefined }
        : target.field === 'valvePosition'
          ? { valvePosition: value as ValvePosition }
          : target.field === 'tieInType'
            ? { tieInType: (value || undefined) as TieInType | undefined }
            : { [target.field]: value };
    useMarkupHistory.getState().commit(job.id, updateMarkup(job.markups, row.markup.id, patch));
  } else {
    useListStore.getState().setField(job.id, row.markup.id, col.key, storedValue(row, col.key, value));
  }
}

function TextCell({
  value,
  label,
  placeholder,
  className,
  onCommit,
}: {
  value: string;
  label: string;
  placeholder?: string;
  className?: string;
  onCommit: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setText(value);
          e.currentTarget.blur();
        }
      }}
      className={cx(CELL, className)}
    />
  );
}

function Cell({ job, def, col, row }: { job: Job; def: ListDef; col: ListColumn; row: ListRow }) {
  const value = row.values[col.key] ?? '';
  const label = `${col.header} for ${row.values.tag}`;
  const muted = row.defaulted[col.key] ? 'text-muted' : '';
  const commit = (v: string) => writeCell(job, def, col, row, v);

  // An earlier edit or deletion is a record: shown, not edited.
  if (row.record && col.kind !== 'index' && col.kind !== 'readonly') {
    return (
      <span className={cx('block whitespace-nowrap px-2 text-sm text-ink', col.kind === 'tag' && 'font-mono text-[13px] font-semibold')}>
        {displayValue(col, row, job)}
      </span>
    );
  }

  switch (col.kind) {
    case 'index':
      return <span className="block px-2 text-center text-xs text-muted tabular-nums">{value}</span>;
    case 'readonly': {
      const tone = row.tones[col.key];
      if (tone && tone !== 'muted') {
        return (
          <span className={cx('ml-1 inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset', TONE_CLASSES[tone])}>
            {value}
          </span>
        );
      }
      return <span className={cx('block whitespace-nowrap px-2 text-sm', tone === 'muted' || !value ? 'text-muted' : 'text-ink')}>{value || 'n/a'}</span>;
    }
    case 'tag':
      return <TextCell value={value} label={label} onCommit={commit} className="font-mono text-[13px] font-semibold" />;
    case 'text':
      return (
        <TextCell
          value={value}
          label={label}
          placeholder={col.placeholder}
          onCommit={commit}
          className={cx(muted, col.align === 'center' && 'text-center')}
        />
      );
    case 'date':
      return <input type="date" aria-label={label} value={value} onChange={(e) => commit(e.target.value)} className={cx(CELL, 'tabular-nums')} />;
    case 'section':
      return (
        <select aria-label={label} value={value} onChange={(e) => commit(e.target.value)} className={cx(CELL, 'cursor-pointer')}>
          <option value="">Unassigned</option>
          {job.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      );
    case 'select':
      return (
        <select aria-label={label} value={value} onChange={(e) => commit(e.target.value)} className={cx(CELL, 'cursor-pointer', muted)}>
          {!col.options?.some((o) => o.value === value) && <option value={value}>{displayValue(col, row, job) || 'Choose'}</option>}
          {col.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
  }
}

function linkedTitle(def: ListDef, col: ListColumn): string | null {
  if (col.source === 'markup') return 'Linked to the markup: editing here edits the drawing';
  if (def.key === 'lineup' && col.key === 'test') {
    return 'For valves and double block and bleeds this is the position on the drawing, so editing it edits the markup';
  }
  return null;
}

/** Editable table for one list. Rows follow the markups; cells write straight back. */
export function ListTable({ job, def, rows }: { job: Job; def: ListDef; rows: ListRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="px-6 py-14 text-center">
        <p className="text-sm font-medium text-ink">{def.empty}</p>
        <p className="mt-1 text-sm text-muted">Rows appear here as soon as they are placed on the drawing.</p>
        <Link
          to={jobPath(job.id, 'markup')}
          className="mt-4 inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
        >
          Open the Markup studio
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" data-testid={`list-${def.key}`}>
        <thead>
          <tr className="border-b border-line bg-surface-2">
            {def.columns.map((col) => {
              const linked = linkedTitle(def, col);
              return (
                <th
                  key={col.key}
                  scope="col"
                  style={{ minWidth: Math.round(col.width * 7.4) }}
                  className={cx(
                    'px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-muted',
                    col.align === 'center' ? 'text-center' : 'text-left',
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    {COLUMN_TERM[col.key] ? <Term id={COLUMN_TERM[col.key]}>{col.header}</Term> : col.header}
                    {linked && (
                      <span title={linked} className="text-primary">
                        <Link2 size={12} aria-label={linked} />
                      </span>
                    )}
                  </span>
                </th>
              );
            })}
            <th className="w-10" aria-label="Show on drawing" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key ?? row.markup.id}
              className="border-b border-line last:border-0 hover:bg-surface-2/60"
              data-tag={row.values.tag}
              {...(row.record ? { 'data-record': row.record } : {})}
            >
              {def.columns.map((col) => (
                <td key={col.key} className="px-1 py-1 align-middle">
                  <Cell job={job} def={def} col={col} row={row} />
                </td>
              ))}
              <td className="px-1 py-1 text-center">
                {/* A deleted markup has nothing left to show. */}
                {job.markups.some((m) => m.id === row.markup.id) && (
                  <Link
                    to={`${jobPath(job.id, 'markup')}?focus=${encodeURIComponent(row.markup.id)}`}
                    title={`Show ${row.values.tag} on the drawing`}
                    aria-label={`Show ${row.values.tag} on the drawing`}
                    className="inline-grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-primary"
                  >
                    <Crosshair size={15} />
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
