/**
 * The lists generated from the markups: five for the test pack, seven for a design
 * change (redline). Columns are shared by the Lists
 * page and the Excel export, so both always show the same fields.
 *
 * Column source:
 *   markup   the value lives on the markup (tag, section, notes); editing it edits the drawing
 *   list     extra fields stored per job in the list store, with defaults where sensible
 *   derived  read only, worked out from the job (row number, type, test pressure, status)
 */
import { isDesignChangeType } from '@/markup/ops';
import { MARKUP_TYPE_LABELS, TIE_IN_TYPES, TIE_IN_TYPE_LABELS, VALVE_POSITION_LABELS, VALVE_POSITIONS } from '@/model/options';
import type { Markup, MarkupType } from '@/model/types';

export type ListKey =
  | 'blinds'
  | 'ventsDrains'
  | 'lineup'
  | 'joints'
  | 'instruments'
  | 'tieIns'
  | 'isolations'
  | 'newLines'
  | 'newValves'
  | 'offSheets'
  | 'mto'
  | 'revisions';

/** Test pack lists, or design change lists that come from a redline. */
export type ListSet = 'test' | 'change';

export type Option = { value: string; label: string };

export type ColumnKind = 'index' | 'tag' | 'text' | 'select' | 'section' | 'date' | 'readonly';

export type ListColumn = {
  key: string;
  header: string;
  /** Excel column width in characters; also sets the minimum width on screen. */
  width: number;
  kind: ColumnKind;
  source: 'markup' | 'list' | 'derived';
  options?: Option[];
  placeholder?: string;
  align?: 'left' | 'center';
};

export type ListDef = {
  key: ListKey;
  set: ListSet;
  title: string;
  sheetName: string;
  fileSlug: string;
  description: string;
  /** Markup types listed, in row order. */
  types: MarkupType[];
  /** Leaves out markups of those types that do not belong, e.g. a line crossing in the take-off. */
  include?: (m: Markup) => boolean;
  empty: string;
  columns: ListColumn[];
};

const options = (...labels: string[]): Option[] => labels.map((label) => ({ value: label, label }));

export const POSITION_OPTIONS: Option[] = VALVE_POSITIONS.map((p) => ({ value: p, label: VALVE_POSITION_LABELS[p] }));

const no: ListColumn = { key: 'no', header: 'No.', width: 6, kind: 'index', source: 'derived', align: 'center' };
const tag = (header: string): ListColumn => ({ key: 'tag', header, width: 12, kind: 'tag', source: 'markup' });
const section: ListColumn = { key: 'section', header: 'Test section', width: 13, kind: 'section', source: 'markup' };
const notes: ListColumn = { key: 'notes', header: 'Notes', width: 36, kind: 'text', source: 'markup', placeholder: 'Add a note' };
const readonly = (key: string, header: string, width: number): ListColumn => ({ key, header, width, kind: 'readonly', source: 'derived' });
const text = (key: string, header: string, width: number, placeholder?: string, align?: 'center'): ListColumn => ({
  key,
  header,
  width,
  kind: 'text',
  source: 'list',
  placeholder,
  align,
});
const select = (key: string, header: string, width: number, opts: Option[]): ListColumn => ({
  key,
  header,
  width,
  kind: 'select',
  source: 'list',
  options: opts,
});
const date = (key: string, header: string, width: number): ListColumn => ({ key, header, width, kind: 'date', source: 'list' });
/** Text held on the markup itself, so editing it here edits the drawing. */
const markupText = (key: string, header: string, width: number, placeholder?: string): ListColumn => ({
  key,
  header,
  width,
  kind: 'text',
  source: 'markup',
  placeholder,
});
/** A size held on the markup itself, so editing it here edits the drawing. */
const markupSize = (header = 'Size (in)'): ListColumn => ({ key: 'size', header, width: 9, kind: 'text', source: 'markup', align: 'center' });

/** Fittings that are marks on the drawing rather than material. */
const NOT_MATERIAL = ['crossing', 'cut'];

