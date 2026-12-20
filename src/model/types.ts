/**
 * GenSpec job data model.
 *
 * One Job is the single source of truth for a pre-commissioning job. Drawings,
 * markups, lists and calculations are all generated from it, so they always agree.
 */

export type Medium = 'inhibited water' | 'nitrogen' | 'air';

export type TestCode = 'ASME B31.3' | 'ASME B31.4' | 'ASME B31.8' | 'Client spec';

export type JobStatus = 'FOR REVIEW' | 'APPROVED';

/** The client's original drawing. Stored unaltered: markups live in a separate overlay layer. */
export type Drawing = {
  fileName: string;
  pdfBase64: string;
  pageCount: number;
  /**
   * Extra clockwise turn per page (1-based), in degrees, for sheets scanned sideways.
   * Applied on top of the PDF's own rotation, on screen and in the test pack.
   */
  turns?: Record<number, number>;
  /** Size of markup symbols and their labels on this drawing, 1 = standard. Smaller suits dense drawings. */
  symbolScale?: number;
  /**
   * Show and export the drawing's own comments (Acrobat, Bluebeam). Turned off when they are
   * imported as markups, so nothing shows twice; the PDF itself is never changed. Unset: shown.
   */
  showComments?: boolean;
};

export type Job = {
  id: string;
  title: string;
  client: string;
  jobNo: string;
  medium: Medium;
  code: TestCode;
  sections: TestSection[];
  drawing?: Drawing;
  markups: Markup[];
  status: JobStatus;
  approvedBy?: string;
  /** ISO 8601 timestamp, stamped when an engineer approves. */
  approvedAt?: string;
  /** A, B, C... */
  revision: string;
  /** Per-job calculation choices. Anything unset falls back to the rule defaults in Settings. */
  calcOptions?: JobCalcOptions;
  /** ISO 8601, when the job (revision A) was created. */
  createdAt?: string;
  /** Client comments and approvals, oldest first. Feeds the revision table and revision clouds. */
  history?: RevisionEvent[];
  /**
   * The markups as each revision was issued, oldest first, kept when a client comment moves
   * the job to the next revision. Comparing them shows what later revisions edited or deleted.
   */
  issued?: IssuedRevision[];
};

/** The markups as they stood at a revision when the next one was started. */
export type IssuedRevision = { rev: string; at: string; markups: Markup[] };

/**
 * A client comment raises the revision letter and sends the job back for review;
 * an approval stamps the engineer's name and time on the current revision.
 */
export type RevisionEvent =
  | { kind: 'comment'; rev: string; at: string; text: string; markupId?: string }
  | { kind: 'approval'; rev: string; at: string; by: string };

export type JobCalcOptions = {
  /** Pump preset used for fill time. */
  pumpId?: string;
  /** Line volumes of nitrogen for the purge. */
  purgeVolumes?: number;
  /** Nitrogen packing pressure, barg. */
  packingPressureBarg?: number;
};

export type TestSection = {
  id: string;
  /** e.g. TP-012 */
  name: string;
  /** Nominal pipe size, inches. */
  nps: number;
  odMm: number;
  wtMm: number;
  lengthM: number;
  designPressureBarg: number;
  maxAllowableTestBarg: number;
  highPointElevM: number;
  lowPointElevM: number;
  holdHours: number;
};

export type MarkupType =
  | 'boundary'
  | 'blind'
  | 'vent'
  | 'drain'
  | 'fill'
  | 'gauge'
  | 'recorder'
  | 'valve'
  | 'purgeRoute'
  // Test pack scope: the in-scope pipe highlighted in the section's colour
  | 'scope'
  | 'joint'
  | 'callout'
  // Design change (redline) markups
  | 'newLine'
  | 'newMark'
  | 'fitting'
  | 'dbb'
  | 'tieIn'
  | 'offSheet'
  | 'removal';

/** Fittings and line marks placed with the Fitting tool. Flange pairs use the Joint tool. */
export type FittingKind = 'reducer' | 'reducingTee' | 'cap' | 'crossing' | 'cut';

/** How a tie-in connects to the existing line. */
export type TieInType = 'cold cut' | 'hot tap' | 'flanged' | 'welded';

export type ValvePosition = 'open' | 'closed' | 'locked closed' | 'locked open';

/**
 * A position on a drawing page in PDF points (1/72 inch), measured from the
 * top-left corner of the page with y increasing downwards, so it maps directly
 * onto the SVG overlay at any zoom. Flipped to PDF's bottom-left origin only at export.
 */
export type Point = { x: number; y: number };

export type Markup = {
  id: string;
  type: MarkupType;
  /** 1-based page number in the drawing. */
  page: number;
  /**
   * Symbols use one point; boundary, purgeRoute, scope and newLine are polylines. A callout has
   * two: the arrow tip, then the top-left corner of its text box. A removal has two
   * opposite corners of its box.
   */
  points: Point[];
  /** Auto-numbered per type: B1.., V1.., D1.., F1, PI-101.., PR-101.., MV-1.., J-001.., N1.. */
  tag: string;
  /** Callout: the note printed on the drawing. Off-sheet connector: the drawing or sheet it continues on. */
  text?: string;
  /** Off-sheet connector: the page of this drawing the line continues on. Unset: another drawing. */
  toPage?: number;
  /** Off-sheet connector: the line number it carries to the other sheet. */
  line?: string;
  /** Nominal size in inches as typed (16, 1-1/2): new pipe, fittings, new valve, double block and bleed, tie-in. */
  size?: string;
  /** Second size in inches: reducer small end, tee branch, or the bleed of a double block and bleed. */
  size2?: string;
  /** Fitting only: which fitting or line mark. */
  fitting?: FittingKind;
  /** Tie-in only: how it connects to the existing line. */
  tieInType?: TieInType;
  /** Callout only: yellow box, for an item that needs attention. */
  highlight?: boolean;
  /** Valve, or double block and bleed (both block valves). */
  valvePosition?: ValvePosition;
  /**
   * Valve or double block and bleed: its line-up number (v12) when typed by the engineer or
   * frozen when the pack was approved. Unset: numbered automatically in placement order.
   */
  lineupNo?: string;
  /**
   * Valve imported from an engineer's drawing with no green or red fill on it: its open or
   * closed state was not marked, so it is set closed until someone checks it. Cleared once
   * the position is set.
   */
  positionUnmarked?: boolean;
  /** Valve only: new work, placed with the design change tools. Listed as a new valve and in the take-off. */
  isNew?: boolean;
  /**
   * Valve, blind or double block and bleed: the id of the tie-in it isolates, for the
   * isolation list. A double block and bleed without one isolates the nearest tie-in on its sheet.
   */
  isolates?: string;
  sectionId?: string;
  notes?: string;
  /** The tag was typed by the engineer or read from the drawing, so renumbering leaves it alone. */
  tagLocked?: boolean;
  /**
   * Symbol rotation in degrees, clockwise. 0 or 90 for symbols that look the same either way
   * along the pipe (valves, blinds, joints); 0, 90, 180 or 270 for ones with a direction
   * (reducer, tee, cap, off-sheet connector).
   */
  rotation?: number;
  /** Imported from the engineer's own comments on the drawing: the reference the AI's suggestions are scored against. */
  imported?: boolean;
  /** Placed by "Mark up for me" from the AI drawing register, not yet accepted by an engineer. */
  aiDraft?: boolean;
  /**
   * The revision the markup was added in, when that was after the first issue. It then
   * carries a triangle with this letter on the drawing, clouded while the revision is current.
   */
  rev?: string;
};
