'use client';

import { ChevronRight, Flag, Trophy } from 'lucide-react';
import Link from 'next/link';
import { LIVE_COPY } from '../../live/copy';
import { toParText, toParWords } from '../../live/model';
import type { QuietDay } from '../../live/quiet-day';
import { useChClockText } from '../../lib/use-clock';
import { plural } from '../../lib/plural';
import { rebuiltHref } from '../../shell/nav';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';

/** Under the empty page's words: what is next to play (CH-16635) and how the last day out went (CH-16634). */
export function QuietDayCards({ quiet }: { quiet: QuietDay }) {
  const clock = useChClockText();
  const { last, next } = quiet;
  if (!last && !next) return null;
  return (
    <div className="ch-tiles ch-lv-quiet">
      {next && (
        <Tile title={LIVE_COPY.nextUpTitle} flush list code="CH-16635" className="ch-lv-w">
          <Link data-ctl="CTL-P011-287" prefetch={false} href={rebuiltHref(next.href, 'coach') ?? next.href} className="ch-lv-wrow">
            <span className="ch-lv-seat" aria-hidden="true">
              <Icon icon={next.kind === 'qualifier' ? Flag : Trophy} size={18} />
            </span>
            <span className="ch-lv-wrow__t">
              <b>{next.title}</b>
              <span className="ch-num">{[next.day, next.time ? clock(next.time) : null].filter(Boolean).join(', ')}</span>
              {next.place && <span>{next.place}</span>}
            </span>
            <Icon icon={ChevronRight} size={16} />
          </Link>
        </Tile>
      )}
      {last && (
        <Tile title={LIVE_COPY.lastOutTitle} meta={last.day} flush list code="CH-16634" className="ch-lv-w">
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
      )}
    </div>
  );
}
