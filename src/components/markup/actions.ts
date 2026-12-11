/**
 * Markup studio commands, shared by the overlay, toolbar, keyboard shortcuts and
 * properties panel. Each one reads the latest state and commits through undo history.
 */
import { type DrawingText, nearestTag } from '@/markup/drawingText';
import { dedupePoints } from '@/markup/geometry';
import {
  type MarkupPatch,
  type SymbolType,
  createMarkup,
  deleteMarkup,
  draftPointsToFinish,
  isDesignChangeType,
  isDraftType,
  isRotatable,
  nextRotation,
  rotationPeriod,
  updateMarkup,
} from '@/markup/ops';
import { pageTurn, symbolScale, turnMarkups, withPageTurn } from '@/markup/sheet';
import { revisionStamp } from '@/model/revision';
import type { Job, Point } from '@/model/types';
import { loadPdf, pageViewport } from '@/pdf/pdf';
import { useJobStore } from '@/store/jobStore';
import { useMarkupHistory } from '@/store/markupHistoryStore';
import { NARROW_QUERY, useStudio } from './studioStore';

const getJob = (jobId: string) => useJobStore.getState().jobs.find((j) => j.id === jobId);
const commit = (jobId: string, next: Job['markups']) => useMarkupHistory.getState().commit(jobId, next);

/** Section new markups are assigned to: the chosen one, else the job's first section. */
export function sectionForNewMarkups(job: Job, choice: string | null | undefined): string | undefined {
  if (choice === null) return undefined;
  if (choice && job.sections.some((s) => s.id === choice)) return choice;
  return job.sections[0]?.id;
}

/**
 * The tag a valve placed here would take from the drawing: the nearest valve tag
 * printed within reach, unless another valve markup already uses it.
 */
export function drawingTagForValve(job: Job, point: Point, texts: DrawingText[]): string | undefined {
  const found = nearestTag(texts, point);
  if (!found) return undefined;
  return job.markups.some((m) => m.type === 'valve' && m.tag.toUpperCase() === found) ? undefined : found;
}

export function placeSymbol(jobId: string, type: SymbolType, point: Point, texts: DrawingText[]) {
  const job = getJob(jobId);
  if (!job) return;
  const studio = useStudio.getState();
  // A valve placed with the design change tools is new work: its tag is not on the drawing
  // yet (the nearest printed tag belongs to an existing valve).
  const isNew = type === 'valve' && studio.toolSet === 'change';
  const { markups, markup } = createMarkup(job.markups, {
    type,
    page: studio.pageNumber,
    points: [point],
    // Design change items describe the drawing, not a test section.
    sectionId: isDesignChangeType(type) || isNew ? undefined : sectionForNewMarkups(job, studio.newSectionId),
    tag: type === 'valve' && !isNew ? drawingTagForValve(job, point, texts) : undefined,
    ...(type === 'fitting' ? { fitting: studio.fittingKind } : {}),
    ...(isNew ? { isNew } : {}),
    rev: revisionStamp(job),
  });
  commit(jobId, markups);
  studio.select(markup.id);
}

/**
 * Finish the line, callout or removal box being drawn. Needs at least two distinct
 * points. A new callout or new pipe opens its properties, ready to type the note or
 * the size and line number.
 */
export function finishDraft(jobId: string) {
  const studio = useStudio.getState();
  const job = getJob(jobId);
  const points = dedupePoints(studio.draft, 4 / studio.zoom);
  studio.setDraft([]);
  if (!job || !isDraftType(studio.tool) || points.length < 2) return;
  const type = studio.tool;
  const fixed = draftPointsToFinish(type);
  const { markups, markup } = createMarkup(job.markups, {
    type,
    page: studio.pageNumber,
    points: fixed ? points.slice(0, fixed) : points,
    // Notes and design change items are about the drawing, not a test section.
    sectionId: type === 'callout' || isDesignChangeType(type) ? undefined : sectionForNewMarkups(job, studio.newSectionId),
    rev: revisionStamp(job),
  });
  commit(jobId, markups);
  studio.select(markup.id);
  if (type === 'callout' || type === 'newLine') {
    studio.setPanel('properties');
    if (window.matchMedia?.(NARROW_QUERY).matches) studio.setSheetOpen(true);
  }
}

