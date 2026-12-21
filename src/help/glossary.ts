import type { MarkupType } from '@/model/types';

/**
 * Plain-English meanings of the engineering words GenSpec uses, for readers who are not
 * piping engineers. Shown in the Help panel's glossary and in the pop-ups on underlined words.
 */
export type GlossaryEntry = {
  id: string;
  term: string;
  /** Other names or abbreviations people use for it, also matched by search. */
  aka?: string[];
  /** What it is, in everyday words. */
  plain: string;
  /** Why it matters on a test, when that is not obvious from the meaning. */
  why?: string;
  /** Ids of related entries. */
  related?: string[];
};

export const GLOSSARY: GlossaryEntry[] = [
  // The big picture
  {
    id: 'precommissioning',
    term: 'Pre-commissioning',
    plain:
      'The checks and preparation done on a new pipeline after it is built and before it is put into use: cleaning, filling, pressure testing, emptying, drying and filling with nitrogen.',
    related: ['hydrotest', 'flooding', 'dewatering', 'nitrogenPurge'],
  },
  {
    id: 'hydrotest',
    term: 'Hydrotest',
    aka: ['hydrostatic test', 'pressure test'],
    plain:
      'Filling a pipe with water, pumping the pressure up higher than it will ever see in service, then holding it there for a set time. If the pressure holds and nothing leaks, the pipe is proved strong and tight.',
    why: 'Water is used because it hardly compresses, so if something does fail very little energy is released. A gas test is far more dangerous.',
    related: ['testPressure', 'hold', 'testSection'],
  },
  {
    id: 'pneumatic',
    term: 'Pneumatic test',
    plain: 'A pressure test done with air or nitrogen instead of water. Used only when water cannot be, because compressed gas stores a lot of energy.',
    related: ['hydrotest', 'medium'],
  },
  {
    id: 'medium',
    term: 'Test medium',
    plain: 'What fills the pipe during the test: inhibited water for a hydrotest, or nitrogen or air for a pneumatic test.',
    related: ['inhibitedWater', 'pneumatic'],
  },
  {
    id: 'inhibitedWater',
    term: 'Inhibited water',
    plain: 'Water treated with chemicals that slow down rust and bacteria, because it can sit inside the pipe for weeks.',
  },
  {
    id: 'testPack',
    term: 'Test pack',
    plain:
      'The bundle of documents for one test: the marked-up drawing, the lists, the calculations and the sign-off sheets. The site crew works from it and signs it off step by step.',
    why: 'It is the record that the test was planned, done and checked properly. GenSpec builds the whole pack from the job.',
    related: ['testSection', 'forReview'],
  },
  {
    id: 'testSection',
    term: 'Test section',
    aka: ['test package', 'TP'],
    plain:
      'One length of pipe that is tested in one go, sealed off at each end. A job can have several sections, each with its own name such as TP-012.',
    related: ['boundary', 'blind'],
  },
  {
    id: 'pid',
    term: 'P&ID',
    aka: ['piping and instrumentation diagram', 'drawing'],
    plain:
      "The client's diagram of the pipes, valves and instruments. It shows how everything connects, a bit like a metro map, not exact positions or lengths.",
    related: ['markup', 'titleBlock'],
  },
  {
    id: 'markup',
    term: 'Markup',
    plain:
      'Notes and symbols drawn on top of the drawing to show how the test is set up. In GenSpec they sit on their own layer, so the client drawing itself is never changed.',
    related: ['pid', 'tag'],
  },
  {
    id: 'tag',
    term: 'Tag',
    plain:
      'The short label on each item, such as SP1, V1 or PI-101. GenSpec numbers them for you and renumbers them neatly when items are deleted. Valve tags are read off the drawing.',
  },

  // Markup symbols
  {
    id: 'boundary',
    term: 'Test boundary',
    aka: ['test limit'],
    plain:
      'The red cloud drawn around everything included in the test. Everything inside it gets pressurised. Where pipes cross the cloud they must be sealed with a blind or a closed valve.',
    related: ['blind', 'scope', 'testSection'],
  },
  {
    id: 'scope',
    term: 'Test pack scope',
    plain: 'The pipes in a test highlighted in that section\'s colour, so it is clear at a glance which lines belong to which test.',
    related: ['boundary'],
  },
  {
    id: 'blind',
    term: 'Blind',
    aka: ['spade', 'spectacle blind', 'SP'],
    plain:
      'A solid steel plate fitted between two pipe flanges to seal the pipe off completely. A spectacle blind has a solid half and an open half joined like a pair of glasses, so it can be swung round instead of removed.',
    why: 'Blinds stop the test pressure reaching equipment that must not be tested, such as pumps or vessels.',
    related: ['boundary', 'joint'],
  },
  {
    id: 'vent',
    term: 'Vent',
    plain: 'A small valve at a high point of the pipe. It lets the air out while the pipe fills with water.',
    why: 'Trapped air squashes under pressure and makes the pressure reading unreliable, so it must all come out before the test.',
    related: ['highLow', 'drain'],
  },
  {
    id: 'drain',
    term: 'Drain',
    plain: 'A small valve at a low point of the pipe, used to empty the water out after the test.',
    related: ['vent', 'dewatering'],
  },
  {
    id: 'fill',
    term: 'Fill point',
    plain: 'Where the hose from the temporary pump connects to fill the pipe with water.',
    related: ['fillTime', 'spread'],
  },
  {
    id: 'gauge',
    term: 'Pressure gauge',
    aka: ['PI', 'pressure indicator'],
    plain:
      'A dial that shows the pressure. A temporary, recently calibrated gauge is fitted for the test. PI stands for pressure indicator, which is why gauges are tagged PI-101, PI-102 and so on.',
    related: ['calibration', 'recorder', 'isaBubble'],
  },
  {
    id: 'recorder',
    term: 'Pressure recorder',
    aka: ['PR', 'chart recorder'],
    plain:
      'An instrument that records the pressure (and often the temperature) through the whole hold period. Its chart is the proof that the pressure held.',
    related: ['hold', 'calibration'],
  },
  {
    id: 'calibration',
    term: 'Calibration certificate',
    plain:
      'Proof that a gauge or recorder was recently checked against a reference and reads correctly. Test instruments must be in date, so the gauge list records each certificate number and due date.',
  },
  {
    id: 'valve',
    term: 'Valve',
    plain: 'A device that opens or shuts a pipe. Each has a tag on the drawing, such as MV-101.',
    related: ['lineup', 'locked'],
  },
  {
    id: 'lineup',
    term: 'Valve line-up',
    plain: 'A table that says whether each valve must be open or closed at each stage of the job: fill, test and drain.',
    why: 'One valve in the wrong position can send test pressure into equipment that cannot take it, or spoil the test. The line-up is checked and signed before pressurising.',
    related: ['valve', 'locked'],
  },
  {
    id: 'locked',
    term: 'Locked closed, locked open',
    plain: 'A valve held in position with a lock or seal so nobody can move it by accident during the test.',
  },
  {
    id: 'joint',
    term: 'Flanged joint',
    aka: ['flange', 'bolted joint'],
    plain:
      'Where two pipe ends are bolted together through flat rims (flanges) with a gasket between them. Joints are opened to fit blinds and must be closed again properly afterwards.',
    related: ['jointRegister', 'gasket', 'torque', 'rating'],
  },
  {
    id: 'jointRegister',
    term: 'Joint register',
    plain:
      'The log of every flanged joint opened and closed for the test: its size, rating, gasket, bolts, how tight, who opened it, who closed it and when. It follows the ASME PCC-1 guidance on bolted joints.',
    why: 'A joint left loose after the test is a leak waiting to happen once the plant runs.',
    related: ['joint', 'torque'],
  },
  {
    id: 'gasket',
    term: 'Gasket',
    plain: 'The ring of softer material squeezed between two flanges to seal the joint.',
  },
  {
    id: 'torque',
    term: 'Target torque or tension',
    plain: 'How tight the bolts on a flange must be done up. Too loose and the joint leaks; too tight and the gasket or bolts can be damaged.',
  },
  {
    id: 'rating',
    term: 'Pressure rating',
    aka: ['class', 'flange class'],
    plain: 'The strength class of a flange or valve, such as 150, 300 or 600. A higher number takes more pressure.',
  },
  {
    id: 'purgeRoute',
    term: 'Purge route',
    plain: 'The path the nitrogen takes through the pipe, drawn as a dashed line in the direction it flows.',
    related: ['nitrogenPurge'],
  },
  {
    id: 'callout',
    term: 'Note callout',
    plain: 'A short note on the drawing with an arrow to the item it is about. A yellow one marks something that needs attention.',
  },

  // Design change (redline) symbols
  {
    id: 'redline',
    term: 'Redline',
    aka: ['design change'],
    plain:
      'A drawing marked up in red to show changes to the plant: new pipe, pipe to be removed, and where new work connects to old. GenSpec has a separate Design change tool set for these.',
    related: ['tieIn', 'removal', 'newLine'],
  },
  {
    id: 'newLine',
    term: 'New pipe',
    plain: 'Pipe that the design change adds, drawn along its route with its size and line number.',
    related: ['redline', 'takeOff'],
  },
  {
    id: 'newMark',
    term: 'New construction marker',
    plain: 'A red dot on two bars, put on an existing line on the drawing to say that line is newly built.',
  },
  {
    id: 'removal',
    term: 'Removal',
    plain: 'A hatched box over equipment or pipe that the design change takes out. The hatching keeps what is underneath readable.',
  },
  {
    id: 'fitting',
    term: 'Fitting',
    plain: 'A pipe part that changes size or direction or ends a line, such as a reducer (wide to narrow), a tee (a branch) or a cap (a closed end).',
  },
  {
    id: 'dbb',
    term: 'Double block and bleed',
    aka: ['DBB'],
    plain:
      'Two closed valves with a small bleed valve between them. If the first valve lets anything past, it escapes through the bleed instead of reaching the people working beyond.',
    why: 'It is a safer way to isolate a live line than a single valve.',
    related: ['isolation'],
  },
  {
    id: 'isolation',
    term: 'Isolation',
    plain: 'Shutting off part of the plant with valves, blinds or both so that work can be done on it safely.',
  },
  {
    id: 'tieIn',
    term: 'Tie-in',
    aka: ['hot tap', 'cold cut'],
    plain:
      'The point where new pipe connects to an existing line. A cold cut is made with the line shut down and empty; a hot tap is drilled into a line while it is still running; flanged and welded say how the joint is made.',
    related: ['isolation', 'redline'],
  },
  {
    id: 'offSheet',
    term: 'Off-sheet connector',
    plain: 'The arrow at the edge of a drawing that says which other drawing or sheet the pipe continues on.',
  },
  {
    id: 'takeOff',
    term: 'Material take-off',
    aka: ['MTO'],
    plain: 'A list of the pipe, fittings and valves needed to build the design change, counted from the redline.',
  },

  // Pipe sizes and pressures
  {
    id: 'nps',
    term: 'NPS',
    aka: ['nominal pipe size', 'pipe size'],
    plain:
      'The trade size of a pipe in inches, such as 12". It is a name, not an exact measurement: a 12" pipe is actually 323.9 mm across the outside.',
    related: ['od'],
  },
  {
    id: 'od',
    term: 'OD',
    aka: ['outside diameter'],
    plain: 'How wide the pipe is, measured across the outside, in millimetres. Filled in for you when you pick a standard pipe size.',
    related: ['wt', 'id'],
  },
  {
    id: 'wt',
    term: 'WT',
    aka: ['wall thickness'],
    plain: 'How thick the pipe wall is, in millimetres.',
    related: ['od', 'id'],
  },
  {
    id: 'id',
    term: 'ID',
    aka: ['inside diameter', 'bore'],
    plain: 'The width of the hole inside the pipe: the outside diameter minus twice the wall thickness. It sets how much water the pipe holds.',
    related: ['volume'],
  },
  {
    id: 'barg',
    term: 'barg',
    aka: ['bar gauge'],
    plain:
      'Pressure in bar above the surrounding air. A gauge open to the air reads 0 barg. One bar is roughly the pressure at the bottom of 10 m of water.',
  },
  {
    id: 'designPressure',
    term: 'Design pressure',
    plain: 'The highest pressure the pipe is designed to carry in normal use. The test pressure is worked out from it.',
    related: ['testPressure', 'testFactor'],
  },
  {
    id: 'testFactor',
    term: 'Test factor',
    plain: 'The number the design pressure is multiplied by to get the test pressure, set by the governing code: 1.5 for ASME B31.3, 1.25 for B31.4 and B31.8.',
    related: ['code', 'testPressure'],
  },
  {
    id: 'testPressure',
    term: 'Test pressure',
    aka: ['P(HP)', 'P(LP)'],
    plain:
      'The pressure the pipe is pumped up to for the test: the design pressure times the test factor. It is higher than normal use on purpose, to prove a safety margin. P(HP) is the pressure at the high point, P(LP) at the low point.',
    related: ['highLow', 'staticHead', 'maxAllowable'],
  },
  {
    id: 'maxAllowable',
    term: 'Max allowable test pressure',
    aka: ['max test'],
    plain: 'The most pressure the weakest part of the section may see during the test, usually set by a valve, flange or the pipe itself.',
    why: 'If the test would push any point above it, something could be damaged. GenSpec flags that in red.',
    related: ['flags', 'margin'],
  },
  {
    id: 'staticHead',
    term: 'Static head',
    plain:
      'Extra pressure caused by the weight of the water itself. Water lower down is pushed on by all the water above it: about 0.098 bar more for every metre of height difference.',
    related: ['highLow', 'elevation'],
  },
  {
    id: 'highLow',
    term: 'High point and low point',
    aka: ['high pt', 'low pt'],
    plain:
      'The highest and lowest places along the section. The test pressure is set at the high point; the low point gets that plus the static head, so the low point is where the pressure is greatest.',
    related: ['staticHead', 'vent', 'drain'],
  },
  {
    id: 'elevation',
    term: 'Elevation',
    aka: ['EL'],
    plain: 'The height of a point above a reference level, in metres.',
  },
  {
    id: 'hold',
    term: 'Hold period',
    plain:
      'How long the test pressure must stay steady with the pump stopped. If the pressure falls and a temperature change does not explain it, there is a leak.',
    related: ['recorder', 'code'],
  },
  {
    id: 'code',
    term: 'Governing code',
    aka: ['ASME B31.3', 'ASME B31.4', 'ASME B31.8', 'client spec'],
    plain:
      "The standard the test must follow. It sets the test factor and the minimum hold period. ASME B31.3 covers process plant piping, B31.4 liquid pipelines and B31.8 gas pipelines. Client spec means the client's own rules apply.",
    related: ['testFactor', 'hold'],
  },

  // Calculations
  {
    id: 'volume',
    term: 'Line volume',
    plain: 'How much water the section holds, in cubic metres: the area of the inside of the pipe times its length.',
    related: ['id', 'fillTime'],
  },
  {
    id: 'fillTime',
    term: 'Fill time',
    plain: 'How long the pump takes to fill the section: the line volume divided by how fast the pump delivers water.',
    related: ['volume', 'fill'],
  },
  {
    id: 'flags',
    term: 'RED, AMBER and GREEN flags',
    plain:
      'GREEN: the test pressure stays safely below the max allowable everywhere. AMBER: the low point comes within 5% of it, so check carefully. RED: the low point would go over it, so the test must not go ahead as set up.',
    related: ['maxAllowable', 'margin'],
  },
  {
    id: 'margin',
    term: 'Margin',
    plain: 'How far the low point test pressure stays below the max allowable. A small or negative margin raises an AMBER or RED flag.',
  },
  {
    id: 'showWorking',
    term: 'Show working',
    plain: 'Every result lists its formula and the numbers that went into it, so an engineer can check it by hand. The numbers always come from fixed formulas, never from AI.',
  },

  // Nitrogen, flooding and dewatering
  {
    id: 'nitrogenPurge',
    term: 'Nitrogen purge',
    plain:
      'Blowing nitrogen through a pipe to push out the air and moisture before oil or gas goes in, so nothing can burn or rust. Usually several pipe volumes of nitrogen are passed through.',
    related: ['packing', 'purgeRoute'],
  },
  {
    id: 'oxygenTarget',
    term: 'Oxygen target',
    plain:
      'The purge carries on until the gas coming out of the far end has less oxygen in it than this, measured with a gas analyser. Below it, nothing in the pipe can catch fire.',
    related: ['nitrogenPurge'],
  },
  {
    id: 'packing',
    term: 'Nitrogen packing',
    plain: 'Leaving the pipe full of nitrogen at a small pressure, so air and moisture cannot get back in before the line is used.',
    related: ['nitrogenPurge'],
  },
  {
    id: 'flooding',
    term: 'Flooding',
    plain: 'Filling the pipeline with water ahead of the hydrotest, often behind a pig that pushes the air out in front of it.',
    related: ['pig', 'fill'],
  },
  {
    id: 'dewatering',
    term: 'Dewatering',
    plain: 'Pushing the test water out after the test, usually with pigs driven by air or nitrogen, before the line is dried.',
    related: ['pig', 'drain'],
  },
  {
    id: 'pig',
    term: 'Pig',
    aka: ['pig launcher', 'pig receiver'],
    plain:
      'A plug that travels along the inside of the pipe, pushed by water or gas, to clean it or push water out. It goes in at the launcher and comes out at the receiver.',
  },
  {
    id: 'spread',
    term: 'Spread',
    plain: 'All the temporary equipment brought to site for the job (pumps, hoses, compressors, nitrogen units, gauges) and how it connects to the pipe.',
    related: ['spreadDiagram'],
  },
  {
    id: 'spreadDiagram',
    term: 'Spread diagram',
    plain: 'A drawing of the temporary spread in the same style as a P&ID, so the crew knows what to connect where.',
    related: ['spread', 'isaBubble'],
  },
  {
    id: 'isaBubble',
    term: 'Instrument bubble',
    aka: ['ISA 5.1'],
    plain:
      'The circle with letters and a number used on drawings for an instrument. The first letter says what it measures (P pressure, F flow, T temperature), the next what it does (I shows a reading, R records it). So PI is a pressure gauge.',
  },

  // Documents and approval
  {
    id: 'forReview',
    term: 'FOR REVIEW',
    plain:
      'The status of every document until an engineer approves it. It is printed across each page so a document nobody has checked cannot be mistaken for a final one.',
    related: ['approved'],
  },
  {
    id: 'approved',
    term: 'APPROVED',
    plain: 'An engineer has checked the job and their name and the date are stamped into every title block. The FOR REVIEW watermark goes.',
    related: ['forReview', 'titleBlock'],
  },
  {
    id: 'titleBlock',
    term: 'Title block',
    plain: 'The box in the corner of a drawing or document with the company, document number, revision, status, and who prepared and approved it.',
  },
  {
    id: 'revision',
    term: 'Revision',
    aka: ['Rev', 'Rev A'],
    plain:
      'The version letter of a document: A, then B, then C. When the client sends comments the revision goes up, and what changed is clouded so everyone can see it.',
    related: ['revisionCloud'],
  },
  {
    id: 'revisionCloud',
    term: 'Revision cloud',
    plain: 'A bumpy outline drawn around something that changed, with a small triangle showing the revision it changed in.',
  },
  {
    id: 'housePractice',
    term: 'House practice',
    plain: "How this company's engineers mark up drawings: their colours, tags and symbols. Set in Settings, so GenSpec draws markups the way the engineers expect.",
  },
  {
    id: 'ruleDefault',
    term: 'Default, confirm with engineer',
    plain:
      'The starting value of a rule in Settings. It is a common standard value, but the engineer on the job must confirm it matches the contract before it is relied on.',
  },
  {
    id: 'aiDraft',
    term: 'AI draft',
    plain:
      'A markup the AI suggested, shown with a dashed outline. An engineer must accept, move or delete each one, and the job cannot be approved while any are left. The AI never supplies engineering numbers.',
  },
];

