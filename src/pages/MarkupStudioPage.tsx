import { X } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DrawingViewer } from '@/components/markup/DrawingViewer';
import { NoDrawing } from '@/components/markup/NoDrawing';
import { PropertiesPanel } from '@/components/markup/PropertiesPanel';
import { RegisterPanel } from '@/components/markup/RegisterPanel';
import { StudioToolbar } from '@/components/markup/StudioToolbar';
import { useStudio } from '@/components/markup/studioStore';
import { useStudioKeyboard } from '@/components/markup/useStudioKeyboard';
import { useCurrentJob } from '@/hooks/useCurrentJob';
import { cx } from '@/lib/cx';

/**
 * Holds the right-hand panel. From md up it is a column beside the drawing;
 * below that it is a bottom sheet over the drawing, opened from the toolbar.
 */
function PanelDock({ children }: { children: ReactNode }) {
  const open = useStudio((s) => s.sheetOpen);
  const setOpen = useStudio((s) => s.setSheetOpen);
  return (
    <div
      data-testid="studio-panel"
      className={cx(
        'flex shrink-0',
        'max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:h-[62%] max-md:flex-col max-md:overflow-hidden',
        'max-md:rounded-t-2xl max-md:border-t max-md:border-line max-md:bg-surface max-md:shadow-[0_-12px_40px_rgb(0_0_0/0.25)]',
        !open && 'max-md:hidden',
      )}
    >
      <div className="relative flex h-8 shrink-0 items-center justify-center md:hidden">
        <span className="h-1 w-10 rounded-full bg-line-strong" aria-hidden />
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close panel"
          className="absolute top-0.5 right-1.5 grid size-8 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>
      {children}
    </div>
  );
}

/** The hero screen: client PDF on the left, markup tools on top, properties on the right. */
export function MarkupStudioPage() {
  const job = useCurrentJob();
  const reset = useStudio((s) => s.reset);
  const panel = useStudio((s) => s.panel);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    reset();
  }, [job.id, reset]);

  // ?focus=<markup id> (from the Lists page) selects that markup and scrolls to it.
  const focusId = params.get('focus');
  useEffect(() => {
    if (!focusId) return;
    const markup = job.markups.find((m) => m.id === focusId);
    if (markup) useStudio.getState().focusMarkup(markup.id, markup.page);
    setParams({}, { replace: true });
    // Only react to a new focus request, not to later markup edits.
  }, [focusId]);

  useStudioKeyboard(job.id);

  if (!job.drawing) return <NoDrawing job={job} />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StudioToolbar job={job} />
      <div className="relative flex min-h-0 flex-1">
        <DrawingViewer job={job} />
        <PanelDock>{panel === 'register' ? <RegisterPanel job={job} /> : <PropertiesPanel job={job} />}</PanelDock>
      </div>
    </div>
  );
}