/**
 * Turn the current sheet a quarter clockwise, for a drawing scanned sideways.
 * Markups on it (and in undo history) turn with it, so each stays on its item;
 * the export prints the sheet the same way. The PDF itself is not changed.
 */
export async function turnSheet(jobId: string) {
  const job = getJob(jobId);
  if (!job?.drawing) return;
  const studio = useStudio.getState();
  const pageNumber = studio.pageNumber;
  const turn = pageTurn(job.drawing, pageNumber);
  const doc = await loadPdf(job.drawing);
  const viewport = pageViewport(await doc.getPage(pageNumber), 1, turn);
  const size = { width: viewport.width, height: viewport.height };
  const latest = getJob(jobId);
  if (!latest?.drawing) return;
  const turnAll = (markups: Job['markups']) => turnMarkups(markups, pageNumber, size);
  useMarkupHistory.getState().transform(jobId, turnAll);
  useJobStore.getState().updateJob(jobId, {
    drawing: withPageTurn(latest.drawing, pageNumber, turn + 90),
    markups: turnAll(latest.markups),
  });
  studio.setDraft([]);
  studio.requestFit();
}

/** Symbol and label size for this job's drawing (1 = standard). */
export function setSymbolScale(jobId: string, scale: number) {
  const job = getJob(jobId);
  if (!job?.drawing) return;
  const drawing = { ...job.drawing };
  if (scale === 1) delete drawing.symbolScale;
  else drawing.symbolScale = scale;
  useJobStore.getState().updateJob(jobId, { drawing });
}

export function updateSelected(jobId: string, patch: MarkupPatch) {
  const job = getJob(jobId);
  const id = useStudio.getState().selectedId;
  if (!job || !id) return;
  commit(jobId, updateMarkup(job.markups, id, patch));
}

export function deleteSelected(jobId: string) {
  const job = getJob(jobId);
  const studio = useStudio.getState();
  if (!job || !studio.selectedId) return;
  commit(jobId, deleteMarkup(job.markups, studio.selectedId));
  studio.select(null);
}

export function rotateSelected(jobId: string) {
  const job = getJob(jobId);
  const id = useStudio.getState().selectedId;
  const markup = job?.markups.find((m) => m.id === id);
  if (!job || !markup || !isRotatable(markup.type)) return;
  commit(jobId, updateMarkup(job.markups, markup.id, { rotation: nextRotation(markup.rotation, rotationPeriod(markup)) }));
}

/**
 * A note callout beside a point, worded the house way ("Install a spade SP3"): its leader
 * points at the point, the note sits up and to the right. Selected, so it can be moved.
 */
export function addCalloutFor(jobId: string, markupId: string, text: string) {
  const job = getJob(jobId);
  const target = job?.markups.find((m) => m.id === markupId);
  if (!job || !target) return;
  const p = target.points[0];
  const s = symbolScale(job.drawing);
  const { markups, markup } = createMarkup(job.markups, {
    type: 'callout',
    page: target.page,
    points: [p, { x: p.x + 34 * s, y: Math.max(4, p.y - 52 * s) }],
    text,
    rev: revisionStamp(job),
  });
  commit(jobId, markups);
  useStudio.getState().select(markup.id);
}

export function clearAllMarkups(jobId: string) {
  const job = getJob(jobId);
  if (!job || job.markups.length === 0) return;
  commit(jobId, []);
  useStudio.getState().select(null);
}

/** Undo or redo, dropping the selection if the selected markup no longer exists. */
export function stepHistory(jobId: string, direction: 'undo' | 'redo') {
  const history = useMarkupHistory.getState();
  if (direction === 'undo') history.undo(jobId);
  else history.redo(jobId);
  const studio = useStudio.getState();
  if (studio.selectedId && !getJob(jobId)?.markups.some((m) => m.id === studio.selectedId)) studio.select(null);
}
