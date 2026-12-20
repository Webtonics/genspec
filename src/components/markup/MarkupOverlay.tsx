/**
 * SVG overlay on the PDF page. Its viewBox is the page size in PDF points, so
 * markups are stored and drawn in points and stay put at any zoom.
 */
import { type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, useMemo, useRef, useState } from 'react';
import { useCoarsePointer } from '@/hooks/useMediaQuery';
import type { DrawingText } from '@/markup/drawingText';
import { calloutLayout } from '@/markup/callout';
import { houseStyle, scopeColourFor } from '@/markup/houseStyle';
import { checkOffSheet, isSheetProblem } from '@/markup/crossSheet';
import { type SymbolSpec, symbolTexts } from '@/markup/shapes';
import { clampPoint, cloudPath, polylinePath } from '@/markup/geometry';
import {
  draftPointsToFinish,
  isDraftType,
  isPolylineType,
  isSymbolType,
  moveVertex,
  shiftPoints,
  toggleValvePosition,
  translateMarkup,
  updateMarkup,
} from '@/markup/ops';
import { symbolScale } from '@/markup/sheet';
import { markupBounds, removalBox, revisionCloudCorners, rotatedBox } from '@/markup/symbols';
import { previewTag } from '@/markup/tags';
import { deletedMarks, revisionMarks } from '@/model/revision';
import type { Job, Markup, Point } from '@/model/types';
import type { PageSize } from '@/pdf/usePdf';
import { useMarkupHistory } from '@/store/markupHistoryStore';
import { useHousePractice } from '@/store/settingsStore';
import { drawingTagForValve, finishDraft, placeSymbol, sectionForNewMarkups } from './actions';
import { CalloutGlyph, MarkupGlyph, NewLineGlyph, PurgeRouteGlyph, RemovalGlyph, ScopeGlyph, SymbolGlyph } from './MarkupGlyph';
import { useStudio } from './studioStore';

type Drag = { kind: 'move' | 'vertex'; id: string; index: number; origin: Point; delta: Point; moved: boolean };
type Pan = { x: number; y: number; left: number; top: number };

/**
 * Touch on the drawing (not on a markup). One finger is a tap until it moves past
 * TAP_SLOP, then it pans; a tap does what a click does. Two fingers pinch to zoom.
 */
type TouchGesture =
  | { kind: 'tap'; id: number; x: number; y: number; left: number; top: number; moved: boolean }
  | { kind: 'pinch'; dist: number; zoom: number };

/** Screen pixels a finger may wander and still count as a tap. */
const TAP_SLOP = 8;

/** A symbol's box after rotation and scaling, a callout's text box or a removal box, in absolute page points. */
function absoluteBox(m: Markup, pad: number, scale: number) {
  if (m.type === 'callout' || m.type === 'removal') {
    const box = m.type === 'callout' ? calloutLayout(m.points, m.text, scale).box : removalBox(m.points);
    return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
  }
  if (!isSymbolType(m.type)) return { x: 0, y: 0, width: 0, height: 0 };
  const [bx, by, bw, bh] = rotatedBox(m.type, m.rotation, scale, m.fitting);
  const p = m.points[0];
  return { x: p.x + bx - pad, y: p.y + by - pad, width: bw + 2 * pad, height: bh + 2 * pad };
}

/** Dashed outline and "AI" label on a markup placed by Mark up for me and not yet accepted. */
function DraftOutline({ markup, px, scale }: { markup: Markup; px: number; scale: number }) {
  let box: { x: number; y: number; width: number; height: number };
  if (isSymbolType(markup.type)) {
    box = absoluteBox(markup, 5, scale);
  } else {
    const b = markupBounds(markup, scale);
    box = { x: b.minX - 10, y: b.minY - 10, width: b.maxX - b.minX + 20, height: b.maxY - b.minY + 20 };
  }
  const font = Math.max(6, 9 * px);
  return (
    <g pointerEvents="none" data-ai-draft="true">
      <rect
        {...box}
        rx={4}
        fill="none"
        className="stroke-ai-draft"
        strokeWidth={1.3 * px + 0.3}
        strokeDasharray={`${4 * px + 1.5} ${3 * px + 1}`}
      />
      <text x={box.x + box.width} y={box.y - font * 0.35} textAnchor="end" fontSize={font} fontWeight={700} className="fill-ai-draft">
        AI
      </text>
    </g>
  );
}

