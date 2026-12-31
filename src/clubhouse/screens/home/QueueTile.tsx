'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ChPlayerAsks } from '../../data/player-home';
import { ListSheet } from '../../ui/FormSheet';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { chTrail } from '../../lib/track';
import { useChClockText } from '../../lib/use-clock';
import { CoachAsks } from './CoachAsks';
import { HomeTile } from './HomeTile';
import { TILE_FAILED, type QueueTileModel } from './board-model';
import type { Fail } from './board-fail';

/** The dots: one per item, grouped by kind, the largest kind green and the rest muted (--ch-h-dot-muted). */
function Dots({ dots, lead }: { dots: string[]; lead: string | undefined }) {
  return (
    <span className="ch-h-dots" aria-hidden="true">
      {dots.map((k, i) => (
        <i key={i} className={k === lead ? 'is-lead' : undefined} />
      ))}
    </span>
  );
}

/** The empty card's outline: a large 0 in tertiary ink over three hollow dots. */
function OutlineZero() {
  return (
    <span className="ch-h-zero" aria-hidden="true">
      <b className="ch-num">0</b>
      <span className="ch-h-dots">
        {[0, 1, 2].map((i) => (
          <i key={i} className="is-hollow" />
        ))}
      </span>
    </span>
  );
}

/**
 * Waiting on you (coach) / From your coach (player): the total, the dot bar and one line for the largest kind;
 * the player's names the ask to answer first instead. A tap opens a
 * sheet with every kind as a 44 pt row (C-5): the coach's rows are the links CoachQueue lists today; the player's is the list of
 * what their coach is waiting on, answered in place. Part of the read missing: the total counts the rest and the tile says so.
 */
export function QueueTile({
  who,
  model,
  fail,
  asks,
  today,
  className,
}: {
  who: 'coach' | 'player';
  model: QueueTileModel;
  fail: Fail;
  /** The player's asks, listed in the sheet with their Accept and Acknowledge actions. */
  asks?: ChPlayerAsks | null;
  today?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useChClockText();
  const title = who === 'coach' ? 'Waiting on you' : 'From your coach';
  const base = { tile: 'queue', title, className } as const;
  const failed = !!fail || model.failed;
  const nothing = who === 'coach' ? 'Nothing waiting on you' : 'Nothing from your coach';
  const lead = model.kinds[0]?.key;
  // The sheet sits beside the card whatever the card shows, so an answer or a read that changes the card never takes an open sheet
  // away from under the reader.
  return (
    <>
      {failed ? (
        // A coach with nothing loaded is a failed read; the board counts it with the page's others.
        <HomeTile {...base} mode="failed" what={who === 'coach' ? TILE_FAILED.waiting.what : 'From your coach'} reassure={TILE_FAILED.waiting.reassure} quiet={fail === 'quiet'} />
      ) : model.total === 0 && !model.partial ? (
        <HomeTile
          {...base}
          mode="empty"
          visual={<OutlineZero />}
          line={nothing}
          sentence={who === 'coach' ? 'Join requests, event replies, overdue tasks and posts players haven’t acknowledged land here.' : 'Events to accept, posts to acknowledge and tasks due land here.'}
        />
      ) : (
        <HomeTile {...base} onOpen={() => setOpen(true)} linkLabel={`${title}: ${model.total}. Open the list`}>
          <p className="ch-h-total ch-num">{model.total}</p>
          <Dots dots={model.dots} lead={lead} />
          {who === 'coach' && model.kinds.length > 1 ? (
            <ul className="ch-h-kind-list">
              {model.kinds.slice(0, 3).map((kind) => (
                <li key={kind.key} className="ch-h-qline">{kind.text}</li>
              ))}
              {model.kinds.length > 3 && (
                <li>+ {model.kinds.slice(3).reduce((sum, kind) => sum + kind.count, 0)} more</li>
              )}
            </ul>
          ) : model.first ? (
            <>
              <p className="ch-h-qline">{model.first.title}</p>
              <p className="ch-h-qline is-quiet ch-num">
                {t(model.first.note)}
                {model.first.more > 0 && ` · and ${model.first.more} more`}
              </p>
            </>
          ) : (
            model.line && <p className="ch-h-qline ch-num">{model.line}</p>
          )}
          {model.partial && (
            <p className="ch-h-qline is-quiet" data-ch-code="CH-2220">
              Some items didn’t load
            </p>
          )}
        </HomeTile>
      )}
      <ListSheet open={open} onClose={() => setOpen(false)} title={title}>
        {who === 'coach' ? (
          <CoachQueueSheet model={model} failed={failed} />
        ) : (
          <CoachAsks sheet asks={asks} error={failed} today={today ?? null} />
        )}
      </ListSheet>
    </>
  );
}

/** Waiting on you's rows, and what they don't cover: part of the read missing, or nothing left since the sheet opened. */
function CoachQueueSheet({ model, failed }: { model: QueueTileModel; failed: boolean }) {
  if (failed) return <RefreshNotice code="CH-2220" title="Waiting on you didn’t load" body={TILE_FAILED.waiting.reassure} />;
  return (
    <>
      {model.partial && (
        <RefreshNotice
          code="CH-2220"
          title="Some items didn’t load"
          body={model.kinds.length ? 'What did load is listed here. Try again for the rest.' : 'Nothing is waiting in the part that loaded. Try again for the rest.'}
        />
      )}
      {model.kinds.length > 0 ? (
        <ul className="ch-h-qsheet">
          {model.kinds.map((k) => (
            <li key={k.key}>
              {k.href ? (
                <Link data-ctl="CTL-P002-097" prefetch={false} href={k.href} className="ch-h-qsheet__row" title={k.title} onClick={() => chTrail('home open waiting kind')}>
                  <span className="ch-h-qsheet__n ch-num">{k.count}</span>
                  <span className="ch-h-qsheet__t">{k.text.replace(/^\d+ /, '')}{k.sub ? <small> · {k.sub}</small> : null}</span>
                  <Icon icon={ChevronRight} size={18} />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : model.partial ? null : (
        <p className="ch-h-qsheet__done" role="status">
          <b>Nothing waiting on you</b>
          <span>The next thing players or the team need lands here.</span>
        </p>
      )}
    </>
  );
}
