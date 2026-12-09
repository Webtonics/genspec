import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Maximize,
  MousePointer2,
  PanelBottomOpen,
  Redo2,
  RotateCwSquare,
  ScanText,
  Shapes,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { cx } from '@/lib/cx';
import type { Job } from '@/model/types';
import { useCanRedo, useCanUndo } from '@/store/markupHistoryStore';
import { stepHistory, turnSheet } from './actions';
import { MarkupIcon } from './MarkupGlyph';
import { NARROW_QUERY, useStudio } from './studioStore';
import { TOOL_SETS, type ToolDef, toolGroups } from './tools';

const Divider = ({ className }: { className?: string }) => (
  <span className={cx('mx-1 h-8 w-px shrink-0 bg-line sm:mx-1.5', className)} aria-hidden />
);

function ToolButton({ def, active, onClick }: { def: ToolDef; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${def.label} tool`}
      aria-pressed={active}
      title={`${def.label} (${def.key})`}
      onClick={onClick}
      className={cx(
        'flex h-11 min-w-11 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 transition-colors lg:h-12',
        'focus-visible:outline-2 focus-visible:outline-primary',
        active ? 'bg-primary/10 ring-1 ring-primary/50' : 'hover:bg-surface-2',
      )}
    >
      {def.tool === 'select' ? (
        <MousePointer2 size={19} className={active ? 'text-primary' : 'text-ink'} />
      ) : def.tool === 'pan' ? (
        <Hand size={19} className={active ? 'text-primary' : 'text-ink'} />
      ) : (
        <MarkupIcon type={def.tool} className="size-6" />
      )}
      <span className={cx('hidden text-[10px] leading-none font-medium xl:block', active ? 'text-primary' : 'text-muted')}>
        {def.short}
      </span>
    </button>
  );
}

function ActionButton({
  label,
  onClick,
  disabled,
  active,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors',
        'focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-35',
        active ? 'bg-primary/10 text-primary' : 'text-ink hover:bg-surface-2',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Switch between the test pack tools and the design change tools. */
function ToolSetSwitch() {
  const toolSet = useStudio((s) => s.toolSet);
  const setToolSet = useStudio((s) => s.setToolSet);
  return (
    <div role="radiogroup" aria-label="Tool set" className="mr-1 flex shrink-0 flex-col gap-0.5 rounded-lg bg-surface-2 p-0.5 sm:mr-1.5" data-testid="tool-set">
      {TOOL_SETS.map((s) => {
        const active = toolSet === s.set;
        return (
          <button
            key={s.set}
            type="button"
            role="radio"
            aria-checked={active}
            title={`${s.label} tools`}
            onClick={() => setToolSet(s.set)}
            className={cx(
              'h-5 cursor-pointer rounded-md px-2 text-[10px] leading-none font-semibold whitespace-nowrap transition-colors lg:h-5.5',
              'focus-visible:outline-2 focus-visible:outline-primary',
              active ? 'bg-surface text-primary shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink',
            )}
          >
            <span className="2xl:hidden">{s.short}</span>
            <span className="max-2xl:hidden">{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function StudioToolbar({ job }: { job: Job }) {
  const tool = useStudio((s) => s.tool);
  const setTool = useStudio((s) => s.setTool);
  const toolSet = useStudio((s) => s.toolSet);
  const zoom = useStudio((s) => s.zoom);
  const zoomBy = useStudio((s) => s.zoomBy);
  const requestFit = useStudio((s) => s.requestFit);
  const pageNumber = useStudio((s) => s.pageNumber);
  const setPage = useStudio((s) => s.setPage);
  const showLegend = useStudio((s) => s.showLegend);
  const toggleLegend = useStudio((s) => s.toggleLegend);
  const panel = useStudio((s) => s.panel);
  const setPanel = useStudio((s) => s.setPanel);
  const sheetOpen = useStudio((s) => s.sheetOpen);
  const setSheetOpen = useStudio((s) => s.setSheetOpen);
  const canUndo = useCanUndo(job.id);
  const canRedo = useCanRedo(job.id);
  const pageCount = job.drawing?.pageCount ?? 1;

  return (
    // One row from lg up. Below that the tools get their own scrolling row and the actions sit underneath.
    <div
      className="flex shrink-0 flex-col border-b border-line bg-surface lg:h-16 lg:flex-row lg:items-center lg:overflow-x-auto lg:px-3"
      role="toolbar"
      aria-label="Markup tools"
    >
      <div className="flex h-13 items-center overflow-x-auto px-2 scrollbar-thin lg:h-auto lg:overflow-visible lg:px-0">
        <ToolSetSwitch />
        {toolGroups(toolSet).map((group, i) => (
          <Fragment key={group[0].tool}>
            {i > 0 && <Divider />}
            <div className="flex gap-0.5">
              {group.map((def) => (
                <ToolButton key={def.tool} def={def} active={tool === def.tool} onClick={() => setTool(def.tool)} />
              ))}
            </div>
          </Fragment>
        ))}
      </div>

      <div className="flex h-11 items-center gap-0.5 overflow-x-auto border-t border-line px-2 scrollbar-thin lg:ml-auto lg:h-auto lg:overflow-visible lg:border-0 lg:pr-0 lg:pl-4">
        <button
          type="button"
          aria-pressed={panel === 'register'}
          title="AI reads the drawing: tags, design data and suggested test limits"
          data-testid="read-drawing"
          data-tour="read-drawing"
          onClick={() => {
            // On a phone the register may be the panel but tucked away: bring the sheet back rather than switching.
            if (panel === 'register' && !sheetOpen && window.matchMedia(NARROW_QUERY).matches) setSheetOpen(true);
            else setPanel(panel === 'register' ? 'properties' : 'register');
          }}
          className={cx(
            'flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-colors',
            'focus-visible:outline-2 focus-visible:outline-primary',
            panel === 'register' ? 'bg-primary/10 text-primary ring-1 ring-primary/50' : 'text-ink ring-1 ring-line hover:bg-surface-2',
          )}
        >
          <ScanText size={16} />
          <span className="max-sm:hidden">Read drawing</span>
          <span className="sm:hidden">Read</span>
        </button>
        <Divider />
        <ActionButton label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => stepHistory(job.id, 'undo')}>
          <Undo2 size={18} />
        </ActionButton>
        <ActionButton label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => stepHistory(job.id, 'redo')}>
          <Redo2 size={18} />
        </ActionButton>
        <Divider />
        {pageCount > 1 && (
          <>
            <ActionButton label="Previous page" disabled={pageNumber <= 1} onClick={() => setPage(pageNumber - 1)}>
              <ChevronLeft size={18} />
            </ActionButton>
            <span className="px-1 text-xs whitespace-nowrap text-muted tabular-nums">
              Page {pageNumber} of {pageCount}
            </span>
            <ActionButton label="Next page" disabled={pageNumber >= pageCount} onClick={() => setPage(pageNumber + 1)}>
              <ChevronRight size={18} />
            </ActionButton>
            <Divider />
          </>
        )}
        <ActionButton label="Zoom out (-)" onClick={() => zoomBy(0.8)} className="max-sm:hidden">
          <ZoomOut size={18} />
        </ActionButton>
        <button
          type="button"
          onClick={requestFit}
          title="Fit page (0)"
          className="h-9 w-12 shrink-0 cursor-pointer rounded-lg text-xs font-medium text-ink tabular-nums hover:bg-surface-2 sm:w-14"
        >
          {Math.round(zoom * 100)}%
        </button>
        <ActionButton label="Zoom in (+)" onClick={() => zoomBy(1.25)} className="max-sm:hidden">
          <ZoomIn size={18} />
        </ActionButton>
        <ActionButton label="Fit page (0)" onClick={requestFit} className="max-sm:hidden">
          <Maximize size={17} />
        </ActionButton>
        <ActionButton
          label="Turn sheet 90° clockwise, for a drawing scanned sideways"
          disabled={!job.drawing}
          onClick={() => void turnSheet(job.id)}
        >
          <RotateCwSquare size={18} />
        </ActionButton>
        <Divider className="max-sm:hidden" />
        <ActionButton label={showLegend ? 'Hide legend' : 'Show legend'} active={showLegend} onClick={toggleLegend}>
          <Shapes size={18} />
        </ActionButton>
        <button
          type="button"
          aria-pressed={sheetOpen}
          onClick={() => setSheetOpen(!sheetOpen)}
          className={cx(
            'ml-auto flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition-colors md:hidden',
            'focus-visible:outline-2 focus-visible:outline-primary',
            sheetOpen ? 'bg-primary/10 text-primary ring-1 ring-primary/50' : 'text-ink ring-1 ring-line hover:bg-surface-2',
          )}
        >
          <PanelBottomOpen size={16} />
          {panel === 'register' ? 'Register' : 'Markups'}
        </button>
      </div>
    </div>
  );
}