/** A symbol's box grown to take in its labels (text width estimated), so an outline does not cross them. */
function labelledBox(m: Markup, pad: number, scale: number) {
  const b = absoluteBox(m, 0, scale);
  const p = m.points[0];
  let [minX, minY, maxX, maxY] = [b.x, b.y, b.x + b.width, b.y + b.height];
  for (const t of symbolTexts(m as SymbolSpec)) {
    const w = t.text.length * t.size * 0.58;
    const left = t.anchor === 'start' ? t.x : t.anchor === 'middle' ? t.x - w / 2 : t.x - w;
    minX = Math.min(minX, p.x + left * scale);
    maxX = Math.max(maxX, p.x + (left + w) * scale);
    minY = Math.min(minY, p.y + (t.y - t.size * 0.8) * scale);
    maxY = Math.max(maxY, p.y + (t.y + t.size * 0.3) * scale);
  }
  return { x: minX - pad, y: minY - pad, width: maxX - minX + 2 * pad, height: maxY - minY + 2 * pad };
}

/** Amber outline and "CHECK" on an off-sheet connector whose other end is missing or names another line. Studio only. */
function SheetCheckOutline({ markup, px, scale }: { markup: Markup; px: number; scale: number }) {
  const box = labelledBox(markup, 3, scale);
  const font = Math.max(6, 8 * px);
  return (
    <g pointerEvents="none" data-sheet-check="problem">
      <rect
        {...box}
        rx={4}
        fill="none"
        className="stroke-amber-500"
        strokeWidth={1.3 * px + 0.3}
        strokeDasharray={`${4 * px + 1.5} ${3 * px + 1}`}
      />
      <text x={box.x + box.width} y={box.y + box.height + font * 1.05} textAnchor="end" fontSize={font} fontWeight={700} className="fill-amber-600">
        CHECK
      </text>
    </g>
  );
}

