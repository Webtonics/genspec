/**
 * The house practice applied to one job's drawing: how valves are filled, each valve's
 * line-up number and each test section's scope colour. The studio and the test pack both
 * draw from this, so the export matches the screen.
 */
import type { JobCalc } from '@/calc';
import type { Job, Markup } from '@/model/types';
import { type HousePractice, scopeColour } from '@/rules/housePractice';
import { jobLineupNumbers } from './lineup';

/** Band width of the scope highlight along the pipe, in points before the drawing's symbol size. */
export const SCOPE_WIDTH = 7;

export type HouseStyle = {
  valveColours: boolean;
  /** Line-up number by valve markup id. */
  lineup: Map<string, string>;
  /** Scope highlight colour by test section id. */
  scopeColours: Map<string, string>;
  /** Colour for a scope line not yet in a section. */
  scopeDefault: string;
};

/** No house style: plain symbols, no line-up numbers. */
export const PLAIN_STYLE: HouseStyle = { valveColours: false, lineup: new Map(), scopeColours: new Map(), scopeDefault: '#C0FF00' };

export function houseStyle(job: Pick<Job, 'markups' | 'sections' | 'status' | 'history'>, hp: HousePractice): HouseStyle {
  return {
    valveColours: hp.valveColours,
    lineup: jobLineupNumbers(job, { prefix: hp.lineupPrefix, lateSuffix: hp.lateSuffix }),
    scopeColours: new Map(job.sections.map((s, i) => [s.id, scopeColour(hp, i)])),
    scopeDefault: scopeColour(hp, 0),
  };
}

/** The highlight colour for a scope line in its section; the first house colour when it has none. */
export function scopeColourFor(style: HouseStyle, sectionId?: string): string {
  return (sectionId && style.scopeColours.get(sectionId)) || style.scopeDefault;
}

export type ScopeLegendEntry = { sectionId?: string; name: string; colour: string; /** Calculated test pressure at the high point, barg. */ highPointBarg?: number };

/**
 * The test packs highlighted among these markups, for the legend: each section's name,
 * scope colour and calculated test pressure (from the deterministic calculations).
 */
export function scopeLegend(job: Pick<Job, 'sections'>, markups: Markup[], calc: JobCalc, style: HouseStyle): ScopeLegendEntry[] {
  const ids = [...new Set(markups.filter((m) => m.type === 'scope').map((m) => m.sectionId))];
  return ids.map((id) => {
    const section = job.sections.find((s) => s.id === id);
    return {
      sectionId: id,
      name: section?.name ?? 'No test section',
      colour: scopeColourFor(style, id),
      highPointBarg: calc.sections.find((c) => c.sectionId === id)?.values.highPointBarg,
    };
  });
}
