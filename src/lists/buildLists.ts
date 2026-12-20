/**
 * Builds every list row from the job's markups plus the extra fields saved in
 * the list store. Nothing is copied: rows are recomputed on each change, so the
 * lists always match the drawing.
 */
import type { JobCalc } from '@/calc';
import { fmtNumber, fmtValue } from '@/lib/format';
import { SHEET_CHECK_TONES, checkOffSheet } from '@/markup/crossSheet';
import { isLineupValve } from '@/markup/lineup';
import { ISOLATION_TYPES, isolatedTieIn, newLineAt } from '@/markup/ops';
import { fittingSizeLabel, fmtSize } from '@/markup/shapes';
import { type MarkupChange, compareRevisions, firstRevision, revisionChanges } from '@/model/revision';
import { FITTING_LABELS, MARKUP_TYPE_LABELS, TIE_IN_TYPE_LABELS } from '@/model/options';
import type { Job, Markup, MarkupType, TieInType, ValvePosition } from '@/model/types';
import { LIST_BY_KEY, type ListColumn, type ListKey } from './definitions';

/** Extra list fields for one markup, by column key. */
export type ListFields = Record<string, string>;
/** Extra list fields for one job, by markup id. */
export type FieldsByMarkup = Record<string, ListFields>;

export type Tone = 'red' | 'amber' | 'green' | 'muted';

export type ListRow = {
  markup: Markup;
  /** Raw value for every column (section id, valve position key, ISO date...). */
  values: Record<string, string>;
  /** Defaults for list fields that have one. */
  defaults: Record<string, string>;
  /** True where the shown value is still the default rather than entered. */
  defaulted: Record<string, boolean>;
  /** Status colouring for derived cells. */
  tones: Record<string, Tone>;
  /** Row key where one markup has several rows (the changes by revision list). Unset: the markup id. */
  key?: string;
  /** A record of an earlier edit or deletion rather than the live markup, so it is read only. */
  record?: MarkupChange['kind'];
};

