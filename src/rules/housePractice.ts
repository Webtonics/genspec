/**
 * House practice: how this business marks up a test pack, read from the engineers' own
 * marked-up drawings. Every value is a default for an engineer to confirm, and editable
 * in Settings. These are drawing conventions only: test pressures and volumes stay in the
 * deterministic rule tables, never here and never with the AI.
 */

/** Points the profile says when to use, and words the callouts for. */
export type HousePoint = 'blind' | 'spade' | 'vent' | 'drain' | 'fill' | 'injection' | 'gauge' | 'recorder' | 'valve';

export type HousePractice = {
  /**
   * Scope highlight colours, one per test section in the job's order (the first section
   * takes the first colour). The highlight is drawn translucent along the pipe.
   */
  scopeColours: string[];
  /** Valves filled green when open and red when closed. */
  valveColours: boolean;
  /** Line-up number prefix: "v" numbers the valves v1, v2... */
  lineupPrefix: string;
  /** After a pack is issued, a valve added later takes the nearest valve's number and a letter (v41a), so nothing is renumbered. */
  lateSuffix: boolean;
  /** Tag prefix for spades and blinds, one series for both: "SP" gives SP1, SP2... */
  isolationPrefix: string;
  /** Callout wording per point. {tag} is replaced with the point's tag. */
  callouts: Record<Exclude<HousePoint, 'valve' | 'recorder'>, string>;
  /** When each point is used, in plain words: guidance for the engineer and for the AI. */
  pointUse: Record<HousePoint, string>;
};

export const DEFAULT_HOUSE_PRACTICE: HousePractice = {
  scopeColours: ['#C0FF00', '#00D1FF', '#FF7AD9', '#FFB020'],
  valveColours: true,
  lineupPrefix: 'v',
  lateSuffix: true,
  isolationPrefix: 'SP',
  callouts: {
    spade: 'Install a spade {tag}',
    blind: 'Install a blind {tag}',
    vent: 'Vent point {tag}, to be open during venting',
    drain: 'Drain point {tag}',
    fill: 'Fill point {tag}',
    injection: 'Nitrogen injection point {tag}',
    gauge: 'Instrument point {tag}',
  },
  pointUse: {
    spade: 'Between flanges, where the test pack meets plant or piping outside it. Every relief valve on the pack is spaded off.',
    blind: 'On an open end of the test pack, such as a flange left open by a removed spool.',
    vent: 'At every high point, to let air or nitrogen out while filling. Left open during venting.',
    drain: 'At every low point, to empty the line after the test.',
    fill: 'Water fill at a low point connection near one end of the pack.',
    injection: 'Nitrogen injection at a connection near one end of the pack, away from the vent.',
    gauge: 'At both ends of the pack and at the fill or injection point, on a tapping that sees the test pressure.',
    recorder: 'One per test pack, at the end where the pressure is held and read.',
    valve: 'Every valve inside the pack gets a line-up number, its drawing tag kept. Its fill shows its position for the test.',
  },
};

export function makeDefaultHousePractice(): HousePractice {
  return structuredClone(DEFAULT_HOUSE_PRACTICE);
}

/** A stored profile with any field it lacks (saved by an older version) taken from the defaults. */
export function withHouseDefaults(stored: Partial<HousePractice> | undefined): HousePractice {
  const d = makeDefaultHousePractice();
  if (!stored) return d;
  return {
    ...d,
    ...stored,
    callouts: { ...d.callouts, ...stored.callouts },
    pointUse: { ...d.pointUse, ...stored.pointUse },
    scopeColours: stored.scopeColours?.length ? stored.scopeColours : d.scopeColours,
  };
}

/** A callout as worded by the profile: "Install a spade {tag}" for SP3 gives "Install a spade SP3". */
export function calloutText(template: string, tag: string): string {
  return template.replaceAll('{tag}', tag).replace(/\s+/g, ' ').trim();
}

/** The scope colour of the section at this index in the job, repeating when there are more sections than colours. */
export function scopeColour(practice: Pick<HousePractice, 'scopeColours'>, sectionIndex: number): string {
  const colours = practice.scopeColours.length ? practice.scopeColours : DEFAULT_HOUSE_PRACTICE.scopeColours;
  return colours[((sectionIndex % colours.length) + colours.length) % colours.length];
}

/**
 * The house callout for a point, worded by the profile: a blind flange is a blind, any other
 * blind type a spade; a fill point on a nitrogen job is the injection point; gauges and
 * recorders are instrument points. Null for a point the profile has no wording for.
 */
export function houseCallout(
  practice: Pick<HousePractice, 'callouts'>,
  point: { type: string; tag: string },
  context: { medium: string; blindType?: string },
): string | null {
  const key: keyof HousePractice['callouts'] | null =
    point.type === 'blind'
      ? context.blindType === 'Blind flange'
        ? 'blind'
        : 'spade'
      : point.type === 'fill'
        ? context.medium === 'nitrogen'
          ? 'injection'
          : 'fill'
        : point.type === 'gauge' || point.type === 'recorder'
          ? 'gauge'
          : point.type === 'vent' || point.type === 'drain'
            ? point.type
            : null;
  if (!key) return null;
  const text = calloutText(practice.callouts[key], point.tag);
  return text || null;
}
