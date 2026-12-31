'use client';

import { CH_STAGES, stageMeta, type ChStage } from '../../data/recruiting-shape';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { Tile } from '../../ui/Tile';

/**
 * The pipeline timeline (Main board; the phone's compact one is `compact`): the four stages left to right on one
 * line, each a button with its count, and on desktop its blurb. A stage is a filter: the list shows only its prospects
 * until it is pressed again. The counts are the whole list's, whatever the search says. The share of the list is not
 * drawn (P014 finding #4: it repeated four times and "Offered 0% of list" read oddly); the count says it.
 */
export function Pipeline({
  counts,
  total,
  summary = null,
  stage,
  onPick,
  onShowAll,
  compact = false,
}: {
  counts: Record<ChStage, number>;
  total: number;
  /** C1: "2 visits this month · 1 decision due", only while next steps exist. */
  summary?: string | null;
  stage: ChStage | null;
  onPick: (s: ChStage | null) => void;
  onShowAll?: () => void;
  compact?: boolean;
}) {
  const empty = total === 0;
  const line = (
    <div className="ch-rec-pipe__line" role="group" aria-label="Filter by stage" data-ch-code="CH-14801">
      {CH_STAGES.map((s) => {
        const on = stage === s.value;
        const n = counts[s.value];
        return (
          <button
            data-ctl="CTL-P014-012"
            key={s.value}
            type="button"
            // W41: a stage at 0 draws the quiet coin (recruiting.css), whatever its stage's tone.
            className={`ch-rec-pipe__stage is-${s.value}` + (n === 0 ? ' is-zero' : '')}
            aria-pressed={on}
            disabled={empty}
            onClick={() => {
              // CH-14701: a stage picked as the filter is a selection.
              haptic('select');
              onPick(on ? null : s.value);
            }}
          >
            {/* F-0011 (WCAG 2.5.3): named by the stage it shows, then how many are in it, in place of an aria-label the
                count coin and the line disagreed with. The coin's count is read in words after the name. */}
            <span className="ch-rec-pipe__dot ch-num" aria-hidden="true">
              {n}
            </span>
            <span className="ch-rec-pipe__txt">
              <b>{s.label}</b>
              <span className="ch-sr-only">{`, ${plural(n, 'prospect')}`}</span>
              {!compact && (
                <>
                  {' '}
                  <span>{on ? 'Showing only these' : stageMeta(s.value).blurb}</span>
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
  if (compact) {
    return (
      <section className="ch-rec-pipe is-compact" aria-label="Pipeline" data-ch-code="CH-14601">
        {line}
      </section>
    );
  }
  return (
    <Tile
      className="ch-rec-pipe"
      code="CH-14601"
      title="Pipeline"
      meta={
        <>
          {empty ? 'Nobody yet. Stages fill as you add prospects.' : `${plural(total, 'prospect')} · ${counts.committed} committed`}
          {!empty && summary && <span className="ch-rec-pipe__next"> · {summary}</span>}
        </>
      }
      action={
        stage && onShowAll ? (
          <Button data-ctl="CTL-P014-011" variant="ghost" size="sm" onClick={onShowAll}>
            Show all {total}
          </Button>
        ) : undefined
      }
    >
      {line}
    </Tile>
  );
}
