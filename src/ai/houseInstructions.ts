/**
 * The house practice as instructions for the AI that reads a drawing, assembled per test
 * type from the profile in Settings. It shapes which points the AI proposes and why; it
 * never carries test pressures, which stay with the deterministic calculations.
 *
 * The worked example is distilled from a real marked-up pack: the kinds of points and the
 * reasons for them only, with no client, tag or drawing details.
 */
import type { Medium } from '@/model/types';
import type { HousePractice } from '@/rules/housePractice';

/** Longest instruction text sent, so a long profile cannot crowd out the drawing. */
export const MAX_HOUSE_INSTRUCTIONS = 4000;

const NITROGEN_EXAMPLE = [
  'Worked example, a nitrogen leak test pack across three sheets:',
  '- Every line inside the pack was highlighted as the scope, across all three sheets.',
  '- Every valve inside the pack was numbered for the line-up and shown open or closed for the test.',
  '- Spades were installed wherever the pack met piping or equipment outside it, including at each relief valve; a blind closed an open flange.',
  '- One nitrogen injection point near one end of the pack, and a vent point at the far end, left open during venting.',
  '- Instrument points at both ends of the pack.',
  '- Notes asked for access (scaffold) to the flanges to be probed for leaks.',
].join('\n');

const HYDROTEST_EXAMPLE = [
  'Typical hydrotest pack:',
  '- The scope is every line between the test limits; valves inside it are numbered for the line-up.',
  '- Spades where the pack meets piping or equipment that must not see test pressure, and at every relief valve.',
  '- A vent at each high point, a drain at each low point, the fill at a low point near one end.',
  '- Gauges at both ends and at the fill point; one recorder where the pressure is held and read.',
].join('\n');

/** The instructions for one job's test type. */
export function houseInstructions(hp: HousePractice, medium: Medium): string {
  const nitrogen = medium === 'nitrogen';
  const use = hp.pointUse;
  const line = (label: string, text: string) => (text.trim() ? `- ${label}: ${text.trim()}` : null);
  const lines = [
    `House practice of this contractor. Follow it when proposing suggestions. Test type: ${nitrogen ? 'nitrogen leak test' : medium === 'air' ? 'pneumatic test with air' : 'hydrotest with inhibited water'}.`,
    'When each point is used:',
    line('Spade (suggest as blind)', use.spade),
    line('Blind', use.blind),
    line('Vent', use.vent),
    nitrogen ? null : line('Drain', use.drain),
    nitrogen ? line('Nitrogen injection point (suggest as fill)', use.injection) : line('Fill point', use.fill),
    line('Gauge', use.gauge),
    line('Recorder', use.recorder),
    line('Valve', use.valve),
    '',
    nitrogen ? NITROGEN_EXAMPLE : HYDROTEST_EXAMPLE,
  ].filter((l): l is string => l !== null);
  return lines.join('\n').slice(0, MAX_HOUSE_INSTRUCTIONS);
}
