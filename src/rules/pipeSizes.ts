/**
 * Outside diameter (mm) by nominal pipe size (in), from ASME B36.10M. Used to
 * fill in the OD when a section's NPS is chosen; the engineer can still override it.
 */
export const NPS_OD_MM: Record<number, number> = {
  0.5: 21.3,
  0.75: 26.7,
  1: 33.4,
  1.5: 48.3,
  2: 60.3,
  3: 88.9,
  4: 114.3,
  6: 168.3,
  8: 219.1,
  10: 273.1,
  12: 323.9,
  14: 355.6,
  16: 406.4,
  18: 457,
  20: 508,
  24: 610,
  28: 711,
  30: 762,
  32: 813,
  36: 914,
  40: 1016,
  42: 1067,
  48: 1219,
};

export const standardOd = (nps: number): number | undefined => NPS_OD_MM[nps];

/** The NPS whose standard outside diameter is within `toleranceMm` of `odMm`, if any. */
export function npsForOd(odMm: number, toleranceMm = 0.15): number | undefined {
  let best: number | undefined;
  let bestDiff = toleranceMm;
  for (const [nps, od] of Object.entries(NPS_OD_MM)) {
    const diff = Math.abs(od - odMm);
    if (diff <= bestDiff) {
      best = Number(nps);
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Standard weight (STD) wall thickness (mm) by nominal pipe size (in), from ASME B36.10M.
 * Used for a test section made from a new line on a redline, until the pipe class gives
 * the real schedule. Default, confirm with engineer.
 */
export const NPS_STD_WT_MM: Record<number, number> = {
  0.5: 2.77,
  0.75: 2.87,
  1: 3.38,
  1.5: 3.68,
  2: 3.91,
  3: 5.49,
  4: 6.02,
  6: 7.11,
  8: 8.18,
  10: 9.27,
  12: 9.53,
  14: 9.53,
  16: 9.53,
  18: 9.53,
  20: 9.53,
  24: 9.53,
  28: 9.53,
  30: 9.53,
  32: 9.53,
  36: 9.53,
  40: 9.53,
  42: 9.53,
  48: 9.53,
};

export const standardWall = (nps: number): number | undefined => NPS_STD_WT_MM[nps];

/**
 * A nominal size as typed on a markup, in inches: 16, 16", 1-1/2, 3/4 or 1.5. Undefined
 * when it is blank or not a size.
 */
export function parseNps(size: string | undefined): number | undefined {
  const s = (size ?? '').trim().replace(/(″|"|in(ch(es)?)?)$/i, '').trim();
  const mixed = /^(\d+)(?:-|\s+)(\d+)\/(\d+)$/.exec(s);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = /^(\d+)\/(\d+)$/.exec(s);
  if (fraction) return Number(fraction[2]) > 0 ? Number(fraction[1]) / Number(fraction[2]) : undefined;
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return n > 0 ? n : undefined;
}
