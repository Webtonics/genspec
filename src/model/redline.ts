/**
 * A redline feeds the test pack: each new line on it can become a test section, with its
 * size and length, and the items placed on that line (tie-ins, new valves, joints...)
 * join the same section, so they land in its lists and calculations.
 */
import { fmtValue } from '@/lib/format';
import { newLineAt } from '@/markup/ops';
import { parseNps, standardOd, standardWall } from '@/rules/pipeSizes';
import { makeSection, nextSectionName } from './factory';
import type { Job, Markup, MarkupType, TestSection } from './types';

/** Newly constructed lines: new pipe drawn on the redline, and existing lines marked new. */
export const NEW_LINE_TYPES: readonly MarkupType[] = ['newLine', 'newMark'];

/** The list fields saved per markup (the new line list keeps each line's length there). */
type Fields = Record<string, Record<string, string> | undefined>;

export type RedlineLine = {
  markup: Markup;
  /** Nominal size in inches, read from the size typed on the markup. */
  nps?: number;
  /** Length in metres, from the new line list. */
  lengthM?: number;
  /** The test section the line is in. */
  section?: TestSection;
};

/** A length typed in the new line list, in metres: "85", "1,250" or "85.5". */
export function parseLength(text: string | undefined): number | undefined {
  const s = (text ?? '').replace(/,/g, '').replace(/\s*m$/i, '').trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return n > 0 ? n : undefined;
}

/** Every new line on the redline, with its size, length and test section. */
export function redlineLines(job: Job, fields: Fields): RedlineLine[] {
  return job.markups
    .filter((m) => NEW_LINE_TYPES.includes(m.type))
    .map((m) => ({
      markup: m,
      nps: parseNps(m.size),
      lengthM: parseLength(fields[m.id]?.lengthM),
      section: job.sections.find((s) => s.id === m.sectionId),
    }));
}

/**
 * The section values that follow from the new lines in it: the size of the first line
 * with one (and the standard outside diameter and STD wall for it when the size changes),
 * and the lines' total length once every one of them has a length.
 */
export function sectionFromLines(lines: RedlineLine[], current?: TestSection): Partial<TestSection> {
  const patch: Partial<TestSection> = {};
  const nps = lines.find((l) => l.nps !== undefined)?.nps;
  if (nps !== undefined && nps !== current?.nps) {
    patch.nps = nps;
    const od = standardOd(nps);
    const wt = standardWall(nps);
    if (od !== undefined) patch.odMm = od;
    if (wt !== undefined) patch.wtMm = wt;
  }
  if (lines.length > 0 && lines.every((l) => l.lengthM !== undefined)) {
    const total = Math.round(lines.reduce((sum, l) => sum + (l.lengthM ?? 0), 0) * 1000) / 1000;
    if (total !== current?.lengthM) patch.lengthM = total;
  }
  return patch;
}

/**
 * Where a section and the new lines in it disagree, in plain words. Empty when they agree,
 * or when nothing on the lines says otherwise (no size or length typed yet).
 */
export function lineDifferences(section: TestSection, lines: RedlineLine[]): string[] {
  const patch = sectionFromLines(lines, section);
  const out: string[] = [];
  const sizes = [...new Set(lines.flatMap((l) => (l.nps !== undefined ? [l.nps] : [])))];
  if (sizes.length > 1) out.push(`its new lines are ${sizes.map((n) => `${fmtValue(n)} in`).join(' and ')}, one size per section`);
  if (patch.nps !== undefined) out.push(`the line is ${fmtValue(patch.nps)} in, the section ${fmtValue(section.nps)} in`);
  if (patch.lengthM !== undefined) {
    const what = lines.length > 1 ? `its new lines add up to ${fmtValue(patch.lengthM)} m` : `the line is ${fmtValue(patch.lengthM)} m`;
    out.push(`${what}, the section ${fmtValue(section.lengthM)} m`);
  }
  return out;
}

/**
 * Adds a test section for each of the given new lines that is not in one yet, named on
 * from the job's sections (TP-013...). Each line, and every item placed on it that has no
 * section, is put in its new section. Design pressure, elevations and hold stay for the
 * engineer to enter; a line with no length typed starts at 0 m, so the calculations ask for it.
 */
export function addSectionsFromLines(
  job: Job,
  lineIds: string[],
  fields: Fields,
): { sections: TestSection[]; markups: Markup[]; added: TestSection[] } {
  const sections = [...job.sections];
  const sectionByLine = new Map<string, string>();
  const added: TestSection[] = [];
  for (const line of redlineLines(job, fields)) {
    if (!lineIds.includes(line.markup.id) || line.section) continue;
    const section = makeSection(nextSectionName(sections), {
      lengthM: 0,
      designPressureBarg: 0,
      maxAllowableTestBarg: 0,
      ...sectionFromLines([line]),
    });
    sections.push(section);
    added.push(section);
    sectionByLine.set(line.markup.id, section.id);
  }
  if (added.length === 0) return { sections: job.sections, markups: job.markups, added };

  const markups = job.markups.map((m) => {
    const own = sectionByLine.get(m.id);
    if (own) return { ...m, sectionId: own };
    if (m.sectionId || m.points.length !== 1) return m;
    const line = newLineAt(job.markups, m);
    const onLine = line && sectionByLine.get(line.id);
    return onLine ? { ...m, sectionId: onLine } : m;
  });
  return { sections, markups, added };
}
