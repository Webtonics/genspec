import { type ReactNode, type SyntheticEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY_BY_ID } from '@/help/glossary';
import { useHelp } from '@/help/helpStore';
import { cx } from '@/lib/cx';

const WIDTH = 300;
const GAP = 6;

type Place = { left: number; top: number; above: boolean };

/**
 * An engineering word with a dotted underline. Click or tap it (or focus it and press
 * Enter) for a plain-English meaning, with a link to the full glossary.
 *
 * A span rather than a button, so a <label> around it still belongs to its input; clicks
 * are stopped from reaching the label.
 */
export function Term({ id, children, className }: { id: string; children?: ReactNode; className?: string }) {
  const entry = GLOSSARY_BY_ID[id];
  const showTerm = useHelp((s) => s.showTerm);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const height = pop.current?.offsetHeight ?? 160;
    const above = r.bottom + GAP + height > window.innerHeight && r.top - GAP - height > 0;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - WIDTH - 8);
    setPlace({ left, top: above ? r.top - GAP - height : r.bottom + GAP, above });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!anchor.current?.contains(t) && !pop.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        anchor.current?.focus();
      }
    };
    const shut = () => setOpen(false);
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', shut, true);
    window.addEventListener('resize', shut);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', shut, true);
      window.removeEventListener('resize', shut);
    };
  }, [open]);

  if (!entry) return <>{children}</>;

  const toggle = (e: SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen((o) => !o);
  };

  return (
    <>
      <span
        ref={anchor}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${typeof children === 'string' ? children : entry.term}: what does this mean?`}
        onClick={toggle}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && toggle(e)}
        className={cx(
          'cursor-help underline decoration-dotted decoration-1 underline-offset-[3px] decoration-current/50 hover:decoration-primary',
          'focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-primary',
          className,
        )}
      >
        {children ?? entry.term}
      </span>
      {open &&
        createPortal(
          <div
            ref={pop}
            role="dialog"
            aria-label={entry.term}
            data-testid="term-popover"
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[60] rounded-lg bg-surface p-3.5 text-left text-sm font-normal normal-case tracking-normal shadow-xl ring-1 ring-line"
            style={{ width: WIDTH, left: place?.left ?? -9999, top: place?.top ?? -9999 }}
          >
            <div className="font-semibold text-ink">{entry.term}</div>
            <p className="mt-1 leading-relaxed text-muted">{entry.plain}</p>
            {entry.why && <p className="mt-1.5 leading-relaxed text-ink">{entry.why}</p>}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                showTerm(entry.id);
              }}
              className="mt-2 cursor-pointer text-xs font-medium text-primary hover:underline"
            >
              Open in the word list
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
