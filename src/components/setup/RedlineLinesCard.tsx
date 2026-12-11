import { CircleAlert, Plus, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { fmtValue, plural } from '@/lib/format';
import { fmtSize } from '@/markup/shapes';
import { MARKUP_TYPE_LABELS } from '@/model/options';
import { type RedlineLine, addSectionsFromLines, lineDifferences, redlineLines, sectionFromLines } from '@/model/redline';
import type { Job } from '@/model/types';
import { jobPath } from '@/navigation';
import { useJobStore } from '@/store/jobStore';
import { useJobListFields } from '@/store/listStore';
import { useMarkupHistory } from '@/store/markupHistoryStore';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Page';

/**
 * The new lines drawn or marked on a redline, each with the test section it is tested in.
 * A line not in one yet becomes a section of its own in one click, carrying its size and
 * length; a section that no longer matches its lines can be brought back in line.
 */
export function RedlineLinesCard({ job }: { job: Job }) {
  const fields = useJobListFields(job.id);
  const updateJob = useJobStore((s) => s.updateJob);
  const updateSection = useJobStore((s) => s.updateSection);
  const lines = redlineLines(job, fields);
  if (lines.length === 0) return null;

  const loose = lines.filter((l) => !l.section);
  const add = (ids: string[]) => {
    const result = addSectionsFromLines(job, ids, fields);
    if (result.added.length === 0) return;
    updateJob(job.id, { sections: result.sections });
    useMarkupHistory.getState().commit(job.id, result.markups);
  };
  const linesIn = (sectionId: string) => lines.filter((l) => l.section?.id === sectionId);

  return (
    <Card className="overflow-hidden" data-testid="redline-lines">
      <CardHeader
        title="New lines on the redline"
        description={
          <>
            Each new line can be tested as a section of its own. Its size and length come from the{' '}
            <Link to={`${jobPath(job.id, 'lists')}?tab=newLines`} className="text-primary hover:underline">
              new line list
            </Link>
            , and the tie-ins, valves and joints placed on it join the same section.
          </>
        }
        actions={
          loose.length > 1 && (
            <Button onClick={() => add(loose.map((l) => l.markup.id))}>
              <Plus size={15} />
              Add {plural(loose.length, 'section')}
            </Button>
          )
        }
      />
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-2 text-left text-xs font-semibold text-muted">
            <th className="py-2.5 pr-2 pl-5">Line</th>
            <th className="px-2 py-2.5">Shown as</th>
            <th className="px-2 py-2.5">Size</th>
            <th className="px-2 py-2.5">Length</th>
            <th className="px-2 py-2.5 pr-5">Test section</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <LineRow
              key={line.markup.id}
              line={line}
              differences={line.section ? lineDifferences(line.section, linesIn(line.section.id)) : []}
              onAdd={() => add([line.markup.id])}
              onMatch={() => line.section && updateSection(job.id, line.section.id, sectionFromLines(linesIn(line.section.id), line.section))}
            />
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-5 py-3 text-xs text-muted">
        A new section takes the standard outside diameter and the standard weight (STD) wall from ASME B36.10M for the
        line size (default, confirm with engineer against the pipe class). Enter its design pressure, elevations and
        hold in the table above.
      </p>
    </Card>
  );
}

function LineRow({ line, differences, onAdd, onMatch }: { line: RedlineLine; differences: string[]; onAdd: () => void; onMatch: () => void }) {
  const m = line.markup;
  return (
    <tr className="border-b border-line align-top last:border-0" data-line={m.tag}>
      <td className="py-2.5 pr-2 pl-5 font-mono font-semibold text-ink">{m.tag}</td>
      <td className="px-2 py-2.5 text-muted">{MARKUP_TYPE_LABELS[m.type]}</td>
      <td className="px-2 py-2.5 tabular-nums">{fmtSize(m.size) || <span className="text-muted">Not set</span>}</td>
      <td className="px-2 py-2.5 tabular-nums">
        {line.lengthM !== undefined ? `${fmtValue(line.lengthM)} m` : <span className="text-muted">Not set</span>}
      </td>
      <td className="px-2 py-2 pr-5">
        {line.section ? (
          <div>
            <span className="font-mono font-semibold text-ink">{line.section.name}</span>
            {differences.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-700 scada:text-[#FFB020]" data-testid="line-differs">
                <span className="flex gap-1.5">
                  <CircleAlert size={13} className="mt-0.5 shrink-0" />
                  Differs: {differences.join('; ')}.
                </span>
                <Button size="sm" onClick={onMatch}>
                  <RefreshCw size={13} />
                  Update {line.section.name}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <Button size="sm" onClick={onAdd} aria-label={`Add ${m.tag} as a test section`}>
            <Plus size={13} />
            Add as test section
          </Button>
        )}
      </td>
    </tr>
  );
}
