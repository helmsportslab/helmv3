'use client';

import { ChevronRight, Flag, History, Trophy } from 'lucide-react';
import Link from 'next/link';
import { LIVE_COPY } from '../../live/copy';
import { toParText, toParWords } from '../../live/model';
import type { QuietDay } from '../../live/quiet-day';
import { useChClockText } from '../../lib/use-clock';
import { plural } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';

/** What is next to play, on the empty board itself (CH-16635): on a day with nobody out it is the answer. */
export function NextUp({ next }: { next: NonNullable<QuietDay['next']> }) {
  const clock = useChClockText();
  return (
    <section className="ch-lv-next" aria-label={LIVE_COPY.nextUpTitle} data-ch-code="CH-16635">
      <h3>{LIVE_COPY.nextUpTitle}</h3>
      <Link data-ctl="CTL-P011-287" prefetch={false} href={rebuiltHref(next.href, 'coach') ?? next.href} className="ch-lv-wrow">
        <BrassSeat icon={next.kind === 'qualifier' ? Flag : Trophy} tone="green" />
        <span className="ch-lv-wrow__t">
          <b>{next.title}</b>
          <span className="ch-num">{[next.day, next.time ? clock(next.time) : null].filter(Boolean).join(', ')}</span>
          {next.place && <span>{next.place}</span>}
        </span>
        <Icon icon={ChevronRight} size={16} />
      </Link>
    </section>
  );
}

/** Under the empty board: how the last day out went (CH-16634). */
export function QuietDayCards({ quiet }: { quiet: QuietDay }) {
  const { last } = quiet;
  if (!last) return null;
  return (
    <div className="ch-tiles ch-lv-quiet">
        <Tile title={LIVE_COPY.lastOutTitle} icon={History} meta={last.day} flush list code="CH-16634" className="ch-lv-w">
          <ul className="ch-lv-wl">
            {last.rounds.map((r) => (
              <li key={r.id}>
                <Link data-ctl="CTL-P011-288" prefetch={false} href={rebuiltHref(`/golf/dashboard/rounds/${r.id}`, 'coach') ?? '/golf/dashboard/rounds'} className="ch-lv-wrow">
                  <span className="ch-lv-wrow__t">
                    <b>{r.name}</b>
                    <span>{[r.course, r.holes < 18 ? `${r.holes} holes` : null].filter(Boolean).join(', ')}</span>
                  </span>
                  <span className={'ch-lv-wrow__par ch-num' + ((r.toPar ?? 0) < 0 ? ' is-under' : '')}>
                    <span aria-hidden="true">{toParText(r.toPar)}</span>
                    <span className="ch-sr-only">{toParWords(r.toPar)}</span>
                  </span>
                  <span className="ch-lv-wrow__total ch-num">{r.total}</span>
                </Link>
              </li>
            ))}
          </ul>
          {last.count > last.rounds.length && (
            <Link data-ctl="CTL-P011-289" href="/golf/dashboard/rounds" className="ch-lv-wmore">
              {`All ${plural(last.count, 'round')}`}
            </Link>
          )}
        </Tile>
    </div>
  );
}
