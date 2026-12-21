import { matchPath } from 'react-router-dom';
import type { JobPageKey } from '@/navigation';

/** Every screen that has a guide: the job pages, plus the dashboard and settings. */
export type HelpPageKey = 'dashboard' | 'settings' | JobPageKey;

/**
 * A plain-English guide to one screen, for someone who has never seen a test pack:
 * what the page is for, how to use it step by step, and what to look out for.
 */
export type PageGuide = {
  title: string;
  /** One or two sentences: what this page is for. */
  purpose: string;
  steps: string[];
  /** Things worth checking, or common mistakes. */
  lookFor?: string[];
  /** Glossary ids of the words this page uses most. */
  terms: string[];
};

export const PAGE_GUIDES: Record<HelpPageKey, PageGuide> = {
  dashboard: {
    title: 'Jobs',
    purpose:
      'Every job GenSpec holds, one card each. A job is one pressure test (or a set of them) on one pipeline, and everything GenSpec produces for it is built from that job.',
    steps: [
      'Open a demo job to look around: the export line job has a drawing, test sections and markups ready.',
      'Press Demo mode for a guided walk through every page, with buttons that do each step for you.',
      'Press New job to start your own. You will land on Job setup to fill in the details.',
      'Each card shows the status: FOR REVIEW until an engineer approves, then APPROVED with their name.',
    ],
    lookFor: [
      'The coloured chip on a card is the worst calculation flag for that job. RED means a test section is set up unsafely.',
      'Everything is saved in this browser only. Clearing the browser data removes your jobs.',
    ],
    terms: ['testPack', 'testSection', 'forReview', 'flags'],
  },
  setup: {
    title: 'Job setup',
    purpose:
      'The facts about the job: who it is for, what fills the pipe, which standard applies, and the size, pressure and height of each length of pipe being tested. Every calculation and document uses these numbers.',
    steps: [
      'Fill in the job title, client and job number. They appear in every title block.',
      'Pick the test medium (water for a hydrotest) and the governing code. The code sets how hard and how long the pipe is tested.',
      'Add a test section for each length tested on its own. Give it a name such as TP-012.',
      'Pick the pipe size (NPS): the outside diameter fills in for you. Then type the wall thickness and length.',
      'Type the design pressure and the max allowable test pressure from the line list or the engineer.',
      'Type the heights of the highest and lowest points of the section. They decide how much extra pressure the low point sees.',
    ],
    lookFor: [
      'Numbers come from the client documents, not guesses. If you do not know one, leave the demo value and mark it for the engineer to check.',
      'Changes save as you type and flow straight into the calculations and test pack.',
    ],
    terms: ['medium', 'code', 'testSection', 'nps', 'od', 'wt', 'designPressure', 'maxAllowable', 'highLow', 'hold'],
  },
  markup: {
    title: 'Markup studio',
    purpose:
      "Where you draw the test set-up on the client's drawing: what is inside the test, where it is sealed off, where water goes in and out, and where the gauges go. The client drawing is never changed; your markups sit on top.",
    steps: [
      'Choose a tool in the toolbar along the top. Hover over a tool to see what it does and its keyboard letter.',
      'Draw the test boundary: click around everything being tested, then double-click to finish. It shows as a red cloud.',
      'Place a blind wherever a pipe leaves the boundary, so the test pressure stays inside.',
      'Place a vent at each high point (to let air out) and a drain at each low point (to empty the water).',
      'Place the fill point where the pump hose connects, then the pressure gauges and recorder.',
      'Click a valve on the drawing to mark it. Click it again with the valve tool to switch it between open and closed.',
      'Click any markup with the Select tool to see and edit its details in the panel on the right. Ctrl+Z undoes.',
    ],
    lookFor: [
      'Every place a pipe crosses the boundary needs a blind or a closed valve, or the test pressure escapes.',
      'Vents belong at high points and drains at low points. The heights are on the Job setup page.',
      'The Design change tool set is for redlines (new and removed pipe), not test packs.',
      'Markups suggested by AI have a dashed outline. Each must be accepted by an engineer before approval.',
    ],
    terms: ['boundary', 'blind', 'vent', 'drain', 'fill', 'gauge', 'recorder', 'valve', 'joint', 'redline', 'aiDraft'],
  },
  lists: {
    title: 'Lists',
    purpose:
      'The tables the site crew works from, built automatically from your markups. Place a blind on the drawing and it appears in the blind list; delete it and it goes.',
    steps: [
      'Pick a list from the tabs along the top.',
      'Fill in the extra columns the crew needs, such as blind sizes, gauge calibration certificates, or valve positions for each stage.',
      'Use the button at the end of a row to jump to that item on the drawing in the Markup studio.',
      'Export to Excel when you need to send a list on its own. The five test lists are also printed in the test pack PDF.',
    ],
    lookFor: [
      'An empty list means nothing of that kind is marked up yet. Go back to the Markup studio to add it.',
      'The valve line-up must say open or closed for every valve at every stage. Ask the engineer if unsure.',
      'Gauges and recorders need a calibration certificate that is still in date on the test day.',
    ],
    terms: ['blind', 'lineup', 'jointRegister', 'calibration', 'locked', 'revision'],
  },
  calculations: {
    title: 'Calculations',
    purpose:
      'Works out how much water each section holds, how long it takes to fill, and what pressure each end of the pipe will see. It warns you if the test would put too much pressure on the lowest point.',
    steps: [
      'Read the summary table first: one row per test section, with a flag at the end.',
      'Click a section name to jump to its full working: every formula and every number that went in.',
      'Look at the elevation sketch: it shows the high point and low point with their pressures.',
      'Change the pump or nitrogen settings in the Calculation basis card if this job uses different equipment.',
    ],
    lookFor: [
      'GREEN is fine. AMBER means within 5% of the limit: check with the engineer. RED means the test must not go ahead as set up.',
      'The low point always sees more pressure than the high point, because of the weight of the water above it.',
      'All numbers come from fixed formulas, never AI. If one looks wrong, check the inputs on Job setup.',
    ],
    terms: ['volume', 'fillTime', 'testPressure', 'staticHead', 'highLow', 'maxAllowable', 'flags', 'margin', 'showWorking'],
  },
  spread: {
    title: 'Spread diagrams',
    purpose:
      'Draws the temporary equipment for the job (pump, hoses, nitrogen unit, gauges) and how it connects to the pipe, so the crew knows what to bring and how to hook it up.',
    steps: [
      'Choose a template: flooding and hydrotest, nitrogen purge, or dewatering.',
      'Adjust the settings beside it, such as the pump or the number of gauges.',
      'Download the diagram as a PNG picture or an SVG drawing, to send with the test pack.',
    ],
    lookFor: [
      'The layout follows fixed rules, so the same settings always give the same drawing.',
      'Volumes on the nitrogen spread come from the Calculations page.',
    ],
    terms: ['spread', 'spreadDiagram', 'isaBubble', 'flooding', 'nitrogenPurge', 'oxygenTarget', 'packing', 'dewatering', 'pig'],
  },
  'test-pack': {
    title: 'Test pack',
    purpose:
      'Puts everything into one PDF for the site: cover sheet, marked-up drawing, calculations, all the lists and the sign-off sheet. It stays marked FOR REVIEW until an engineer approves it.',
    steps: [
      'Press Generate test pack. The PDF downloads and its pages appear as thumbnails.',
      'Look through the pages. If something is wrong, fix it on the page it came from, then press Job changed, refresh.',
      'When the engineer is happy, they type their name in the approval box and approve. Every title block then shows APPROVED with their name and the date.',
      'If the client sends comments, record them under Client comment. The revision letter goes up and the job goes back to FOR REVIEW.',
    ],
    lookFor: [
      'Approval is for the engineer only. It cannot be done while AI drafts are still waiting to be accepted.',
      'A RED calculation flag should be resolved before anyone approves.',
    ],
    terms: ['testPack', 'forReview', 'approved', 'titleBlock', 'revision', 'revisionCloud'],
  },
  settings: {
    title: 'Settings',
    purpose:
      'The rules every job uses: test factors and hold periods for each code, the flag limits, nitrogen and pump defaults, the title block, and the house style for markups.',
    steps: [
      'Check each rule table. Values marked Default, confirm with engineer are common standard values, not yet confirmed for this contract.',
      'Edit a value to change it for every job. Individual jobs can still override pump and nitrogen choices on their Calculations page.',
      'Set the title block (company, logo text, drawing number format) once; it goes on every document.',
      'Set the house practice so markups use the colours and tags the engineers are used to.',
    ],
    lookFor: ['Only change rule values on the say-so of the responsible engineer. They change every calculation in every job.'],
    terms: ['ruleDefault', 'testFactor', 'hold', 'code', 'housePractice', 'titleBlock'],
  },
};

