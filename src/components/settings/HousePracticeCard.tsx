import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { DEFAULT_HOUSE_PRACTICE as D, type HousePoint, type HousePractice, calloutText } from '@/rules/housePractice';
import { useSettingsStore } from '@/store/settingsStore';
import { Button } from '../ui/Button';
import { TextInput } from '../ui/NumberInput';
import { Card, CardHeader } from '../ui/Page';
import { RuleStatus } from '../ui/RuleStatus';

type CalloutPoint = keyof HousePractice['callouts'];

const POINT_LABELS: Record<HousePoint, string> = {
  spade: 'Spade',
  blind: 'Blind',
  vent: 'Vent',
  drain: 'Drain',
  fill: 'Fill point (water)',
  injection: 'Nitrogen injection point',
  gauge: 'Gauge',
  recorder: 'Recorder',
  valve: 'Valve',
};

const CALLOUT_EXAMPLE_TAGS: Record<CalloutPoint, string> = { spade: 'SP3', blind: 'SP5', vent: 'V1', drain: 'D1', fill: 'F1', injection: 'F1', gauge: 'PI-101' };

const textarea =
  'w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-primary focus:ring-2 focus:ring-primary/20';

function Row({ label, help, children }: { label: string; help: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-2 border-b border-line px-4 py-4 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5">
      <div className="min-w-0">
        <div className="text-sm font-medium text-ink">{label}</div>
        <div className="mt-0.5 text-xs leading-relaxed text-muted">{help}</div>
      </div>
      <div className="flex flex-col items-start gap-1.5 sm:items-end">{children}</div>
    </div>
  );
}

function Check({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 cursor-pointer accent-primary" />
      {label}
    </label>
  );
}

/**
 * How this business marks up a test pack. Drawing conventions only: colours, numbering,
 * callout wording and when each point is used. Every value starts as a default read from
 * the engineers' own marked-up packs, to be confirmed.
 */
