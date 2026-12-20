import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type HelpTab = 'page' | 'job' | 'basics' | 'glossary';

type HelpState = {
  open: boolean;
  tab: HelpTab;
  /** Glossary entry to show and scroll to. */
  termId: string | null;
  /** The dashboard's "new to this" card was closed. Persisted. */
  introDismissed: boolean;
  openHelp: (tab?: HelpTab) => void;
  /** Open the glossary at one entry. */
  showTerm: (termId: string) => void;
  setTab: (tab: HelpTab) => void;
  close: () => void;
  dismissIntro: () => void;
  restoreIntro: () => void;
};

export const useHelp = create<HelpState>()(
  persist(
    (set) => ({
      open: false,
      tab: 'page',
      termId: null,
      introDismissed: false,
      openHelp: (tab) => set((s) => ({ open: true, tab: tab ?? s.tab, termId: null })),
      showTerm: (termId) => set({ open: true, tab: 'glossary', termId }),
      setTab: (tab) => set({ tab, termId: null }),
      close: () => set({ open: false }),
      dismissIntro: () => set({ introDismissed: true }),
      restoreIntro: () => set({ introDismissed: false }),
    }),
    {
      name: 'genspec-help',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ introDismissed: s.introDismissed }),
    },
  ),
);