/** Taken off as material: new pipe, real fittings, new valves, double block and bleeds. */
const isMaterial = (m: Markup) =>
  m.type === 'fitting' ? !NOT_MATERIAL.includes(m.fitting ?? 'reducer') : m.type === 'valve' ? Boolean(m.isNew) : true;

export const LIST_DEFS: ListDef[] = [
  {
    key: 'blinds',
    set: 'test',
    title: 'Blind list',
    sheetName: 'Blind list',
    fileSlug: 'Blind-list',
    description: 'Spectacle blinds and spades at the test limits, with their position for the test.',
    types: ['blind'],
    empty: 'No blinds marked up yet.',
    columns: [
      no,
      tag('Blind no.'),
      section,
      text('lineNo', 'Line no.', 16, '12"-EXP-001'),
      text('size', 'Size (in)', 9, '', 'center'),
      text('rating', 'Rating', 12, 'ASME 600'),
      select('blindType', 'Type', 17, options('Spectacle blind', 'Spade', 'Spacer', 'Blind flange')),
      select('testPosition', 'Position for test', 16, options('Blind in', 'Spacer in')),
      text('installedBy', 'Installed by', 15, 'Name, date'),
      text('removedBy', 'Removed by', 15, 'Name, date'),
      notes,
    ],
  },
  {
    key: 'ventsDrains',
    set: 'test',
    title: 'Vent and drain list',
    sheetName: 'Vents and drains',
    fileSlug: 'Vent-and-drain-list',
    description: 'High point vents and low point drains used to fill, test and dewater each section.',
    types: ['vent', 'drain'],
    empty: 'No vents or drains marked up yet.',
    columns: [
      no,
      tag('Tag'),
      readonly('kind', 'Type', 9),
      section,
      text('lineNo', 'Line no.', 16, '12"-EXP-001'),
      text('size', 'Size (in)', 9, '', 'center'),
      select('purpose', 'Purpose', 17, options('High point vent', 'Low point drain', 'Vent', 'Drain', 'Bleed')),
      text('isolation', 'Isolation', 22),
      notes,
    ],
  },
  {
    key: 'lineup',
    set: 'test',
    title: 'Valve line-up',
    sheetName: 'Valve line-up',
    fileSlug: 'Valve-line-up',
    description:
      'Position of every valve, double block and bleed, vent, drain and fill point for each stage. Test positions of valves are the ones on the drawing. Each valve carries its line-up number (frozen once the pack is approved) as well as its drawing tag.',
    types: ['valve', 'dbb', 'fill', 'vent', 'drain'],
    empty: 'No valves, vents, drains or fill points marked up yet.',
    columns: [
      no,
      { key: 'lineupNo', header: 'Line-up no.', width: 11, kind: 'text', source: 'markup', align: 'center' },
      tag('Tag'),
      readonly('item', 'Item', 14),
      section,
      select('fill', 'Fill', 15, POSITION_OPTIONS),
      select('test', 'Test', 15, POSITION_OPTIONS),
      select('drain', 'Drain', 15, POSITION_OPTIONS),
      notes,
    ],
  },
  {
    key: 'joints',
    set: 'test',
    title: 'Joint register',
    sheetName: 'Joint register',
    fileSlug: 'Joint-register',
    description:
      'Flanged joints broken for the test, in the style of an ASME PCC-1 joint record, then the tie-in joints from a redline: a flanged tie-in as a bolted joint, a welded one as a weld.',
    types: ['joint', 'tieIn'],
    empty: 'No joints or tie-ins marked up yet.',
    columns: [
      no,
      tag('Joint no.'),
      readonly('kind', 'Joint type', 19),
      section,
      text('size', 'Size (in)', 9, '', 'center'),
      text('rating', 'Rating', 12, 'ASME 600'),
      text('gasket', 'Gasket', 20, 'SW 316 / graphite'),
      text('boltSize', 'Bolt size', 15, '1-1/4" x 20'),
      text('target', 'Target torque / tension', 18, 'e.g. 1,250 N·m'),
      text('brokenBy', 'Broken by', 14, 'Name'),
      text('reinstatedBy', 'Reinstated by', 14, 'Name'),
      date('date', 'Date', 14),
      text('signOff', 'Sign-off', 12, 'Initials'),
    ],
  },
  {
    key: 'instruments',
    set: 'test',
    title: 'Gauge and recorder list',
    sheetName: 'Gauges and recorders',
    fileSlug: 'Gauge-and-recorder-list',
    description: 'Temporary test instruments with their calibration certificates and due dates.',
    types: ['gauge', 'recorder'],
    empty: 'No gauges or recorders marked up yet.',
    columns: [
      no,
      tag('Tag'),
      readonly('kind', 'Type', 11),
      section,
      readonly('testPressure', 'Section test pressure (barg)', 20),
      text('range', 'Range', 15, '0 to 250 barg'),
      text('serialNo', 'Serial no.', 14),
      text('certNo', 'Calibration cert no.', 18),
      date('calDue', 'Calibration due', 15),
      readonly('calStatus', 'Calibration status', 18),
      notes,
    ],
  },
  {
    key: 'tieIns',
    set: 'change',
    title: 'Tie-in register',
    sheetName: 'Tie-in register',
    fileSlug: 'Tie-in-register',
    description: 'Every point where new work connects to an existing line, with how it connects and what isolates it.',
    types: ['tieIn'],
    empty: 'No tie-in points marked up yet.',
    columns: [
      no,
      tag('Tie-in no.'),
      markupSize(),
      {
        key: 'tieInType',
        header: 'Type',
        width: 12,
        kind: 'select',
        source: 'markup',
        options: TIE_IN_TYPES.map((t) => ({ value: t, label: TIE_IN_TYPE_LABELS[t] })),
      },
      text('existingLine', 'Existing line', 16, 'e.g. 12"-EXP-001'),
      text('newLine', 'New line', 16, 'e.g. 12"-EXP-002'),
      text('isolation', 'Isolation', 22, 'e.g. DBB-1 closed, bleed open'),
      readonly('sheet', 'Sheet', 8),
      select('status', 'Status', 12, options('Planned', 'Isolated', 'Connected')),
      notes,
    ],
  },
  {
    key: 'isolations',
    set: 'change',
    title: 'Isolation list',
    sheetName: 'Isolations',
    fileSlug: 'Isolation-list',
    description:
      'Every isolation point for the tie-in work: the tie-in it protects, the state it is held in, and who applied, verified and removed it. A double block and bleed is always listed; to add a valve or blind, choose its tie-in in its properties.',
    types: ['dbb', 'valve', 'blind'],
    include: (m) => m.type === 'dbb' || Boolean(m.isolates),
    empty: 'No isolations yet. Place a double block and bleed, or choose the tie-in a valve or blind isolates in its properties.',
    columns: [
      no,
      tag('Isolation point'),
      readonly('kind', 'Item', 20),
      readonly('tieIn', 'Tie-in', 9),
      text('isoState', 'Required state', 33),
      text('lockNo', 'Lock / tag no.', 13, 'e.g. L-014'),
      text('isoApplied', 'Applied by', 15, 'Name, date'),
      text('isoVerified', 'Verified by', 15, 'Name, date'),
      text('isoRemoved', 'Removed by', 15, 'Name, date'),
      notes,
    ],
  },
  {
    key: 'newLines',
    set: 'change',
    title: 'New line list',
    sheetName: 'New lines',
    fileSlug: 'New-line-list',
    description: 'Newly constructed lines: new pipe drawn on the redline, and existing lines marked new with the red dot.',
    types: ['newLine', 'newMark'],
    empty: 'No new pipe drawn or marked yet.',
    columns: [
      no,
      tag('Line no.'),
      readonly('shownAs', 'Shown as', 13),
      markupSize(),
      section,
      text('from', 'From', 18, 'e.g. Package no. 1'),
      text('to', 'To', 18, 'e.g. 30" header'),
      text('pipeClass', 'Pipe class', 11, 'e.g. A1A'),
      text('lengthM', 'Length (m)', 10, '', 'center'),
      notes,
    ],
  },
  {
    key: 'newValves',
    set: 'change',
    title: 'New valve list',
    sheetName: 'New valves',
    fileSlug: 'New-valve-list',
    description: 'Valves the design change adds: valves placed with the design change tools, and double block and bleeds.',
    types: ['valve', 'dbb'],
    include: (m) => m.type === 'dbb' || Boolean(m.isNew),
    empty: 'No new valves yet. Place one with the Valve or DBB tool in the design change tools.',
    columns: [
      no,
      tag('Valve no.'),
      readonly('kind', 'Item', 22),
      markupSize(),
      text('lineNo', 'Line no.', 16, 'e.g. 12"-EXP-002'),
      select('valveType', 'Valve type', 14, options('Gate', 'Ball', 'Globe', 'Check', 'Butterfly', 'Plug', 'Needle')),
      text('rating', 'Rating', 16, 'e.g. ASME 600'),
      select('ends', 'End connection', 15, options('Flanged RF', 'Flanged RTJ', 'Butt weld', 'Socket weld', 'Threaded')),
      select('operator', 'Operator', 14, options('Hand wheel', 'Lever', 'Gearbox', 'Actuated')),
      notes,
    ],
  },
  {
    key: 'offSheets',
    set: 'change',
    title: 'Off-sheet connections',
    sheetName: 'Off-sheet connections',
    fileSlug: 'Off-sheet-connections',
    description:
      'Lines that leave one sheet and continue on another. A connector to another page of this drawing is checked for a connector there pointing back, carrying the same line.',
    types: ['offSheet'],
    empty: 'No off-sheet connectors yet.',
    columns: [
      no,
      tag('Connector'),
      readonly('sheet', 'Sheet', 8),
      markupText('line', 'Line no.', 18, 'e.g. 16"-SW-4808-03'),
      markupText('text', 'Drawing no.', 23, 'e.g. DEC-EXP-PID-2002'),
      readonly('toSheet', 'Continues on', 13),
      readonly('partner', 'Matching end', 14),
      readonly('check', 'Check', 34),
      notes,
    ],
  },
  {
    key: 'mto',
    set: 'change',
    title: 'Material take-off',
    sheetName: 'Material take-off',
    fileSlug: 'Material-take-off',
    description:
      'Rough count of new material, one row per item on the redline. Quantities default to one each, pipe takes its length from the new line list and valves their type from the new valve list. Default, confirm with engineer.',
    types: ['newLine', 'fitting', 'valve', 'dbb'],
    include: isMaterial,
    empty: 'No new pipe, fittings or valves marked up yet.',
    columns: [
      no,
      tag('Item no.'),
      readonly('item', 'Item', 26),
      readonly('sizeText', 'Size', 14),
      text('qty', 'Qty', 7, '', 'center'),
      readonly('unit', 'Unit', 6),
      text('material', 'Material / spec', 24, 'e.g. ASTM A234 WPB, Sch 40'),
      notes,
    ],
  },
  {
    key: 'revisions',
    set: 'change',
    title: 'Changes by revision',
    sheetName: 'Changes by revision',
    fileSlug: 'Changes-by-revision',
    description:
      'What each revision changes on the drawing: the redline items, anything added after the first issue, and what later revisions edited or deleted. Items added or edited after the first issue carry a triangle with their revision letter, clouded while that revision is current; a deleted item leaves a cloud with its tag struck through.',
    types: Object.keys(MARKUP_TYPE_LABELS) as MarkupType[],
    include: (m) => isDesignChangeType(m.type) || Boolean(m.isNew) || Boolean(m.rev),
    empty: 'No changes yet. Redline items, and anything added, edited or deleted after the first issue, are listed here by revision.',
    columns: [no, readonly('rev', 'Rev', 6), tag('Item'), readonly('change', 'Change', 44), readonly('sheet', 'Sheet', 8), notes],
  },
];

export const LIST_BY_KEY = Object.fromEntries(LIST_DEFS.map((d) => [d.key, d])) as Record<ListKey, ListDef>;

export const LIST_KEYS: ListKey[] = LIST_DEFS.map((d) => d.key);

export const LIST_SET_LABELS: Record<ListSet, string> = { test: 'Test pack', change: 'Design change' };

export const isListKey = (value: string | null): value is ListKey => value !== null && value in LIST_BY_KEY;