export const GLOSSARY_BY_ID: Record<string, GlossaryEntry> = Object.fromEntries(GLOSSARY.map((e) => [e.id, e]));

/** The glossary entry that explains each markup type, for the Markup studio panel. */
export const MARKUP_TERM: Record<MarkupType, string> = {
  boundary: 'boundary',
  blind: 'blind',
  vent: 'vent',
  drain: 'drain',
  fill: 'fill',
  gauge: 'gauge',
  recorder: 'recorder',
  valve: 'valve',
  purgeRoute: 'purgeRoute',
  scope: 'scope',
  joint: 'joint',
  callout: 'callout',
  newLine: 'newLine',
  newMark: 'newMark',
  fitting: 'fitting',
  dbb: 'dbb',
  tieIn: 'tieIn',
  offSheet: 'offSheet',
  removal: 'removal',
};

/** Entries whose term, other names or meaning contain the query, best matches first. */
export function searchGlossary(query: string): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  const sorted = [...GLOSSARY].sort((a, b) => a.term.localeCompare(b.term));
  if (!q) return sorted;
  const rank = (e: GlossaryEntry) => {
    const names = [e.term, ...(e.aka ?? [])].map((n) => n.toLowerCase());
    if (names.some((n) => n === q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    if (names.some((n) => n.includes(q))) return 2;
    return e.plain.toLowerCase().includes(q) || e.why?.toLowerCase().includes(q) ? 3 : -1;
  };
  return sorted
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.e);
}
