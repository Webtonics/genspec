import { describe, expect, it } from 'vitest';
import type { Markup } from '@/model/types';
import { nearestTag, type DrawingText } from './drawingText';
import { cloudPath, dedupePoints, pointAlong, signedArea } from './geometry';
import {
  createMarkup,
  deleteMarkup,
  draftPointsToFinish,
  isDesignChangeType,
  isDraftType,
  isPolylineType,
  isRotatable,
  isSymbolType,
  isolatedTieIn,
  moveVertex,
  nextRotation,
  rotationPeriod,
  toggleValvePosition,
  translateMarkup,
  updateMarkup,
} from './ops';

const PAGE = { width: 1190.55, height: 841.89 };

describe('createMarkup', () => {
  it('stores points rounded to 0.1 pt and starts valves closed', () => {
    const { markup } = createMarkup([], { type: 'valve', page: 1, points: [{ x: 410.04, y: 359.96 }] });
    expect(markup.points).toEqual([{ x: 410, y: 360 }]);
    expect(markup.valvePosition).toBe('closed');
    expect(markup.tag).toBe('MV-1');
  });

  it('assigns the section for new markups', () => {
    const { markup } = createMarkup([], { type: 'blind', page: 1, points: [{ x: 1, y: 1 }], sectionId: 'tp012' });
    expect(markup.sectionId).toBe('tp012');
  });

  it('does not give non-valves a valve position', () => {
    const { markup } = createMarkup([], { type: 'blind', page: 1, points: [{ x: 1, y: 1 }] });
    expect(markup.valvePosition).toBeUndefined();
  });
});

describe('editing', () => {
  const base = createMarkup([], { type: 'blind', page: 1, points: [{ x: 100, y: 100 }] }).markups;
  const id = base[0].id;

  it('moves a markup by a delta', () => {
    const moved = translateMarkup(base, id, { x: 20, y: -10 }, PAGE);
    expect(moved[0].points).toEqual([{ x: 120, y: 90 }]);
  });

  it('keeps a moved markup on the page', () => {
    const moved = translateMarkup(base, id, { x: -500, y: 5000 }, PAGE);
    // Clamped to the page edge, then stored to the nearest 0.1 pt.
    expect(moved[0].points[0].x).toBe(0);
    expect(moved[0].points[0].y).toBeCloseTo(PAGE.height, 1);
  });

  it('moves one vertex of a polyline', () => {
    const { markups } = createMarkup([], {
      type: 'boundary',
      page: 1,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    });
    const after = moveVertex(markups, markups[0].id, 1, { x: 20, y: 5 });
    expect(after[0].points[1]).toEqual({ x: 20, y: 5 });
    expect(after[0].points[0]).toEqual({ x: 0, y: 0 });
  });

  it('clears empty section and notes rather than storing blanks', () => {
    const withNotes = updateMarkup(base, id, { notes: 'Check rating', sectionId: 'tp012' });
    expect(withNotes[0]).toMatchObject({ notes: 'Check rating', sectionId: 'tp012' });
    const cleared = updateMarkup(withNotes, id, { notes: '', sectionId: undefined });
    expect(cleared[0].notes).toBeUndefined();
    expect(cleared[0].sectionId).toBeUndefined();
  });

  it('deleting an unknown id changes nothing but tags', () => {
    expect(deleteMarkup(base, 'nope')).toEqual(base);
  });
});