/** The guide that belongs to a route, or null when the route has none. */
export function helpKeyForPath(pathname: string): HelpPageKey | null {
  if (pathname === '/') return 'dashboard';
  if (pathname.startsWith('/settings')) return 'settings';
  const page = matchPath('/jobs/:jobId/:page', pathname)?.params.page;
  return page && page in PAGE_GUIDES ? (page as HelpPageKey) : null;
}

/**
 * The big picture, for the Help panel's Basics tab: why pipes are tested, what happens on
 * site, and where each GenSpec page fits in.
 */
export type BasicsSection = { title: string; body: string[]; terms?: string[] };

export const BASICS: BasicsSection[] = [
  {
    title: 'Why new pipelines are tested',
    body: [
      'Before a new pipeline carries oil, gas or water, the owner needs proof that it will not leak or burst. The usual proof is a hydrotest: fill the pipe with water, pump it up to a pressure higher than it will ever see in use, and hold it there for hours.',
      'If the pressure stays steady and nobody finds a leak, the pipe passes. The test is recorded and signed in a test pack, and that record is kept for the life of the pipeline.',
    ],
    terms: ['hydrotest', 'testPack'],
  },
  {
    title: 'What happens on site',
    body: [
      '1. Seal off the section. Blinds are fitted and valves closed at the ends, so only the pipe being tested gets the pressure.',
      '2. Fill it. Water is pumped in at the fill point while vents at the high points let the air out.',
      '3. Pressurise and hold. The pump raises the pressure to the test pressure, then stops. Gauges and a recorder watch it through the hold period.',
      '4. Empty it. The water comes out through the drains, often pushed by a pig, and the pipe is dried.',
      '5. Make it safe. Nitrogen is blown through to push out air and moisture, and the pipe is left full of nitrogen until it is used.',
    ],
    terms: ['blind', 'fill', 'vent', 'hold', 'drain', 'nitrogenPurge'],
  },
  {
    title: 'Why the low point matters',
    body: [
      'Water is heavy. At the bottom of a pipe that goes down a hill, the water is pushed on by all the water above it, so the pressure there is higher than at the top: about 0.1 bar more for every metre of drop.',
      'The test pressure is set at the high point. GenSpec adds the extra at the low point and checks it against the most that part of the pipe is allowed to take. That is what the RED, AMBER and GREEN flags are about.',
    ],
    terms: ['staticHead', 'highLow', 'maxAllowable', 'flags'],
  },
  {
    title: 'How GenSpec fits in',
    body: [
      'Engineers used to draw the test set-up by hand on the client drawing, then type the same blinds, valves and gauges again into each list and spreadsheet. A change on the drawing meant updating everything by hand, and things got missed.',
      'In GenSpec the job is the single source of truth. You describe the pipe once (Job setup) and mark up the drawing once (Markup studio). The lists, calculations, spread diagrams and test pack are all built from that, so they always agree.',
      'An engineer still checks and approves everything. Until they do, every page says FOR REVIEW.',
    ],
    terms: ['markup', 'forReview'],
  },
  {
    title: 'The order to work in',
    body: [
      '1. Job setup: the job details and each test section.',
      '2. Markup studio: upload the drawing and mark up the test.',
      '3. Lists: check the tables and fill in the extra details.',
      '4. Calculations: make sure no section is flagged RED.',
      '5. Spread diagrams: draw the temporary equipment.',
      '6. Test pack: generate the PDF and get it approved.',
    ],
  },
];
