/**
 * Imports the comments an engineer left on the drawing (Acrobat, Bluebeam) as GenSpec
 * markups, by the house conventions, in one undo step. Imported markups are the
 * reference the AI's drafts are scored against. The PDF itself is only read.
 */
import { PDFDocument } from 'pdf-lib';
import type { DrawingText } from '@/markup/drawingText';
import { type DrawingComment, type ImportSkip, planCommentImport } from '@/markup/importComments';
import { createMarkup, deleteMarkup, updateMarkup } from '@/markup/ops';
import { pageTurn } from '@/markup/sheet';
import { revisionStamp } from '@/model/revision';
import type { Drawing, MarkupType } from '@/model/types';
import { base64ToBytes, drawingKey, extractPageFills, extractPageText, loadPdf, pageViewport } from '@/pdf/pdf';
import { readComments } from '@/pdf/readComments';
import { scopeColour } from '@/rules/housePractice';
import { useJobStore } from '@/store/jobStore';
import { useListStore } from '@/store/listStore';
import { useMarkupHistory } from '@/store/markupHistoryStore';
import { useSettingsStore } from '@/store/settingsStore';
import { drawingTagForValve, sectionForNewMarkups } from './actions';
import { useStudio } from './studioStore';

export type ImportSummary = {
  added: number;
  byType: Partial<Record<MarkupType, number>>;
  /** Valves with no green or red fill on the drawing: set closed, to be checked. */
  unmarkedValves: number;
  /** Markups from an earlier import, replaced by this one. */
  replaced: number;
  skipped: ImportSkip[];
};

const getJob = (jobId: string) => useJobStore.getState().jobs.find((j) => j.id === jobId);
const loadForComments = (drawing: Drawing) => PDFDocument.load(base64ToBytes(drawing.pdfBase64), { ignoreEncryption: true, updateMetadata: false });

/** Every comment on the drawing, placed on each sheet as GenSpec shows it (turns included). */
async function commentsOn(drawing: Drawing): Promise<DrawingComment[]> {
  const [doc, pdf] = await Promise.all([loadForComments(drawing), loadPdf(drawing)]);
  const viewports = await Promise.all(
    Array.from({ length: pdf.numPages }, async (_, i) => pageViewport(await pdf.getPage(i + 1), 1, pageTurn(drawing, i + 1))),
  );
  return readComments(doc, (i, x, y) => {
    const viewport = viewports[i];
    if (!viewport) return { x, y };
    const [px, py] = viewport.convertToViewportPoint(x, y);
    return { x: px, y: py };
  });
}

const counts = new Map<string, Promise<number>>();

/** How many comments the drawing carries. Read once per drawing. */
export function commentCount(drawing: Drawing): Promise<number> {
  const key = drawingKey(drawing);
  let count = counts.get(key);
  if (!count) {
    count = loadForComments(drawing).then((doc) => readComments(doc, (_, x, y) => ({ x, y })).length);
    count.catch(() => counts.delete(key));
    counts.set(key, count);
  }
  return count;
}

/** Show the drawing's own comments on screen, to the AI and in the test pack, or leave them off. */
export function setShowComments(jobId: string, show: boolean) {
  const job = getJob(jobId);
  if (!job?.drawing) return;
  const drawing = { ...job.drawing };
  if (show) delete drawing.showComments;
  else drawing.showComments = false;
  useJobStore.getState().updateJob(jobId, { drawing });
}

/**
 * Turn the drawing's comments into markups. Importing again replaces the earlier import,
 * so nothing doubles up. Once anything is imported the original comments are hidden, so
 * the same note does not show twice; the checkbox brings them back.
 */
export async function importComments(jobId: string): Promise<ImportSummary | null> {
  const start = getJob(jobId);
  if (!start?.drawing) return null;
  const drawing = start.drawing;
  const comments = await commentsOn(drawing);
  const pdf = await loadPdf(drawing);
  const texts = new Map<number, DrawingText[]>();
  // Valve colours painted into the page itself (a flattened markup) count like comment fills.
  const drawnFills: DrawingComment[] = [];
  for (const pageNumber of new Set(comments.map((c) => c.page))) {
    const page = await pdf.getPage(pageNumber);
    const turn = pageTurn(drawing, pageNumber);
    texts.set(pageNumber, await extractPageText(page, turn).catch(() => []));
    const fills = await extractPageFills(page, turn).catch(() => []);
    for (const f of fills) drawnFills.push({ page: pageNumber, subtype: 'PageFill', rect: f.rect, fill: f.fill });
  }

  const job = getJob(jobId);
  if (!job?.drawing) return null;
  const earlier = job.markups.filter((m) => m.imported);
  let markups = earlier.reduce((list, m) => deleteMarkup(list, m.id), job.markups);
  const tagsTaken = new Set<string>();
  const hp = useSettingsStore.getState().housePractice;
  const plan = planCommentImport(comments, {
    medium: job.medium,
    drawnFills,
    scopeColours: job.sections.map((_, i) => scopeColour(hp, i)),
    valveTagNear: (page, at) => {
      const tag = drawingTagForValve({ ...job, markups }, at, texts.get(page) ?? []);
      if (!tag || tagsTaken.has(tag)) return undefined;
      tagsTaken.add(tag);
      return tag;
    },
  });

  const rev = revisionStamp(job);
  const sectionId = sectionForNewMarkups(job, useStudio.getState().newSectionId);
  const fields: [string, Record<string, string>][] = [];
  const byType: ImportSummary['byType'] = {};
  for (const item of plan.markups) {
    const created = createMarkup(markups, {
      type: item.type,
      page: item.page,
      points: item.points,
      tag: item.tag,
      text: item.text,
      valvePosition: item.valvePosition,
      // A note is about the drawing; a scope highlight belongs to the section of its colour.
      sectionId: item.type === 'callout' ? undefined : item.type === 'scope' ? (job.sections[item.sectionIndex ?? 0]?.id ?? sectionId) : sectionId,
      rev,
    });
    markups = updateMarkup(created.markups, created.markup.id, {
      imported: true,
      ...(item.lineupNo ? { lineupNo: item.lineupNo } : {}),
      ...(item.positionUnmarked ? { positionUnmarked: true } : {}),
    });
    if (item.listFields) fields.push([created.markup.id, item.listFields]);
    byType[item.type] = (byType[item.type] ?? 0) + 1;
  }

  if (plan.markups.length || earlier.length) useMarkupHistory.getState().commit(jobId, markups);
  const lists = useListStore.getState();
  for (const [id, values] of fields) for (const [key, value] of Object.entries(values)) lists.setField(jobId, id, key, value);
  if (plan.markups.length) setShowComments(jobId, false);
  const unmarkedValves = plan.markups.filter((m) => m.positionUnmarked).length;
  return { added: plan.markups.length, byType, unmarkedValves, replaced: earlier.length, skipped: plan.skipped };
}