export function HousePracticeCard() {
  const hp = useSettingsStore((s) => s.housePractice);
  const set = useSettingsStore((s) => s.setHousePractice);
  const reset = useSettingsStore((s) => s.resetHousePractice);
  const isDefault = JSON.stringify(hp) === JSON.stringify(D);

  const setColour = (i: number, colour: string) => set({ scopeColours: hp.scopeColours.map((c, k) => (k === i ? colour : c)) });
  const setCallout = (p: CalloutPoint, v: string) => set({ callouts: { ...hp.callouts, [p]: v } });
  const setUse = (p: HousePoint, v: string) => set({ pointUse: { ...hp.pointUse, [p]: v } });

  return (
    <Card className="overflow-hidden" data-testid="house-practice">
      <CardHeader
        title="House practice"
        description="How your engineers mark up a test pack, so GenSpec's drawings and the AI's suggestions match theirs. Drawing conventions only: test pressures stay in the rule tables above."
        actions={
          <Button onClick={() => window.confirm('Put every house practice value back to its default?') && reset()} disabled={isDefault}>
            <RotateCcw size={15} />
            Reset
          </Button>
        }
      />

      <Row label="Scope highlight colours" help="The test pack scope is highlighted along the pipe, one colour per test section in order. The legend in the test pack shows each colour with its test pressure.">
        <div className="flex gap-2">
          {hp.scopeColours.map((c, i) => (
            <label key={i} className="flex flex-col items-center gap-1 text-[11px] text-muted">
              <input
                type="color"
                value={c}
                aria-label={`Scope colour ${i + 1}`}
                onChange={(e) => setColour(i, e.target.value.toUpperCase())}
                className="h-8 w-10 cursor-pointer rounded border border-line bg-surface p-0.5"
              />
              Section {i + 1}
            </label>
          ))}
        </div>
        <RuleStatus
          isDefault={JSON.stringify(hp.scopeColours) === JSON.stringify(D.scopeColours)}
          onReset={() => set({ scopeColours: [...D.scopeColours] })}
        />
      </Row>

      <Row label="Valve colours" help="Fill each valve green when open and red when closed, as the line-up reads at a glance. Off: closed valves solid, open valves hollow.">
        <Check checked={hp.valveColours} label="Green open, red closed" onChange={(valveColours) => set({ valveColours })} />
        <RuleStatus isDefault={hp.valveColours === D.valveColours} onReset={() => set({ valveColours: D.valveColours })} />
      </Row>

      <Row
        label="Valve line-up numbers"
        help={`Every valve in the pack is numbered for the line-up, its drawing tag kept: ${hp.lineupPrefix || 'v'}1, ${hp.lineupPrefix || 'v'}2... Numbers freeze when the pack is first approved.`}
      >
        <TextInput value={hp.lineupPrefix} aria-label="Line-up number prefix" className="w-20 font-mono" onChange={(lineupPrefix) => set({ lineupPrefix })} />
        <Check
          checked={hp.lateSuffix}
          label={`Late valves take a letter (${hp.lineupPrefix || 'v'}41a)`}
          onChange={(lateSuffix) => set({ lateSuffix })}
        />
        <RuleStatus
          isDefault={hp.lineupPrefix === D.lineupPrefix && hp.lateSuffix === D.lateSuffix}
          onReset={() => set({ lineupPrefix: D.lineupPrefix, lateSuffix: D.lateSuffix })}
        />
      </Row>

      <Row label="Spade and blind tags" help={`One series for spades and blinds: ${hp.isolationPrefix || 'B'}1, ${hp.isolationPrefix || 'B'}2... Existing tags follow when this changes, except tags typed by hand.`}>
        <TextInput value={hp.isolationPrefix} aria-label="Spade and blind tag prefix" className="w-20 font-mono" onChange={(isolationPrefix) => set({ isolationPrefix })} />
        <RuleStatus isDefault={hp.isolationPrefix === D.isolationPrefix} defaultText={D.isolationPrefix} onReset={() => set({ isolationPrefix: D.isolationPrefix })} />
      </Row>

      <div className="border-b border-line px-4 pt-4 pb-1 sm:px-5">
        <div className="text-sm font-medium text-ink">Callout wording</div>
        <div className="mt-0.5 text-xs text-muted">The note added beside a point with "Add house callout" in the Markup studio. {'{tag}'} is replaced with its tag.</div>
      </div>
      {(Object.keys(D.callouts) as CalloutPoint[]).map((p) => (
        <Row key={p} label={POINT_LABELS[p]} help={`Gives: ${calloutText(hp.callouts[p], CALLOUT_EXAMPLE_TAGS[p]) || '(nothing)'}`}>
          <TextInput value={hp.callouts[p]} aria-label={`Callout for ${POINT_LABELS[p]}`} className="w-full sm:w-80" onChange={(v) => setCallout(p, v)} />
          <RuleStatus isDefault={hp.callouts[p] === D.callouts[p]} onReset={() => setCallout(p, D.callouts[p])} />
        </Row>
      ))}

      <div className="border-b border-line px-4 pt-4 pb-1 sm:px-5">
        <div className="text-sm font-medium text-ink">When each point is used</div>
        <div className="mt-0.5 text-xs text-muted">Plain words for the engineer, also given to the AI when it reads a drawing.</div>
      </div>
      {(Object.keys(D.pointUse) as HousePoint[]).map((p) => (
        <Row key={p} label={POINT_LABELS[p]} help="">
          <textarea
            value={hp.pointUse[p]}
            aria-label={`When to use: ${POINT_LABELS[p]}`}
            rows={2}
            onChange={(e) => setUse(p, e.target.value)}
            className={cx(textarea, 'sm:w-[28rem]')}
          />
          <RuleStatus isDefault={hp.pointUse[p] === D.pointUse[p]} onReset={() => setUse(p, D.pointUse[p])} />
        </Row>
      ))}
    </Card>
  );
}