describe('valves and rotation', () => {
  it('the valve tool toggles open and closed', () => {
    expect(toggleValvePosition('closed')).toBe('open');
    expect(toggleValvePosition('open')).toBe('closed');
    expect(toggleValvePosition('locked closed')).toBe('open');
    expect(toggleValvePosition('locked open')).toBe('closed');
    expect(toggleValvePosition(undefined)).toBe('open');
  });

  it('setting the position of an imported valve clears its "not marked" flag', () => {
    const { markups, markup } = createMarkup([], { type: 'valve', page: 1, points: [{ x: 10, y: 10 }] });
    const flagged = updateMarkup(markups, markup.id, { imported: true, positionUnmarked: true });
    expect(flagged[0].positionUnmarked).toBe(true);
    expect(updateMarkup(flagged, markup.id, { notes: 'check' })[0].positionUnmarked).toBe(true);
    expect(updateMarkup(flagged, markup.id, { valvePosition: 'closed' })[0].positionUnmarked).toBeUndefined();
  });

  it('rotation alternates 0 and 90', () => {
    expect(nextRotation(undefined)).toBe(90);
    expect(nextRotation(90)).toBe(0);
  });

  it('knows which types are polylines', () => {
    expect(isPolylineType('boundary')).toBe(true);
    expect(isPolylineType('purgeRoute')).toBe(true);
    expect(isPolylineType('newLine')).toBe(true);
    expect(isPolylineType('valve')).toBe(false);
  });

  it('turns symbols with a direction through all four quarters', () => {
    expect(rotationPeriod({ type: 'valve' })).toBe(180);
    expect(rotationPeriod({ type: 'offSheet' })).toBe(360);
    expect(rotationPeriod({ type: 'newMark' })).toBe(360);
    expect(rotationPeriod({ type: 'fitting' })).toBe(360); // a reducer, by default
    expect(rotationPeriod({ type: 'fitting', fitting: 'cut' })).toBe(180);
    expect(nextRotation(180, 360)).toBe(270);
    expect(nextRotation(270, 360)).toBe(0);
  });
});

describe('design change markups', () => {
  it('draws new pipe and removal boxes click by click, and places the rest as symbols', () => {
    expect(isDraftType('newLine')).toBe(true);
    expect(draftPointsToFinish('newLine')).toBeNull();
    expect(draftPointsToFinish('removal')).toBe(2);
    expect(draftPointsToFinish('callout')).toBe(2);
    for (const t of ['fitting', 'dbb', 'tieIn', 'offSheet', 'newMark']) expect(isSymbolType(t)).toBe(true);
    expect(isRotatable('dbb')).toBe(true);
    expect(isRotatable('tieIn')).toBe(false);
    expect(isDesignChangeType('removal')).toBe(true);
    expect(isDesignChangeType('blind')).toBe(false);
  });

  it('starts a fitting as a reducer and a double block and bleed closed', () => {
    expect(createMarkup([], { type: 'fitting', page: 1, points: [{ x: 1, y: 1 }] }).markup.fitting).toBe('reducer');
    expect(createMarkup([], { type: 'fitting', page: 1, points: [{ x: 1, y: 1 }], fitting: 'cap' }).markup.fitting).toBe('cap');
    const { markup } = createMarkup([], { type: 'dbb', page: 1, points: [{ x: 1, y: 1 }] });
    expect(markup.valvePosition).toBe('closed');
    expect(markup.tag).toBe('DBB-1');
  });

  it('drops blank sizes and a zero rotation', () => {
    const { markups, markup } = createMarkup([], { type: 'newLine', page: 1, points: [{ x: 1, y: 1 }, { x: 50, y: 1 }] });
    const sized = updateMarkup(markups, markup.id, { size: '16', size2: '12', rotation: 90 });
    expect(sized[0]).toMatchObject({ size: '16', size2: '12', rotation: 90 });
    const cleared = updateMarkup(sized, markup.id, { size: ' ', size2: '', rotation: 0 });
    expect(cleared[0]).not.toHaveProperty('size');
    expect(cleared[0]).not.toHaveProperty('size2');
    expect(cleared[0]).not.toHaveProperty('rotation');
  });

  it('marks only valves as new, and clears the flag when unticked', () => {
    const { markups, markup } = createMarkup([], { type: 'valve', page: 1, points: [{ x: 1, y: 1 }], isNew: true });
    expect(markup.isNew).toBe(true);
    expect(createMarkup([], { type: 'blind', page: 1, points: [{ x: 1, y: 1 }], isNew: true }).markup).not.toHaveProperty('isNew');
    expect(updateMarkup(markups, markup.id, { isNew: false })[0]).not.toHaveProperty('isNew');
  });

  it('links isolation points to a tie-in, the nearest one for a double block and bleed', () => {
    let markups: Markup[] = [];
    const add = (type: Markup['type'], x: number, page = 1) => {
      const r = createMarkup(markups, { type, page, points: [{ x, y: 100 }] });
      markups = r.markups;
      return r.markup.id;
    };
    const near = add('tieIn', 100);
    const far = add('tieIn', 500);
    add('tieIn', 210, 2);
    const dbb = add('dbb', 200);
    const valve = add('valve', 480);
    const get = (id: string) => markups.find((m) => m.id === id)!;

    expect(isolatedTieIn(markups, get(dbb))?.id).toBe(near);
    // A valve isolates nothing until a tie-in is chosen for it.
    expect(isolatedTieIn(markups, get(valve))).toBeUndefined();
    markups = updateMarkup(markups, valve, { isolates: far });
    markups = updateMarkup(markups, dbb, { isolates: far });
    expect(isolatedTieIn(markups, get(valve))?.id).toBe(far);
    expect(isolatedTieIn(markups, get(dbb))?.id).toBe(far);

    // Deleting the tie-in drops the links: the valve leaves the isolation list, the DBB goes back to the nearest.
    markups = deleteMarkup(markups, far);
    expect(get(valve)).not.toHaveProperty('isolates');
    expect(isolatedTieIn(markups, get(dbb))?.id).toBe(near);
    expect(updateMarkup(markups, dbb, { isolates: undefined }).find((m) => m.id === dbb)).not.toHaveProperty('isolates');
  });
});

