import { MARKUP_TYPE_LABELS } from '@/model/options';
import type { MarkupType } from '@/model/types';
import type { Tool, ToolSet } from './studioStore';

export type ToolDef = {
  tool: Tool;
  label: string;
  short: string;
  key: string;
  hint: string;
  /** The hint for touch screens: tap instead of click, no keyboard. */
  touchHint: string;
};

const label = (tool: Tool) => (tool === 'select' ? 'Select' : tool === 'pan' ? 'Pan' : MARKUP_TYPE_LABELS[tool]);

const def = (tool: Tool, short: string, key: string, hint: string, touchHint?: string): ToolDef => ({
  tool,
  label: label(tool),
  short,
  key,
  hint,
  touchHint: touchHint ?? hint.replace(/\bClick/g, 'Tap').replace(/\bclick/g, 'tap'),
});

/** Select and pan, first in both tool sets. */
const NAVIGATE: ToolDef[] = [
  def(
    'select',
    'Select',
    'V',
    'Click a markup to select it, drag to move it. Delete removes it.',
    'Tap a markup to select it, drag it to move it. Drag the drawing to pan, pinch to zoom.',
  ),
  def('pan', 'Pan', 'H', 'Drag to pan. Hold Space to pan with any tool. Ctrl and scroll to zoom.', 'Drag to pan, pinch to zoom.'),
];

/** Notes, last in both tool sets. */
const ANNOTATE: ToolDef[] = [
  def(
    'callout',
    'Note',
    'N',
    'Click the item the note is about, then click where the note goes. Type it in the panel.',
    'Tap the item the note is about, then tap where the note goes. Type it in the panel.',
  ),
];

/** Test pack tools: limits, isolations, vents and drains, instruments. */
const TEST_GROUPS: ToolDef[][] = [
  [
    def(
      'boundary',
      'Boundary',
      'L',
      'Click around the test limit to add points. Double-click or Enter to finish, Esc to cancel.',
      'Tap around the test limit to add points, then tap Finish.',
    ),
    def(
      'scope',
      'Scope',
      'W',
      'Click along each pipe in the test pack to highlight it in the section colour. Double-click or Enter to finish, Esc to cancel.',
      'Tap along each pipe in the test pack to highlight it, then tap Finish.',
    ),
    def(
      'purgeRoute',
      'Purge',
      'P',
      'Click along the purge route in flow order. Double-click or Enter to finish, Esc to cancel.',
      'Tap along the purge route in flow order, then tap Finish.',
    ),
  ],
  [
    def('blind', 'Blind', 'B', 'Click on the line to place a spectacle blind.'),
    def('vent', 'Vent', 'E', 'Click on the line to place a vent.'),
    def('drain', 'Drain', 'D', 'Click on the line to place a drain.'),
    def('fill', 'Fill', 'F', 'Click where the fill hose connects.'),
    def(
      'valve',
      'Valve',
      'X',
      'Click a valve on the drawing to mark it: its tag is read from the drawing. Click a marked valve to toggle open or closed.',
    ),
    def('joint', 'Joint', 'J', 'Click on a flanged joint to add it to the joint register.'),
  ],
  [
    def('gauge', 'Gauge', 'G', 'Click where a temporary pressure gauge connects.'),
    def('recorder', 'Recorder', 'C', 'Click where a temporary pressure recorder connects.'),
  ],
];

/** Design change (redline) tools: new and removed pipe, fittings, isolations, connections. */
const CHANGE_GROUPS: ToolDef[][] = [
  [
    def(
      'newLine',
      'New pipe',
      'A',
      'Click along the new pipe to add points. Double-click or Enter to finish, Esc to cancel. Set its size and line number in the panel.',
      'Tap along the new pipe, then tap Finish. Set its size and line number in the panel.',
    ),
    def(
      'newMark',
      'New mark',
      'M',
      'Click on an existing line to mark it as newly constructed: a red dot on two bars, as the engineers draw it. R turns it.',
    ),
    def(
      'removal',
      'Remove',
      'S',
      'Click two opposite corners around what is removed. It is hatched over, so it stays readable.',
    ),
  ],
  [
    def('fitting', 'Fitting', 'T', 'Choose the fitting in the bar over the drawing, then click on the line to place it. R turns it.'),
    def(
      'valve',
      'Valve',
      'X',
      'Click on the line to place a new valve. Set its size in the panel: it joins the new valve list and the take-off.',
    ),
    def('dbb', 'DBB', 'K', 'Click on the line to place a double block and bleed: two block valves with a bleed between, as one isolation.'),
  ],
  [
    def('tieIn', 'Tie-in', 'I', 'Click the point where the new work connects to the existing line.'),
    def('offSheet', 'Off-sheet', 'O', 'Click where a line leaves the sheet, then type the drawing it continues on in the panel.'),
  ],
];

export type ToolSetDef = { set: ToolSet; label: string; short: string; groups: ToolDef[][] };

export const TOOL_SETS: ToolSetDef[] = [
  { set: 'test', label: 'Test pack', short: 'Test', groups: TEST_GROUPS },
  { set: 'change', label: 'Design change', short: 'Change', groups: CHANGE_GROUPS },
];

/** Toolbar groups for a tool set, in order: select and pan, the set's tools, notes. */
export const toolGroups = (set: ToolSet): ToolDef[][] => [NAVIGATE, ...(TOOL_SETS.find((s) => s.set === set)?.groups ?? []), ANNOTATE];

const ALL_TOOLS = [...NAVIGATE, ...TEST_GROUPS.flat(), ...CHANGE_GROUPS.flat(), ...ANNOTATE];

/**
 * Every tool once, in toolbar order. Keys are single-letter shortcuts and work whichever
 * set is shown. The valve tool is in both sets: in the design change set it places a new valve.
 */
export const TOOLS: ToolDef[] = ALL_TOOLS.filter((t, i) => ALL_TOOLS.findIndex((u) => u.tool === t.tool) === i);

/** Markup types of a tool set, in toolbar order, with notes. */
export const setMarkupTypes = (set: ToolSet) =>
  toolGroups(set)
    .flat()
    .map((t) => t.tool)
    .filter((t): t is MarkupType => t !== 'select' && t !== 'pan');

export const TOOL_BY_KEY: Record<string, Tool> = Object.fromEntries(TOOLS.map((t) => [t.key, t.tool]));

/** A tool's definition as a tool set shows it: the valve tool's hint differs between sets. */
export const toolDef = (tool: Tool, set?: ToolSet) =>
  (set && toolGroups(set).flat().find((t) => t.tool === tool)) || TOOLS.find((t) => t.tool === tool) || TOOLS[0];
