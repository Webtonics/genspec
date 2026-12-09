import { create } from 'zustand';
import { isDesignChangeType } from '@/markup/ops';
import type { FittingKind, MarkupType, Point } from '@/model/types';

export type Tool = 'select' | 'pan' | MarkupType;

/**
 * The toolbar shows test pack tools or design change (redline) tools. Select, pan, notes
 * and valves are in both: a valve placed with the design change tools is a new valve.
 */
export type ToolSet = 'test' | 'change';

/** The set a tool belongs to, or null for the tools both sets share. */
export function toolSetOf(tool: Tool): ToolSet | null {
  if (tool === 'select' || tool === 'pan' || tool === 'callout' || tool === 'valve') return null;
  return isDesignChangeType(tool) ? 'change' : 'test';
}

/** Viewport-relative position (px) to keep fixed while zooming. */
export type ZoomAnchor = { x: number; y: number };

/** What the right-hand panel shows. */
export type SidePanel = 'properties' | 'register';

/** A spot on the drawing to point at, e.g. a tag from the AI drawing register. */
export type LocateRequest = { point: Point; page: number; label: string; nonce: number };

export const ZOOM_MIN = 0.2;
/** Locating something zooms in at least this far, so the spot is readable. */
const LOCATE_ZOOM = 1.75;
export const ZOOM_MAX = 6;
const clampZoom = (z: number) => Math.min(Math.max(z, ZOOM_MIN), ZOOM_MAX);

/** Below the md breakpoint the side panel becomes a bottom sheet over the drawing. */
export const NARROW_QUERY = '(max-width: 767.98px)';
const isNarrow = () => typeof window !== 'undefined' && window.matchMedia?.(NARROW_QUERY).matches;

type StudioState = {
  tool: Tool;
  toolSet: ToolSet;
  /** The fitting the Fitting tool places next. */
  fittingKind: FittingKind;
  selectedId: string | null;
  hoverId: string | null;
  pageNumber: number;
  zoom: number;
  zoomAnchor: ZoomAnchor | null;
  /** Bumped to ask the viewer to fit the page. */
  fitNonce: number;
  /** Points of a line, callout or removal box being drawn. */
  draft: Point[];
  /** Pointer position on the page, in points. */
  cursor: Point | null;
  spaceHeld: boolean;
  showLegend: boolean;
  /** Section for new markups: undefined means the job's first section, null means unassigned. */
  newSectionId: string | null | undefined;
  /** Bumped to ask the viewer to scroll a markup into view. */
  focus: { id: string; nonce: number } | null;
  panel: SidePanel;
  /** Narrow screens only: whether the panel is open as a bottom sheet. */
  sheetOpen: boolean;
  locate: LocateRequest | null;

  /** Pick a tool. The toolbar switches to the tool's set, e.g. for a keyboard shortcut. */
  setTool: (tool: Tool) => void;
  /** Show another tool set. A tool from the other set gives way to Select. */
  setToolSet: (toolSet: ToolSet) => void;
  setFittingKind: (kind: FittingKind) => void;
  select: (id: string | null) => void;
  setHover: (id: string | null) => void;
  setPage: (page: number) => void;
  zoomTo: (zoom: number, anchor?: ZoomAnchor) => void;
  zoomBy: (factor: number, anchor?: ZoomAnchor) => void;
  requestFit: () => void;
  setDraft: (draft: Point[]) => void;
  setCursor: (cursor: Point | null) => void;
  setSpaceHeld: (held: boolean) => void;
  toggleLegend: () => void;
  setNewSection: (id: string | null) => void;
  focusMarkup: (id: string, page: number) => void;
  setPanel: (panel: SidePanel) => void;
  setSheetOpen: (open: boolean) => void;
  /** Scroll to a point (in page points) and pulse a marker on it. */
  locatePoint: (point: Point, page: number, label: string) => void;
  reset: () => void;
};

const initial = {
  tool: 'select' as Tool,
  toolSet: 'test' as ToolSet,
  fittingKind: 'reducer' as FittingKind,
  selectedId: null,
  hoverId: null,
  pageNumber: 1,
  zoom: 1,
  zoomAnchor: null,
  draft: [],
  cursor: null,
  spaceHeld: false,
  newSectionId: undefined,
  focus: null,
  panel: 'properties' as SidePanel,
  sheetOpen: false,
  locate: null,
};

/** Transient Markup studio state (not persisted): tool, selection, zoom, drafts. */
export const useStudio = create<StudioState>()((set, get) => ({
  ...initial,
  fitNonce: 0,
  // The floating legend would cover most of a phone screen, so it starts hidden there.
  showLegend: !isNarrow(),

  setTool: (tool) => set((s) => ({ tool, draft: [], sheetOpen: false, toolSet: toolSetOf(tool) ?? s.toolSet })),
  setToolSet: (toolSet) =>
    set((s) => {
      const own = toolSetOf(s.tool);
      return own && own !== toolSet ? { toolSet, tool: 'select', draft: [] } : { toolSet };
    }),
  setFittingKind: (fittingKind) => set({ fittingKind }),
  select: (selectedId) => set({ selectedId }),
  setHover: (hoverId) => set({ hoverId }),
  setPage: (pageNumber) => set({ pageNumber, selectedId: null, draft: [] }),
  zoomTo: (zoom, anchor) => set({ zoom: clampZoom(zoom), zoomAnchor: anchor ?? null }),
  zoomBy: (factor, anchor) => set({ zoom: clampZoom(get().zoom * factor), zoomAnchor: anchor ?? null }),
  requestFit: () => set({ fitNonce: get().fitNonce + 1 }),
  setDraft: (draft) => set({ draft }),
  setCursor: (cursor) => set({ cursor }),
  setSpaceHeld: (spaceHeld) => set({ spaceHeld }),
  toggleLegend: () => set({ showLegend: !get().showLegend }),
  setNewSection: (newSectionId) => set({ newSectionId }),
  // Showing something on the drawing closes the bottom sheet so it is not hidden behind it.
  focusMarkup: (id, page) => set({ selectedId: id, pageNumber: page, focus: { id, nonce: Date.now() }, sheetOpen: false }),
  setPanel: (panel) => set(panel === 'register' ? { panel, sheetOpen: true } : { panel }),
  setSheetOpen: (sheetOpen) => set({ sheetOpen }),
  locatePoint: (point, page, label) =>
    set((s) => ({
      ...(s.pageNumber !== page ? { pageNumber: page, selectedId: null, draft: [] } : {}),
      sheetOpen: false,
      zoom: clampZoom(Math.max(s.zoom, LOCATE_ZOOM)),
      zoomAnchor: null,
      locate: { point, page, label, nonce: Date.now() },
    })),
  reset: () => set({ ...initial, fitNonce: get().fitNonce + 1 }),
}));
