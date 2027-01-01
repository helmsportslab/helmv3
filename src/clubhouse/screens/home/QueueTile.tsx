'use client';

import { CalendarCheck, ChevronRight, ListTodo, Megaphone, Trophy, UserPlus, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ChPlayerAsks } from '../../data/player-home';
import { ListSheet } from '../../ui/FormSheet';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { chTrail } from '../../lib/track';
import { useChClockText } from '../../lib/use-clock';
import { useChPhone } from '../../lib/use-phone';
import { ASK_ICON, CoachAsks } from './CoachAsks';
import { HomeTile } from './HomeTile';
import { askNote, firstAsk } from './asks-parts';
import { TILE_FAILED, type QueueRow, type QueueTileModel } from './board-model';
import type { Fail } from './board-fail';

const KIND_ICON: Record<QueueRow['key'], LucideIcon> = { replies: CalendarCheck, joins: UserPlus, tasks: ListTodo, posts: Megaphone, close: Trophy };

/** The coach's kinds, one line each: what waits opens its screen, a clear kind says so, and one that didn't load is never a zero. */
function KindRows({ rows }: { rows: readonly QueueRow[] }) {
  return (
    <ul className="ch-h-q">
      {rows.map((r) => {
        const waits = !!r.count;
        const body = (
          <>
            <span className={'ch-h-seat' + (waits ? ' is-lit' : ' is-rest')} aria-hidden="true">
              <Icon icon={KIND_ICON[r.key]} size={18} />
            </span>
            <span className="ch-h-q__b">
              <b>{r.label}</b>
              {r.sub && waits && <span className="ch-num">{r.sub}</span>}
            </span>
            {waits ? <span className="ch-h-q__n ch-num">{r.count}</span> : <span className="ch-h-q__rest">{r.count == null ? 'Didn’t load' : 'Clear'}</span>}
          </>
        );
        return (
          <li key={r.key} className={waits ? undefined : 'is-rest'}>
            {waits && r.href ? (
              <Link data-ctl="CTL-P002-112" prefetch={false} href={r.href} className="ch-h-q__row" data-ch-press="" onClick={() => chTrail('home open waiting kind')}>
                {body}
              </Link>
            ) : (
              <span className="ch-h-q__row">{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** How many of the asks the card names; the sheet has them all. */
const ASKS_ON_CARD = 3;

/** The player's asks themselves: what each is, what it wants and by when. The card opens the sheet where they are answered. */
function AskRows({ asks, model, today }: { asks: ChPlayerAsks | null | undefined; model: QueueTileModel; today: string | null }) {
  const t = useChClockText();
  const items = asks?.items ?? [];
  // The one to answer first can sit outside the items the page read (they are the newest few), so it leads in its own right.
  const lead = asks?.first ?? firstAsk(items, today);
  const listed = (lead ? [lead, ...items.filter((x) => x.kind !== lead.kind || x.id !== lead.id)] : items).slice(0, ASKS_ON_CARD);
  if (!listed.length)
    return (
      <ul className="ch-h-q">
        {model.kinds.map((k) => (
          <li key={k.key}>
            <span className="ch-h-q__row">
              <span className="ch-h-q__b">
                <b className="ch-num">{k.text}</b>
              </span>
            </span>
          </li>
        ))}
      </ul>
    );
  const more = model.total - listed.length;
  return (
    <>
      <ul className="ch-h-q">
        {listed.map((x) => {
          const late = x.kind === 'task' && !!today && x.due < today;
          return (
            <li key={`${x.kind}:${x.id}`}>
              <span className="ch-h-q__row">
                <span className="ch-h-seat is-lit" aria-hidden="true">
                  <Icon icon={ASK_ICON[x.kind]} size={18} />
                </span>
                <span className="ch-h-q__b">
                  <b>{x.title}</b>
                  <span className={'ch-num' + (late ? ' is-late' : '')}>{t(askNote(x, today))}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {more > 0 && <p className="ch-h-qline is-quiet ch-num">{`${more} more`}</p>}
    </>
  );
}

/** The empty card's outline: the places things land in, at rest. */
function OutlineSeats({ who }: { who: 'coach' | 'player' }) {
  const icons = who === 'coach' ? [CalendarCheck, UserPlus, ListTodo, Megaphone, Trophy] : [CalendarCheck, Megaphone, ListTodo];
  return (
    <span className="ch-h-q__outline">
      {icons.map((icon, i) => (
        <span key={i} className="ch-h-seat is-outline">
          <Icon icon={icon} size={18} />
        </span>
      ))}
    </span>
  );
}

/**
 * Waiting on you (coach) / From your coach (player). The coach's card lists the five kinds in one order, clear ones too, and each
 * that waits opens the screen that holds it; the player's names the asks themselves, what each wants and by when. The card opens a
 * sheet (C-5): the coach's kinds as links, and the player's asks answered in place. Part of the read missing: the total counts the
 * rest, that kind says it didn't load, and the sheet has Try again.
 */
export function QueueTile({
  who,
  model,
  fail,
  rows = [],
  asks,
  today,
  className,
}: {
  who: 'coach' | 'player';
  model: QueueTileModel;
  fail: Fail;
  /** The coach's five kinds (`coachQueueRows`). */
  rows?: readonly QueueRow[];
  /** The player's asks, listed in the sheet with their Accept and Acknowledge actions. */
  asks?: ChPlayerAsks | null;
  today?: string | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const phone = useChPhone();
  const title = who === 'coach' ? 'Waiting on you' : 'From your coach';
  const base = { tile: 'queue', title, className } as const;
  const failed = !!fail || model.failed;
  const nothing = who === 'coach' ? 'Nothing waiting on you' : 'Nothing from your coach';
  // The sheet sits beside the card whatever the card shows, so an answer or a read that changes the card never takes an open sheet
  // away from under the reader.
  return (
    <>
      {failed ? (
        // A coach with nothing loaded is a failed read; the board counts it with the page's others.
        <HomeTile {...base} mode="failed" what={who === 'coach' ? TILE_FAILED.waiting.what : 'From your coach'} reassure={TILE_FAILED.waiting.reassure} quiet={fail === 'quiet'} visual={<OutlineSeats who={who} />} />
      ) : model.total === 0 && !model.partial && who === 'coach' && !phone && rows.length > 0 ? (
        // On the desk the card is as tall as Team scoring beside it: clear, it still shows the kinds it watches, each one clear.
        <HomeTile {...base}>
          <p className="ch-h-qline is-clear">{nothing}</p>
          <KindRows rows={rows} />
        </HomeTile>
      ) : model.total === 0 && !model.partial ? (
        <HomeTile
          {...base}
          mode="empty"
          visual={<OutlineSeats who={who} />}
          line={nothing}
          sentence={who === 'coach' ? 'Join requests, event replies, overdue tasks and posts players haven’t acknowledged land here.' : 'Events to accept, posts to acknowledge and tasks due land here.'}
        />
      ) : (
        <HomeTile {...base} onOpen={() => setOpen(true)} linkLabel={`${title}: ${model.total}. Open the list`}>
          {/* Nothing in the part that loaded is not "0 waiting": the rows say what is clear and what didn't load. */}
          {model.total > 0 && <p className="ch-h-q__total">
            <b className="ch-h-total ch-num">{model.total}</b>
            <span>{who === 'coach' ? 'waiting' : 'to answer'}</span>
          </p>}
          {who === 'coach' ? <KindRows rows={rows} /> : <AskRows asks={asks} model={model} today={today ?? null} />}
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
                  <span className="ch-h-seat is-lit" aria-hidden="true">
                    <Icon icon={k.key.startsWith('close-') ? Trophy : KIND_ICON[k.key as QueueRow['key']]} size={18} />
                  </span>
                  <span className="ch-h-qsheet__n ch-num">{k.count}</span>
                  <span className="ch-h-qsheet__t">{k.text.replace(/^\d+ /, '')}{k.sub ? <small> · {k.sub}</small> : null}</span>
                  <Icon icon={ChevronRight} size={18} />
                </Link>
              ) : null}
              {/* Which events, and how many haven't accepted each: the coach goes straight to the one that matters. */}
              {k.events && k.events.length > 0 && (
                <ul className="ch-h-qsheet__evs" aria-label="By event">
                  {k.events.map((e) => (
                    <li key={e.id}>
                      <Link data-ctl="CTL-P002-114" prefetch={false} href={e.href} className="ch-h-qsheet__ev" onClick={() => chTrail('home open waiting event')}>
                        <span>
                          <b>{e.title}</b>
                          <span className="ch-num">{e.when}</span>
                        </span>
                        <span className="ch-num">{`${e.missing} not accepted`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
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
