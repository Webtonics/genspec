import type { Tone } from '@/lists/buildLists';

/** Status chip colours (red, amber, green), in engineering and SCADA modes. */
export const TONE_CLASSES: Record<Tone, string> = {
  red: 'bg-red-50 text-red-700 ring-red-600/25 scada:bg-red-500/10 scada:text-red-400 scada:ring-red-400/30',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/30 scada:bg-[#FFB020]/10 scada:text-[#FFB020] scada:ring-[#FFB020]/30',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/25 scada:bg-[#00E87B]/10 scada:text-[#00E87B] scada:ring-[#00E87B]/30',
  muted: 'text-muted ring-line',
};
