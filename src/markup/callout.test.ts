import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { createMarkup, updateMarkup } from './ops';
import { CALLOUT_PLACEHOLDER, calloutBounds, calloutLayout, textWidth, wrapNote } from './callout';
import { markupBounds } from './symbols';

describe('callout text', () => {
  it('measures text with the exported PDF font, so the note wraps the same on screen and on paper', async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    // Text is printed without kerning, so the printed width is the sum of the glyph widths
    // (pdf-lib's own width of a whole string applies kerning pairs it does not print).
    const printed = (s: string) => [...s].reduce((w, ch) => w + font.widthOfTextAtSize(ch, 8), 0);
    for (const s of ['30" isolation valves with DBB arrangement', 'Single Block Valves with badly corroded bolts', '4807-05 From Minox #1']) {
      expect(textWidth(s, 8)).toBeCloseTo(printed(s), 6);
    }
  });

  it('wraps at the width and keeps the engineer’s line breaks', () => {
    const lines = wrapNote('30" isolation valves with DBB arrangement with 1" drain valve.', 150, 8);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 8)).toBeLessThanOrEqual(150);
    expect(lines.join(' ')).toBe('30" isolation valves with DBB arrangement with 1" drain valve.');
    expect(wrapNote('4807-05\nFrom Minox #1', 150, 8)).toEqual(['4807-05', 'From Minox #1']);
  });

  it('splits a word too long for the box', () => {
    const lines = wrapNote('X'.repeat(60), 100, 8);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 8)).toBeLessThanOrEqual(100);
    expect(lines.join('')).toBe('X'.repeat(60));
  });
});

describe('callout layout', () => {
  const tip = { x: 100, y: 200 };
  const corner = { x: 160, y: 120 };

  it('puts the box at its corner and runs the leader from the nearest edge to the tip', () => {
    const L = calloutLayout([tip, corner], 'Corroded bolts');
    expect(L.box.x).toBe(160);
    expect(L.box.y).toBe(120);
    expect(L.leader?.[1]).toEqual(tip);
    // The tip is below-left of the box, so the leader leaves from the bottom-left corner.
    expect(L.leader?.[0]).toEqual({ x: 160, y: 120 + L.box.height });
    expect(L.arrow?.[1]).toEqual(tip);
    expect(L.lines.map((l) => l.text)).toEqual(['Corroded bolts']);
    expect(L.empty).toBe(false);
  });

  it('has no leader when the tip is inside the box', () => {
    const L = calloutLayout([{ x: 165, y: 125 }, corner], 'Note');
    expect(L.leader).toBeNull();
    expect(L.arrow).toBeNull();
  });

  it('shows a placeholder while the note is empty', () => {
    const L = calloutLayout([tip, corner], '  ');
    expect(L.empty).toBe(true);
    expect(L.lines.map((l) => l.text)).toEqual([CALLOUT_PLACEHOLDER]);
  });

  it('scales with the drawing’s symbol size', () => {
    const full = calloutLayout([tip, corner], 'Corroded bolts');
    const half = calloutLayout([tip, corner], 'Corroded bolts', 0.5);
    expect(half.fontSize).toBe(full.fontSize / 2);
    expect(half.box.width).toBeCloseTo(full.box.width / 2, 6);
  });

  it('bounds the box and the tip together', () => {
    const L = calloutLayout([tip, corner], 'Corroded bolts');
    expect(calloutBounds([tip, corner], 'Corroded bolts')).toEqual({
      minX: 100,
      minY: 120,
      maxX: 160 + L.box.width,
      maxY: 200,
    });
  });
});

describe('callout markups', () => {
  it('number as notes and keep their text until it is cleared', () => {
    const { markups, markup } = createMarkup([], { type: 'callout', page: 1, points: [tip(), corner()], text: 'DBB isolation' });
    expect(markup).toMatchObject({ tag: 'N1', text: 'DBB isolation' });
    const highlighted = updateMarkup(markups, markup.id, { highlight: true });
    expect(highlighted[0].highlight).toBe(true);
    const cleared = updateMarkup(highlighted, markup.id, { text: ' ', highlight: false });
    expect(cleared[0]).not.toHaveProperty('text');
    expect(cleared[0]).not.toHaveProperty('highlight');
    expect(markupBounds(cleared[0]).minX).toBe(100);
  });
});

function tip() {
  return { x: 100, y: 200 };
}
function corner() {
  return { x: 160, y: 120 };
}
