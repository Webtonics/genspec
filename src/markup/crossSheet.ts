/**
 * Cross-sheet checks. An off-sheet connector that continues on another page of this
 * drawing must have a connector on that page pointing back, and both should carry the
 * same line. A connector to a drawing outside this file cannot be checked here.
 */
import type { Markup } from '@/model/types';

export type SheetCheckStatus = 'matched' | 'otherDrawing' | 'unnamed' | 'lineDiffers' | 'missing' | 'ownPage' | 'noPage';

export type SheetCheck = {
  status: SheetCheckStatus;
  /** Plain words for the panel, the list and the test pack. */
  label: string;
  /** The connector at the other end, when one was found. */
  partner?: Markup;
};

/** Status colour, as the lists show it. */
export const SHEET_CHECK_TONES: Record<SheetCheckStatus, 'red' | 'amber' | 'green' | 'muted'> = {
  matched: 'green',
  otherDrawing: 'muted',
  unnamed: 'amber',
  lineDiffers: 'amber',
  missing: 'red',
  ownPage: 'red',
  noPage: 'red',
};

/** Problems worth a ring on the drawing. A connector not named yet is still being placed. */
export const isSheetProblem = (status: SheetCheckStatus) => status !== 'matched' && status !== 'otherDrawing' && status !== 'unnamed';

/** Line numbers compared without case or spaces: 16"-SW-4808-03 and 16" -sw-4808-03 are the same line. */
const sameLine = (a?: string, b?: string) => (a ?? '').toUpperCase().replace(/\s+/g, '') === (b ?? '').toUpperCase().replace(/\s+/g, '');

export function checkOffSheet(markups: Markup[], m: Markup, pageCount: number): SheetCheck {
  const to = m.toPage;
  if (!to) {
    return m.text?.trim()
      ? { status: 'otherDrawing', label: 'Other drawing, not checked here' }
      : { status: 'unnamed', label: 'Name the drawing or page it continues on' };
  }
  if (to === m.page) return { status: 'ownPage', label: 'Points to its own page' };
  if (to > pageCount) return { status: 'noPage', label: `Page ${to} is not in this drawing` };

  const ends = markups.filter((c) => c.type === 'offSheet' && c.page === to && c.toPage === m.page);
  if (ends.length === 0) return { status: 'missing', label: `No connector on page ${to} points back here` };
  const matched = (partner: Markup): SheetCheck => ({ status: 'matched', label: `Matches ${partner.tag} on page ${to}`, partner });
  if (!m.line?.trim()) return matched(ends[0]);
  // Pair by line when several lines cross between the same two pages; an end with no line named still pairs.
  const end = ends.find((c) => sameLine(c.line, m.line)) ?? ends.find((c) => !c.line?.trim());
  if (end) return matched(end);
  if (ends.length === 1) {
    return { status: 'lineDiffers', label: `Line differs from ${ends[0].tag} on page ${to} (${ends[0].line})`, partner: ends[0] };
  }
  return { status: 'missing', label: `No connector on page ${to} carries line ${m.line}` };
}