export type Lists = Record<ListKey, ListRow[]>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse a YYYY-MM-DD date as a local calendar day. */
export function parseDay(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** Calibration status of a test instrument from its due date. */
export function calibrationStatus(calDue: string, today: Date): { label: string; tone: Tone } {
  const due = parseDay(calDue);
  if (!due) return { label: 'Not entered', tone: 'muted' };
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((due.getTime() - start.getTime()) / DAY_MS);
  if (days < 0) return { label: 'Expired', tone: 'red' };
  if (days <= 30) return { label: 'Due within 30 days', tone: 'amber' };
  return { label: 'Valid', tone: 'green' };
}

/** Stage positions a vent, drain or fill point normally takes. */
const STAGE_DEFAULTS: Partial<Record<MarkupType, { fill: ValvePosition; test: ValvePosition; drain: ValvePosition }>> = {
  vent: { fill: 'open', test: 'closed', drain: 'open' },
  drain: { fill: 'closed', test: 'closed', drain: 'open' },
  fill: { fill: 'open', test: 'closed', drain: 'closed' },
};

/** Per-row extras: defaults for list fields, read-only derived values and status tones. */
type RowExtras = { defaults?: Record<string, string>; derived?: Record<string, string>; tones?: Record<string, Tone> };

/** What one row of the take-off is: item, size text and unit. A valve takes its type from the new valve list. */
function takeOffItem(m: Markup, fields: FieldsByMarkup): { item: string; sizeText: string; unit: string } {
  if (m.type === 'newLine') return { item: 'Pipe', sizeText: fmtSize(m.size), unit: 'm' };
  if (m.type === 'valve') {
    const kind = fields[m.id]?.valveType;
    return { item: kind ? `${kind} valve` : 'Valve', sizeText: fmtSize(m.size), unit: 'ea' };
  }
  if (m.type === 'dbb') {
    const bleed = fmtSize(m.size2);
    return {
      item: 'Double block and bleed: 2 block valves, 1 bleed valve',
      sizeText: [fmtSize(m.size), bleed && `${bleed} bleed`].filter(Boolean).join(', '),
      unit: 'set',
    };
  }
  return { item: FITTING_LABELS[m.fitting ?? 'reducer'], sizeText: fittingSizeLabel(m), unit: 'ea' };
}

/** What a markup changes, in a few plain words, for the changes by revision list. */
function changeDescription(m: Markup): string {
  const size = fmtSize(m.size);
  const sized = (text: string, s = size) => (s ? `${text}, ${s}` : text);
  switch (m.type) {
    case 'newLine':
      return sized('New pipe');
    case 'newMark':
      return sized('Existing line marked as new construction');
    case 'fitting':
      return sized(FITTING_LABELS[m.fitting ?? 'reducer'], fittingSizeLabel(m));
    case 'dbb':
      return sized('New double block and bleed');
    case 'valve':
      return m.isNew ? sized('New valve') : 'Valve added to the line-up';
    case 'tieIn':
      return sized(m.tieInType ? `Tie-in, ${TIE_IN_TYPE_LABELS[m.tieInType].toLowerCase()}` : 'Tie-in');
    case 'offSheet':
      return `Off-sheet connector to ${m.toPage ? `page ${m.toPage}` : m.text?.trim() || 'another drawing'}`;
    case 'removal':
      return 'Removed (hatched over)';
    case 'callout': {
      const text = (m.text ?? '').replace(/\s+/g, ' ').trim();
      return text ? `Note: ${text.length > 70 ? `${text.slice(0, 67)}...` : text}` : 'Note';
    }
    default:
      return `${MARKUP_TYPE_LABELS[m.type]} added`;
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A row of the changes by revision list for an edit or deletion of an issued markup. */
function changeRow(c: MarkupChange): ListRow {
  const m = c.markup;
  const label = m.type === 'fitting' ? FITTING_LABELS[m.fitting ?? 'reducer'] : MARKUP_TYPE_LABELS[m.type];
  return {
    markup: m,
    key: `${c.kind}:${c.rev}:${m.id}`,
    record: c.kind,
    values: {
      no: '',
      rev: c.rev,
      tag: m.tag,
      change: c.kind === 'deleted' ? `${label} deleted` : capitalise(c.what.join('; ')),
      sheet: `Page ${m.page}`,
      notes: '',
    },
    defaults: {},
    defaulted: {},
    tones: {},
  };
}

/** Tie-ins made by welding, listed in the joint register as welds rather than bolted joints. */
const WELD_TIE_INS: readonly TieInType[] = ['welded', 'cold cut', 'hot tap'];

/** Joint register: what each row is. */
function jointKind(m: Markup): string {
  if (m.type !== 'tieIn') return 'Flanged joint';
  switch (m.tieInType) {
    case 'flanged':
      return 'Flanged tie-in';
    case 'hot tap':
      return 'Hot tap weld';
    case 'cold cut':
      return 'Tie-in weld, cold cut';
    case 'welded':
      return 'Tie-in weld';
    default:
      return 'Tie-in, type not set';
  }
}

/** Isolation list: what each kind of isolation point is, and the state it must be held in. */
const ISOLATION_ITEMS: Partial<Record<MarkupType, { kind: string; state: string }>> = {
  dbb: { kind: 'Double block and bleed', state: 'Blocks locked closed, bleed open' },
  valve: { kind: 'Single valve', state: 'Locked closed' },
  blind: { kind: 'Blind (positive isolation)', state: 'Blind in' },
};

const ITEM_LABELS: Partial<Record<MarkupType, string>> = {
  valve: 'Valve',
  fill: 'Fill point',
  vent: 'Vent',
  drain: 'Drain',
  gauge: 'Gauge',
  recorder: 'Recorder',
};

/**
 * Every list for the job. lineup: each valve's line-up number (from the house practice);
 * without it the line-up number column stays blank.
 */
export function buildLists(job: Job, fields: FieldsByMarkup, calc: JobCalc, today: Date, lineup: Map<string, string> = new Map()): Lists {
  const sectionNps = (m: Markup) => {
    const s = job.sections.find((x) => x.id === m.sectionId);
    return s ? fmtValue(s.nps) : '';
  };
  const testPressure = (m: Markup) => {
    const v = calc.sections.find((s) => s.sectionId === m.sectionId)?.values;
    if (v?.highPointBarg === undefined || v.lowPointBarg === undefined) return '';
    return `${fmtNumber(v.highPointBarg, 2)} to ${fmtNumber(v.lowPointBarg, 2)}`;
  };

  // Isolation points by the tie-in they protect, for the tie-in register.
  const isolationsByTieIn = new Map<string, string[]>();
  for (const m of job.markups) {
    if (!ISOLATION_TYPES.includes(m.type) || (m.type !== 'dbb' && !m.isolates)) continue;
    const tieIn = isolatedTieIn(job.markups, m);
    if (tieIn) isolationsByTieIn.set(tieIn.id, [...(isolationsByTieIn.get(tieIn.id) ?? []), m.tag]);
  }

  const rowsFor = (key: ListKey, extras: (m: Markup) => RowExtras): ListRow[] => {
    const def = LIST_BY_KEY[key];
    const markups = def.types.flatMap((t) => job.markups.filter((m) => m.type === t && (def.include?.(m) ?? true)));
    return markups.map((m, i) => {
      const stored = fields[m.id] ?? {};
      const { defaults = {}, derived = {}, tones = {} } = extras(m);
      const values: Record<string, string> = {
        no: String(i + 1),
        tag: m.tag,
        section: m.sectionId ?? '',
        notes: m.notes ?? '',
        size: m.size ?? '',
        tieInType: m.tieInType ?? '',
        line: m.line ?? '',
        text: m.text ?? '',
        lineupNo: lineup.get(m.id) ?? '',
        ...derived,
      };
      const defaulted: Record<string, boolean> = {};
      for (const col of def.columns) {
        if (col.source !== 'list' || col.key in derived) continue;
        const own = stored[col.key];
        values[col.key] = own ?? defaults[col.key] ?? '';
        defaulted[col.key] = own === undefined && col.key in defaults;
      }
      return { markup: m, values, defaults, defaulted, tones };
    });
  };

  return {
    blinds: rowsFor('blinds', (m) => ({
      defaults: { size: sectionNps(m), blindType: 'Spectacle blind', testPosition: 'Blind in' },
    })),

    ventsDrains: rowsFor('ventsDrains', (m) => ({
      defaults: {
        size: '2',
        purpose: m.type === 'vent' ? 'High point vent' : 'Low point drain',
        isolation: 'Valve and blind flange',
      },
      derived: { kind: MARKUP_TYPE_LABELS[m.type] },
    })),

    lineup: rowsFor('lineup', (m): RowExtras => {
      if (m.type === 'valve' || m.type === 'dbb') {
        // The test position is the valve's state on the drawing. Fill and drain start the same.
        // A double block and bleed is one isolation: one row for both block valves.
        const test = m.valvePosition ?? 'closed';
        return { defaults: { fill: test, drain: test }, derived: { item: m.type === 'dbb' ? 'DBB isolation' : 'Valve', test } };
      }
      const stages = STAGE_DEFAULTS[m.type] ?? { fill: 'closed', test: 'closed', drain: 'closed' };
      return { defaults: { ...stages }, derived: { item: ITEM_LABELS[m.type] ?? m.type } };
    }),

    // Flanged joints, then the tie-ins: a flanged tie-in is a bolted joint like the others,
    // a welded one has no gasket or bolts to record.
    joints: rowsFor('joints', (m) => {
      const weld = m.type === 'tieIn' && m.tieInType !== undefined && WELD_TIE_INS.includes(m.tieInType);
      const notApplicable: Record<string, string> = weld ? { gasket: 'n/a (weld)', boltSize: 'n/a (weld)', target: 'n/a (weld)' } : {};
      const size = (m.type === 'tieIn' && m.size?.trim()) || sectionNps(m);
      return { defaults: { size, ...notApplicable }, derived: { kind: jointKind(m) } };
    }),

    instruments: rowsFor('instruments', (m) => {
      const status = calibrationStatus(fields[m.id]?.calDue ?? '', today);
      return {
        derived: { kind: ITEM_LABELS[m.type] ?? m.type, testPressure: testPressure(m), calStatus: status.label },
        tones: { calStatus: status.tone },
      };
    }),

    tieIns: rowsFor('tieIns', (m) => ({
      defaults: {
        newLine: newLineAt(job.markups, m)?.tag ?? '',
        isolation: (isolationsByTieIn.get(m.id) ?? []).join(', '),
        status: 'Planned',
      },
      derived: { sheet: `Page ${m.page}` },
    })),

    isolations: rowsFor('isolations', (m) => {
      const item = ISOLATION_ITEMS[m.type] ?? { kind: MARKUP_TYPE_LABELS[m.type], state: '' };
      return {
        defaults: { isoState: item.state },
        derived: { kind: item.kind, tieIn: isolatedTieIn(job.markups, m)?.tag ?? '' },
      };
    }),

    newLines: rowsFor('newLines', (m) => ({
      derived: { shownAs: m.type === 'newMark' ? 'Red dot marker' : 'New pipe' },
    })),

    newValves: rowsFor('newValves', (m) => {
      const bleed = fmtSize(m.size2);
      return {
        defaults: { lineNo: newLineAt(job.markups, m)?.tag ?? '' },
        derived: { kind: m.type === 'dbb' ? `Double block and bleed${bleed ? `, ${bleed} bleed` : ''}` : 'Valve' },
      };
    }),

    offSheets: rowsFor('offSheets', (m) => {
      const check = checkOffSheet(job.markups, m, job.drawing?.pageCount ?? 1);
      return {
        derived: {
          sheet: `Page ${m.page}`,
          toSheet: m.toPage ? `Page ${m.toPage}` : 'Other drawing',
          partner: check.partner ? `${check.partner.tag}, page ${check.partner.page}` : '',
          check: check.label,
        },
        tones: { check: SHEET_CHECK_TONES[check.status] },
      };
    }),

    mto: rowsFor('mto', (m) => ({
      // Pipe is measured: its length comes from the new line list until a quantity is typed here.
      defaults: { qty: m.type === 'newLine' ? (fields[m.id]?.lengthM ?? '') : '1' },
      derived: takeOffItem(m, fields),
    })),

    // Oldest revision first; within one, additions in markup type order, then edits, then deletions.
    revisions: [
      ...rowsFor('revisions', (m) => ({
        derived: { rev: m.rev ?? firstRevision(job), change: changeDescription(m), sheet: `Page ${m.page}` },
      })),
      ...revisionChanges(job).map(changeRow),
    ]
      .map((row, i) => ({ row, i }))
      .sort((a, b) => compareRevisions(a.row.values.rev, b.row.values.rev) || a.i - b.i)
      .map(({ row }, i) => ({ ...row, values: { ...row.values, no: String(i + 1) } })),
  };
}

/** Text shown for a cell, on screen and in the export. */
export function displayValue(col: ListColumn, row: ListRow, job: Job): string {
  const raw = row.values[col.key] ?? '';
  switch (col.kind) {
    case 'section':
      return job.sections.find((s) => s.id === raw)?.name ?? 'Unassigned';
    case 'select':
      return col.options?.find((o) => o.value === raw)?.label ?? raw;
    case 'date': {
      const d = parseDay(raw);
      return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    }
    default:
      return raw;
  }
}

export type EditTarget =
  | { kind: 'markup'; field: 'tag' | 'sectionId' | 'notes' | 'valvePosition' | 'size' | 'tieInType' | 'line' | 'text' | 'lineupNo' }
  | { kind: 'list' }
  | null;

type MarkupField = 'tag' | 'sectionId' | 'size' | 'tieInType' | 'line' | 'text' | 'lineupNo';
const MARKUP_FIELDS: readonly MarkupField[] = ['tag', 'sectionId', 'size', 'tieInType', 'line', 'text', 'lineupNo'];

/**
 * Where an edit to a cell is written. Tag, section, notes, size, tie-in type, a valve's
 * line-up number and an off-sheet connector's line and drawing are the markup's own
 * fields, and a valve's (or
 * a double block and bleed's) test position is its state on the drawing, so those edit
 * the markup. Everything else goes to the per-job list store.
 */
export function editTarget(listKey: ListKey, col: ListColumn, markup: Markup): EditTarget {
  if (col.source === 'derived') return null;
  // Only valves have a line-up number; a vent or fill point row leaves it blank.
  if (col.key === 'lineupNo' && !isLineupValve(markup)) return null;
  if (col.source === 'markup') {
    const field = col.key === 'section' ? 'sectionId' : col.key;
    return MARKUP_FIELDS.includes(field as MarkupField) ? { kind: 'markup', field: field as MarkupField } : { kind: 'markup', field: 'notes' };
  }
  if (listKey === 'lineup' && col.key === 'test' && (markup.type === 'valve' || markup.type === 'dbb')) {
    return { kind: 'markup', field: 'valvePosition' };
  }
  return { kind: 'list' };
}

/**
 * The value to store for a list-field edit: undefined when it matches the default
 * (so the default keeps following the job), otherwise what was entered.
 */
export function storedValue(row: ListRow, key: string, value: string): string | undefined {
  const fallback = row.defaults[key];
  if (fallback !== undefined) return value === fallback ? undefined : value;
  return value.trim() === '' ? undefined : value;
}