describe('geometry', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];

  it('signed area is positive for clockwise on screen', () => {
    expect(signedArea(square)).toBe(10000);
    expect(signedArea([...square].reverse())).toBe(-10000);
  });

  it('cloud arcs bulge outward whichever way the boundary was drawn', () => {
    expect(cloudPath(square, true)).toContain(' 0 0 1 ');
    expect(cloudPath([...square].reverse(), true)).toContain(' 0 0 0 ');
    expect(cloudPath(square, true).endsWith('Z')).toBe(true);
  });

  it('cloud uses about one arc per 12 pt of edge', () => {
    const arcs = cloudPath([{ x: 0, y: 0 }, { x: 120, y: 0 }], false).match(/A /g) ?? [];
    expect(arcs).toHaveLength(10);
  });

  it('drops the duplicate point a double-click leaves', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50.4, y: 0.2 },
    ];
    expect(dedupePoints(pts, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
    ]);
  });

  it('finds the midpoint and direction along a polyline', () => {
    const { point, angle } = pointAlong(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      0.5,
    );
    expect(point).toEqual({ x: 100, y: 0 });
    expect(angle).toBe(0);
    expect(pointAlong([{ x: 0, y: 0 }, { x: 0, y: 10 }], 1).angle).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe('reading valve tags from the drawing', () => {
  // Text centres as drawn on the sample P&ID: tags sit 12 pt above each valve.
  const texts: DrawingText[] = [
    { str: 'MV-101', x: 410, y: 346, width: 22, height: 6 },
    { str: 'NC', x: 410, y: 375, width: 7, height: 5 },
    { str: '12"-EXP-001', x: 650, y: 353, width: 34, height: 6 },
    { str: 'KV-101', x: 221, y: 264, width: 22, height: 6 },
    { str: 'PI', x: 520, y: 260, width: 6, height: 6 },
  ];

  it('picks up the tag of the valve clicked on', () => {
    expect(nearestTag(texts, { x: 410, y: 360 })).toBe('MV-101');
    expect(nearestTag(texts, { x: 200, y: 268 })).toBe('KV-101');
  });

  it('ignores line numbers, instruments and far away tags', () => {
    expect(nearestTag(texts, { x: 650, y: 360 })).toBeUndefined();
    expect(nearestTag(texts, { x: 520, y: 262 })).toBeUndefined();
    expect(nearestTag(texts, { x: 600, y: 600 })).toBeUndefined();
  });
});

// Type check helper: a markup literal stays assignable with the optional fields.
const _sample: Markup = { id: 'x', type: 'joint', page: 1, points: [], tag: 'J-001', rotation: 90, tagLocked: true };
void _sample;