export function MarkupOverlay({
  job,
  size,
  texts,
  scrollRef,
}: {
  job: Job;
  size: PageSize;
  texts: DrawingText[];
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const tool = useStudio((s) => s.tool);
  const selectedId = useStudio((s) => s.selectedId);
  const hoverId = useStudio((s) => s.hoverId);
  const zoom = useStudio((s) => s.zoom);
  const draft = useStudio((s) => s.draft);
  const cursor = useStudio((s) => s.cursor);
  const spaceHeld = useStudio((s) => s.spaceHeld);
  const pageNumber = useStudio((s) => s.pageNumber);
  const fittingKind = useStudio((s) => s.fittingKind);
  const commit = useMarkupHistory((s) => s.commit);
  const housePractice = useHousePractice();
  const house = useMemo(() => houseStyle(job, housePractice), [job, housePractice]);

  const [drag, setDrag] = useState<Drag | null>(null);
  const [panning, setPanning] = useState(false);
  const panRef = useRef<Pan | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<TouchGesture | null>(null);
  const coarse = useCoarsePointer();

  const px = 1 / zoom; // one screen pixel, in points
  /** Extra hit margin around symbols for fingers, in points. */
  const hitPad = coarse ? Math.max(3, 10 * px) : 3;
  const handle = (coarse ? 9 : 4) * px;
  const panMode = tool === 'pan' || spaceHeld;
  const placingSymbol = !panMode && isSymbolType(tool);
  const drawingLine = !panMode && isDraftType(tool);
  const scale = symbolScale(job.drawing);
  const sectionNames = new Map(job.sections.map((s) => [s.id, s.name]));
  const pageMarkups = job.markups.filter((m) => m.page === pageNumber);
  // Off-sheet connectors with no matching end on the page they point to.
  const pageCount = job.drawing?.pageCount ?? 1;
  const sheetProblems = new Set(
    pageMarkups.filter((m) => m.type === 'offSheet' && isSheetProblem(checkOffSheet(job.markups, m, pageCount).status)).map((m) => m.id),
  );

  const toPoint = (e: { clientX: number; clientY: number }): Point => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return clampPoint({ x: p.x, y: p.y }, size.width, size.height);
  };

  const isInteractive = (m: Markup) => !panMode && (tool === 'select' || (tool === 'valve' && m.type === 'valve'));

  // Drag preview: the markup as it will be when the pointer is released.
  const withDrag = (m: Markup): Markup => {
    if (!drag?.moved || drag.id !== m.id) return m;
    if (drag.kind === 'move') return { ...m, points: shiftPoints(m.points, drag.delta, size) };
    return {
      ...m,
      points: m.points.map((p, i) =>
        i === drag.index ? clampPoint({ x: p.x + drag.delta.x, y: p.y + drag.delta.y }, size.width, size.height) : p,
      ),
    };
  };

  // ---------------------------------------------------------------- pointer handling

  /** A click (or a tap) on the drawing itself, away from any markup. */
  const actAt = (p: Point) => {
    const studio = useStudio.getState();
    if (tool === 'select') studio.select(null);
    else if (isDraftType(tool)) {
      const draft = [...studio.draft, p];
      studio.setDraft(draft);
      // A callout (arrow tip, then the note) and a removal box (two corners) are done at the second click.
      if (draftPointsToFinish(tool) === draft.length) finishDraft(job.id);
    } else if (isSymbolType(tool)) placeSymbol(job.id, tool, p, texts);
  };

  const pinchMetrics = () => {
    const [a, b] = [...touches.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };

  /** Track every finger before markups see it, so a second finger can turn anything into a pinch. */
  const onPointerDownCapture = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== 'touch') return;
    if (e.isPrimary) {
      touches.current.clear();
      gesture.current = null;
    }
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size < 2) return;
    e.stopPropagation();
    if (touches.current.size > 2) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag(null);
    gesture.current = { kind: 'pinch', dist: Math.max(pinchMetrics().dist, 1), zoom: useStudio.getState().zoom };
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      const el = scrollRef.current;
      if (!el || touches.current.size !== 1) return;
      svgRef.current?.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'tap', id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
      return;
    }
    if (e.button === 1 || (e.button === 0 && panMode)) {
      const el = scrollRef.current;
      if (!el) return;
      e.preventDefault();
      panRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
      setPanning(true);
      svgRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    actAt(toPoint(e));
  };

  const onMarkupPointerDown = (e: ReactPointerEvent, m: Markup) => {
    if (e.button !== 0 || !isInteractive(m)) return;
    e.stopPropagation();
    const studio = useStudio.getState();
    if (tool === 'valve') {
      commit(job.id, updateMarkup(job.markups, m.id, { valvePosition: toggleValvePosition(m.valvePosition) }));
      studio.select(m.id);
      return;
    }
    studio.select(m.id);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'move', id: m.id, index: -1, origin: toPoint(e), delta: { x: 0, y: 0 }, moved: false });
  };

  const onVertexPointerDown = (e: ReactPointerEvent, m: Markup, index: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    setDrag({ kind: 'vertex', id: m.id, index, origin: m.points[index], delta: { x: 0, y: 0 }, moved: false });
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') {
      if (!touches.current.has(e.pointerId)) return;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = gesture.current;
      const el = scrollRef.current;
      if (g?.kind === 'pinch') {
        if (el && touches.current.size >= 2) {
          const { dist, mid } = pinchMetrics();
          const rect = el.getBoundingClientRect();
          useStudio.getState().zoomTo(g.zoom * (dist / g.dist), { x: mid.x - rect.left, y: mid.y - rect.top });
        }
        return;
      }
      if (g?.kind === 'tap') {
        if (g.id !== e.pointerId || !el) return;
        const dx = e.clientX - g.x;
        const dy = e.clientY - g.y;
        if (!g.moved && Math.hypot(dx, dy) > TAP_SLOP) g.moved = true;
        if (g.moved) {
          el.scrollLeft = g.left - dx;
          el.scrollTop = g.top - dy;
        }
        return;
      }
      // Otherwise the finger is dragging a markup or a vertex: handled below.
    }
    const pan = panRef.current;
    if (pan && scrollRef.current) {
      scrollRef.current.scrollLeft = pan.left - (e.clientX - pan.x);
      scrollRef.current.scrollTop = pan.top - (e.clientY - pan.y);
      return;
    }
    const p = toPoint(e);
    // No hover on touch: the ghost symbol would only trail the finger.
    if (e.pointerType !== 'touch') useStudio.getState().setCursor(p);
    if (drag) {
      const delta = { x: p.x - drag.origin.x, y: p.y - drag.origin.y };
      setDrag({ ...drag, delta, moved: drag.moved || Math.hypot(delta.x, delta.y) > 3 * px });
    }
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      const g = gesture.current;
      if (g?.kind === 'pinch') {
        const rest = [...touches.current.entries()];
        const el = scrollRef.current;
        if (rest.length === 1 && el) {
          // One finger left after a pinch: carry on panning with it, never a tap.
          const [id, at] = rest[0];
          gesture.current = { kind: 'tap', id, x: at.x, y: at.y, left: el.scrollLeft, top: el.scrollTop, moved: true };
        } else if (rest.length === 0) {
          gesture.current = null;
        }
        return;
      }
      if (g?.kind === 'tap') {
        if (g.id !== e.pointerId) return;
        gesture.current = null;
        if (!g.moved && e.type === 'pointerup') actAt(toPoint(e));
        return;
      }
    }
    if (panRef.current) {
      panRef.current = null;
      setPanning(false);
      return;
    }
    if (!drag) return;
    if (drag.moved) {
      const m = job.markups.find((x) => x.id === drag.id);
      if (m) {
        const next =
          drag.kind === 'move'
            ? translateMarkup(job.markups, m.id, drag.delta, size)
            : moveVertex(
                job.markups,
                m.id,
                drag.index,
                clampPoint({ x: drag.origin.x + drag.delta.x, y: drag.origin.y + drag.delta.y }, size.width, size.height),
              );
        commit(job.id, next);
      }
    }
    setDrag(null);
  };

  const onDoubleClick = () => {
    if (drawingLine && useStudio.getState().draft.length) finishDraft(job.id);
  };

  // ---------------------------------------------------------------- rendering

  const cursorStyle = panning ? 'grabbing' : panMode ? 'grab' : placingSymbol || drawingLine ? 'crosshair' : 'default';
  const removals = pageMarkups.filter((m) => m.type === 'removal');
  // Scope highlights first, so the other lines and every symbol show over the band.
  const lines = [...pageMarkups.filter((m) => m.type === 'scope'), ...pageMarkups.filter((m) => isPolylineType(m.type) && m.type !== 'scope')];
  const symbols = pageMarkups.filter((m) => isSymbolType(m.type));
  const callouts = pageMarkups.filter((m) => m.type === 'callout');

  const renderMarkup = (raw: Markup) => {
    const m = withDrag(raw);
    const interactive = isInteractive(m);
    const selected = m.id === selectedId;
    const hovered = interactive && m.id === hoverId && !drag;
    const isLine = isPolylineType(m.type);
    const isCallout = m.type === 'callout';
    const closed = m.type === 'boundary' && m.points.length >= 3;
    // A callout's leader is hit and highlighted like a line; its box like a symbol.
    const leader = isCallout ? calloutLayout(m.points, m.text, scale).leader : null;
    const outline = isLine ? polylinePath(m.points, closed) : leader ? polylinePath(leader) : '';
    const box = isLine ? null : absoluteBox(m, 3, scale);
    const handles = isLine || isCallout || m.type === 'removal';

    return (
      <g
        key={m.id}
        data-markup-id={m.id}
        data-type={m.type}
        data-tag={m.tag}
        className={interactive ? (tool === 'valve' ? 'cursor-pointer' : 'cursor-move') : undefined}
        pointerEvents={interactive ? undefined : 'none'}
        onPointerDown={(e) => onMarkupPointerDown(e, raw)}
        onPointerEnter={() => interactive && useStudio.getState().setHover(m.id)}
        onPointerLeave={() => useStudio.getState().hoverId === m.id && useStudio.getState().setHover(null)}
      >
        {/* Hover and selection, under the markup */}
        {box && (hovered || selected) && (
          <rect
            {...box}
            rx={3}
            className="fill-selection stroke-selection"
            fillOpacity={selected ? 0.1 : 0.14}
            strokeOpacity={selected ? 1 : 0}
            strokeWidth={1.3 * px}
            strokeDasharray={`${4 * px} ${3 * px}`}
          />
        )}
        {outline && (hovered || selected) && (
          <path
            d={outline}
            fill="none"
            className="stroke-selection"
            strokeOpacity={selected ? 0.55 : 0.35}
            strokeWidth={(selected ? 3 : 6) * px + (selected ? 0 : 2)}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        <g pointerEvents="none">
          <MarkupGlyph markup={m} sectionName={m.sectionId ? sectionNames.get(m.sectionId) : undefined} scale={scale} house={house} />
        </g>
        {m.aiDraft && <DraftOutline markup={m} px={px} scale={scale} />}
        {sheetProblems.has(m.id) && <SheetCheckOutline markup={m} px={px} scale={scale} />}

        {/* Hit areas, only while the markup can be clicked */}
        {interactive && box && <rect {...absoluteBox(m, hitPad, scale)} fill="transparent" />}
        {interactive && outline && (
          <path d={outline} fill="none" stroke="transparent" strokeWidth={Math.max((coarse ? 24 : 12) * px, 4)} pointerEvents="stroke" />
        )}

        {/* Vertex handles: reshape a line, move a callout's arrow tip and box apart, or resize a removal box */}
        {handles &&
          selected &&
          tool === 'select' &&
          m.points.map((p, i) => (
            <rect
              key={i}
              data-vertex={i}
              x={p.x - handle}
              y={p.y - handle}
              width={2 * handle}
              height={2 * handle}
              className="fill-sheet stroke-selection"
              strokeWidth={1.5 * px}
              style={{ cursor: 'crosshair' }}
              onPointerDown={(e) => onVertexPointerDown(e, raw, i)}
            />
          ))}
      </g>
    );
  };

  // Ghost of the symbol about to be placed, with the tag it will get.
  let ghost: ReactNode = null;
  if (placingSymbol && cursor && !drag && isSymbolType(tool)) {
    const tag = (tool === 'valve' && drawingTagForValve(job, cursor, texts)) || previewTag(job.markups, tool);
    const spec = { type: tool, tag, valvePosition: 'closed' as const, ...(tool === 'fitting' ? { fitting: fittingKind } : {}) };
    ghost = (
      <g opacity={0.5} pointerEvents="none">
        <SymbolGlyph spec={spec} point={cursor} scale={scale} style={{ valveColours: house.valveColours }} />
      </g>
    );
  }

  // Line, callout or removal box being drawn, following the pointer.
  let draftLayer: ReactNode = null;
  if (isDraftType(tool) && draft.length > 0) {
    const pts = cursor && !panMode ? [...draft, cursor] : draft;
    draftLayer = (
      <g pointerEvents="none">
        {tool === 'callout' ? (
          <g opacity={0.75}>
            <CalloutGlyph points={pts} scale={scale} />
          </g>
        ) : tool === 'removal' ? (
          <g opacity={0.8}>
            <RemovalGlyph points={pts} scale={scale} />
          </g>
        ) : tool === 'scope' ? (
          <ScopeGlyph points={pts} colour={scopeColourFor(house, sectionForNewMarkups(job, useStudio.getState().newSectionId))} scale={scale} />
        ) : tool === 'newLine' ? (
          <g opacity={0.8}>
            <NewLineGlyph points={pts} scale={scale} />
          </g>
        ) : tool === 'boundary' ? (
          <>
            <path d={cloudPath(pts, false)} fill="none" className="stroke-markup" strokeWidth={1.8} opacity={0.85} />
            {pts.length >= 3 && cursor && (
              <line
                x1={pts[pts.length - 1].x}
                y1={pts[pts.length - 1].y}
                x2={draft[0].x}
                y2={draft[0].y}
                className="stroke-markup"
                strokeWidth={1}
                strokeDasharray={`${4 * px} ${4 * px}`}
                opacity={0.5}
              />
            )}
          </>
        ) : (
          <g opacity={0.85}>
            <PurgeRouteGlyph points={pts} scale={scale} />
          </g>
        )}
        {draft.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={3 * px + 0.6} className="fill-sheet stroke-markup" strokeWidth={1.4 * px + 0.3} />
        ))}
      </g>
    );
  }

  return (
    <svg
      ref={svgRef}
      data-testid="markup-overlay"
      viewBox={`0 0 ${size.width} ${size.height}`}
      className="absolute inset-0 h-full w-full touch-none select-none"
      style={{ cursor: cursorStyle }}
      fontFamily="inherit"
      onPointerDownCapture={onPointerDownCapture}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => !drag && !panRef.current && useStudio.getState().setCursor(null)}
      onDoubleClick={onDoubleClick}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
    >
      <rect width={size.width} height={size.height} fill="transparent" />
      {removals.map(renderMarkup)}
      {lines.map(renderMarkup)}
      {symbols.map(renderMarkup)}
      {callouts.map(renderMarkup)}
      {revisionMarks(job).map((c) => {
        const m = pageMarkups.find((x) => x.id === c.markupId);
        if (!m) return null;
        const pts = revisionCloudCorners(withDrag(m), 9, scale);
        const tx = pts[1].x + 4;
        const ty = pts[1].y - 4;
        return (
          <g key={c.markupId} pointerEvents="none" data-revision-mark={c.rev} {...(c.cloud ? { 'data-revision-cloud': c.rev } : {})}>
            <title>
              {c.comment ? `Rev ${c.rev} client comment: ${c.comment}` : c.change ? `Changed in revision ${c.rev}: ${c.change}` : `Added in revision ${c.rev}`}
            </title>
            {c.cloud && <path d={cloudPath(pts, true, 9)} fill="none" className="stroke-markup" strokeWidth={1.4} />}
            <polygon points={`${tx},${ty - 8.1} ${tx + 7},${ty + 4} ${tx - 7},${ty + 4}`} className="fill-sheet stroke-markup" strokeWidth={1.3} />
            <text x={tx} y={ty + 2.6} textAnchor="middle" fontSize={7} fontWeight={700} className="fill-markup">
              {c.rev}
            </text>
          </g>
        );
      })}
      {deletedMarks(job)
        .filter((d) => d.markup.page === pageNumber)
        .map(({ rev, markup: m }) => {
          // Where a markup was deleted in this revision: cloud, triangle and its tag struck through.
          const pts = revisionCloudCorners(m, 9, scale);
          const tx = pts[1].x + 4;
          const ty = pts[1].y - 4;
          const cx = (pts[0].x + pts[2].x) / 2;
          const cy = (pts[0].y + pts[2].y) / 2;
          const half = m.tag.length * 2.3 + 1.5;
          return (
            <g key={`deleted-${m.id}`} pointerEvents="none" data-deleted-mark={m.tag}>
              <title>{`${m.tag} deleted in revision ${rev}`}</title>
              <path d={cloudPath(pts, true, 9)} fill="none" className="stroke-markup" strokeWidth={1.4} />
              <polygon points={`${tx},${ty - 8.1} ${tx + 7},${ty + 4} ${tx - 7},${ty + 4}`} className="fill-sheet stroke-markup" strokeWidth={1.3} />
              <text x={tx} y={ty + 2.6} textAnchor="middle" fontSize={7} fontWeight={700} className="fill-markup">
                {rev}
              </text>
              <text x={cx} y={cy + 2.5} textAnchor="middle" fontSize={7} fontWeight={700} className="fill-markup">
                {m.tag}
              </text>
              <line x1={cx - half} y1={cy} x2={cx + half} y2={cy} className="stroke-markup" strokeWidth={0.9} />
            </g>
          );
        })}
      {draftLayer}
      {ghost}
    </svg>
  );
}
