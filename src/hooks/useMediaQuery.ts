import { useCallback, useSyncExternalStore } from 'react';

/** Live result of a CSS media query, e.g. '(pointer: coarse)'. False where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches),
    () => false,
  );
}

/** A touch screen is the main pointer: bigger hit areas and "tap" wording. */
export const useCoarsePointer = () => useMediaQuery('(pointer: coarse)');
