import { describe, expect, it } from 'vitest';
import { calculateJob } from '@/calc';
import { makeJob } from '@/model/factory';
import { DEMO_JOB_IDS, makeDemoJobs } from '@/model/seed';
import type { Job, Markup, MarkupType } from '@/model/types';
import { DEFAULT_RULES } from '@/rules';
import { GLOSSARY, GLOSSARY_BY_ID, MARKUP_TERM, searchGlossary } from './glossary';
import { BASICS, PAGE_GUIDES, helpKeyForPath } from './guides';
import { jobProgress, nextStep } from './progress';

const allText = () =>
  [
    ...GLOSSARY.flatMap((e) => [e.term, e.plain, e.why ?? '', ...(e.aka ?? [])]),
    ...Object.values(PAGE_GUIDES).flatMap((g) => [g.title, g.purpose, ...g.steps, ...(g.lookFor ?? [])]),
    ...BASICS.flatMap((b) => [b.title, ...b.body]),
  ].join('\n');

describe('glossary and guides', () => {
  it('gives every entry a unique id', () => {
    expect(new Set(GLOSSARY.map((e) => e.id)).size).toBe(GLOSSARY.length);
  });

  it('only links to words that exist', () => {
    const missing = [
      ...GLOSSARY.flatMap((e) => (e.related ?? []).map((id) => `${e.id} > ${id}`)),
      ...Object.entries(PAGE_GUIDES).flatMap(([k, g]) => g.terms.map((id) => `${k} > ${id}`)),
      ...BASICS.flatMap((b) => (b.terms ?? []).map((id) => `${b.title} > ${id}`)),
      ...Object.values(MARKUP_TERM).map((id) => `markup > ${id}`),
    ].filter((ref) => !GLOSSARY_BY_ID[ref.split(' > ')[1]]);
    expect(missing).toEqual([]);
  });

  it('explains every kind of markup', () => {
    const types = Object.keys(MARKUP_TERM) as MarkupType[];
    for (const t of types) expect(GLOSSARY_BY_ID[MARKUP_TERM[t]].plain.length).toBeGreaterThan(20);
  });

  it('uses no dashes as pauses and no arrows', () => {
    expect(allText()).not.toMatch(/[\u2013\u2014\u2190-\u21FF]/);
  });
});

describe('searchGlossary', () => {
  it('lists every word alphabetically when the search is empty', () => {
    const all = searchGlossary('  ');
    expect(all).toHaveLength(GLOSSARY.length);
    expect(all.map((e) => e.term)).toEqual([...all.map((e) => e.term)].sort((a, b) => a.localeCompare(b)));
  });

  it('puts an exact name first, and finds words by their other names', () => {
    expect(searchGlossary('barg')[0].id).toBe('barg');
    expect(searchGlossary('spade')[0].id).toBe('blind');
    expect(searchGlossary('PI')[0].id).toBe('gauge');
  });

  it('also searches the meanings', () => {
    expect(searchGlossary('glasses').map((e) => e.id)).toEqual(['blind']);
    expect(searchGlossary('zzzz')).toEqual([]);
  });
});

describe('helpKeyForPath', () => {
  it.each([
    ['/', 'dashboard'],
    ['/settings', 'settings'],
    ['/jobs/job-1/markup', 'markup'],
    ['/jobs/job-1/test-pack', 'test-pack'],
    ['/jobs/job-1/nowhere', null],
    ['/somewhere', null],
  ])('%s has guide %s', (path, key) => {
    expect(helpKeyForPath(path)).toBe(key);
  });
});

describe('jobProgress', () => {
  const progress = (job: Job) => jobProgress(job, calculateJob(job, DEFAULT_RULES).worst);
  const done = (job: Job) => Object.fromEntries(progress(job).map((s) => [s.id, s.done]));
  const mark = (type: MarkupType, extra: Partial<Markup> = {}): Markup => ({
    id: `${type}-${Math.random()}`,
    type,
    page: 1,
    points: [{ x: 10, y: 10 }],
    tag: type,
    ...extra,
  });

  it('starts a new job at the job details', () => {
    const job = makeJob([]);
    const steps = progress(job);
    expect(nextStep(steps)?.id).toBe('details');
    expect(done(job)).toMatchObject({ sections: true, drawing: false, boundary: false, blinds: false, drafts: true, approved: false });
  });

  it('ticks markup steps from what is placed, and says what is missing', () => {
    const job = makeJob([], { title: 'Line', client: 'Client', markups: [mark('boundary'), mark('blind'), mark('vent')] });
    expect(done(job)).toMatchObject({ details: true, boundary: true, blinds: true, ventsDrains: false, fill: false });
    expect(progress(job).find((s) => s.id === 'ventsDrains')?.detail).toMatch(/drain at each low point/);
    expect(progress(job).find((s) => s.id === 'blinds')?.detail).toBe('1 blind placed.');
  });

  it('does not count AI drafts until they are accepted', () => {
    const job = makeJob([], { markups: [mark('blind', { aiDraft: true })] });
    expect(done(job)).toMatchObject({ blinds: false, drafts: false });
    expect(progress(job).find((s) => s.id === 'drafts')?.detail).toBe('1 AI draft waiting for an engineer to accept, move or delete.');
  });

  it('holds the calculations step back on a RED flag', () => {
    const [base] = makeDemoJobs();
    const red: Job = { ...base, sections: base.sections.map((s) => ({ ...s, maxAllowableTestBarg: 1 })) };
    const step = progress(red).find((s) => s.id === 'calcs');
    expect(step?.done).toBe(false);
    expect(step?.detail).toMatch(/RED/);
  });

  it('walks the demo hydrotest job forward to the markups', () => {
    const job = makeDemoJobs().find((j) => j.id === DEMO_JOB_IDS.hydrotest)!;
    expect(job.markups).toHaveLength(0);
    expect(done(job)).toMatchObject({ details: true, sections: true, drawing: true });
    expect(nextStep(progress(job))?.id).toBe('boundary');
  });

  it('is complete once everything is placed and the job approved', () => {
    const job = makeDemoJobs().find((j) => j.id === DEMO_JOB_IDS.hydrotest)!;
    const full: Job = {
      ...job,
      status: 'APPROVED',
      approvedBy: 'A. Engineer',
      markups: (['boundary', 'blind', 'vent', 'drain', 'fill', 'gauge'] as MarkupType[]).map((t) => mark(t)),
    };
    const steps = progress(full);
    expect(calculateJob(full, DEFAULT_RULES).worst).toBe('AMBER');
    expect(steps.filter((s) => !s.done)).toEqual([]);
    expect(steps.find((s) => s.id === 'calcs')?.detail).toMatch(/AMBER/);
    expect(steps.at(-1)?.detail).toBe('Approved by A. Engineer.');
  });
});
