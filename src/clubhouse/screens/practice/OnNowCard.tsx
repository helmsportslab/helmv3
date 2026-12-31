'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ChPracticeUpNext } from '../../data/practice-home-shape';
import { formatClock } from '../../lib/dates';
import { useChClock } from '../../lib/use-clock';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Swap } from '../../ui/Swap';
import { currentBlockIndex, groupSentence, runLength, runPhase, runRows } from './PlanRun';
import { RainSwitch } from './RainSwitch';
import { runHref } from './up-next';

/**
 * PRAC-1 (owner pick A, 3 Dec 2026): on the day, Practice home leads with the practice that is on. Inside Run's window (from 2
 * hours before the start until the plan ends) Up next becomes On now: before the start it counts down and says where everyone
 * begins; during practice the block in the large-title role, the minutes left as the hero figure, a quiet bar, each group's stop
 * now and next, the Then line, and one key, Open Run, that lands on the plan page at Run. After the plan ends the card is Up next
 * again, for the next practice (`fallback`).
 *
 * It reads the live version (R13) the loader handed over, and keeps time as Run does: every 30 seconds and the moment the page is
 * back in view, from the server's instant on the first paint. A tick never refetches. Players never see this card.
 */
export function OnNowCard({ up, fallback }: { up: ChPracticeUpNext & { run: NonNullable<ChPracticeUpNext['run']> }; fallback: ReactNode }) {
  const { body, zone, serverNow } = up.run;
  const start = new Date(up.run.start);
  const [now, setNow] = useState(serverNow);
  const reads = useChClock();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const seen = () => {
      if (document.visibilityState === 'visible') tick();
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
  const blocks = body.variants.main.blocks;
  const total = blocks.reduce((n, b) => n + b.len, 0);
  const phase = runPhase(now, start, total);
  if (phase !== 'before' && phase !== 'live') return <>{fallback}</>;

  const clock = (d: Date) => formatClock(d, zone, reads);
  const bare = (d: Date) => clock(d).replace(/\s?[AP]M$/, '');
  const end = new Date(start.getTime() + total * 60_000);
  const index = currentBlockIndex(body, start, now);
  const block = blocks[index];
  const startsAt = start.getTime() + blocks.slice(0, index).reduce((n, b) => n + b.len, 0) * 60_000;
  const blockEnd = startsAt + (block?.len ?? 0) * 60_000;
  const rows = runRows(body, start, now);
  const nextEnd = Math.min(...rows.flatMap((r) => (r.now ? [r.now.end.getTime()] : [])));
  const inMin = Number.isFinite(nextEnd) ? Math.max(1, Math.ceil((nextEnd - now) / 60_000)) : null;
  const rotating = block?.kind === 'stations';
  const left = block ? Math.max(0, Math.min(1, (blockEnd - now) / ((block.len || 1) * 60_000))) : 0;
  const until = Math.max(1, Math.ceil((start.getTime() - now) / 60_000));
  const nextBlock = blocks[index + 1];
  const href = up.planHref ? runHref(up.planHref) : null;

  return (
    <section className="ch-prc-card ch-prc-next ch-prc-onnow" data-ch="practice-on-now" data-phase={phase} aria-labelledby="ch-prc-next">
      <div className="ch-prc-next__k">
        {phase === 'live' ? (
          <Badge tone="positive" dot>
            On now
          </Badge>
        ) : (
          <span>Up next</span>
        )}
        <span className="ch-num">Ends {clock(end)}</span>
      </div>
      <h2 id="ch-prc-next" className="ch-sr-only">
        {phase === 'live' ? `On now: ${up.title}` : `Up next: ${up.title}`}
      </h2>
      {phase === 'before' ? (
        <div className="ch-prc-run__now" data-ch="on-now-before">
          <div className="ch-prc-run__what">
            <b className="ch-prc-run__big ch-num">Starts in {runLength(until)}</b>
            <p className="ch-num">
              {clock(start)} · First, {block?.title}
            </p>
          </div>
        </div>
      ) : (
        <div className="ch-prc-run__now" data-ch="on-now-live">
          <div className="ch-prc-run__what">
            {/* The next block takes Now's place by itself: the name and times change hands together, as they do in Run (MO-8). */}
            <Swap swapKey={block?.id ?? 'none'} className="ch-prc-run__swap">
              <b className="ch-prc-run__big">{block?.title}</b>
              <p className="ch-num">
                {clock(new Date(startsAt))} to {clock(new Date(blockEnd))}
              </p>
            </Swap>
          </div>
          {inMin !== null && (
            <p className="ch-prc-run__clock">
              <span className="ch-sr-only">
                {rotating ? 'Rotate' : 'Next'} in {inMin} min
              </span>
              <b className="ch-num" aria-hidden="true">
                {inMin}
              </b>
              <span aria-hidden="true">{rotating ? 'min to rotate' : 'min left'}</span>
            </p>
          )}
          <span className="ch-prc-run__bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${Math.round(left * 1000) / 1000})`, transformOrigin: 'left' }} />
          </span>
        </div>
      )}
      <ul className="ch-prc-run__groups ch-prc-onnow__groups">
        {rows.map((r) => {
          const said = groupSentence(r, phase, bare);
          return (
            <li key={r.id}>
              {r.letter ? (
                <i className={`ch-prc-disc g-${r.letter}`} aria-hidden="true">
                  {r.letter}
                </i>
              ) : (
                <span aria-hidden="true" />
              )}
              <span>
                <b>{r.now?.place ?? 'Done'}</b>
                <small className="ch-num">
                  <span className="ch-sr-only">{`${said.who}, `}</span>
                  {said.line}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
      {phase === 'live' && nextBlock && (
        <p className="ch-prc-run__then ch-num">
          <span>Then {clock(new Date(blockEnd))}</span>
          <b>{nextBlock.title}</b>
          <span>{runLength(nextBlock.len)}</span>
        </p>
      )}
      {href && (
        <div className="ch-prc-next__a">
          <Button data-ctl="CTL-P017-171" variant="primary" href={href}>
            Open Run
          </Button>
          {up.rain && <RainSwitch rain={up.rain} variant="ghost" />}
        </div>
      )}
    </section>
  );
}
