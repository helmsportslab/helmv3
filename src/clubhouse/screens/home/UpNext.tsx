'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { ChHomeEvent } from '../../data/home';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { chTrail } from '../../lib/track';
import { useChClock, useChClockText } from '../../lib/use-clock';
import { LinkPending } from '../../shell/LinkPending';
import { TYPE_LABEL } from '../calendar/model';
import { MarkBadge, markSub, useRowMark } from '../calendar/change-note';
import { MessageSquare } from 'lucide-react';
import { MineBadge } from './CoachAsks';
import { eventHref, whenLabel } from './event-links';
import { AcceptEvent, asksToAccept, type ChAcceptWrite } from './UpNextAccept';
import type { ChUpNextUnaccepted } from './UpNextUnaccepted';

/**
 * The two short lines over the countdown, said once (I-20): "Up next", "Practice · 3:30 – 5:00 PM", "Qualifier · Fri · 8:42 AM".
 * In a dial, on another day, the kind moves up ("Up next · Qualifier", "Fri · 8:42 AM – 5:00 PM"), so neither line is wider than the ring.
 */
export function upNextLines(e: ChHomeEvent, now: Date | null, clockText: (s: string) => string, dial: boolean): { label: string; when: string } {
  const kind = TYPE_LABEL[e.type];
  const w = whenLabel(e, now).text;
  const m = /^(Tomorrow|[A-Z][a-z]{2}) · /.exec(w);
  const day = m && !w.startsWith('Today') ? m[1] : null;
  if (e.trip) return { label: 'Up next', when: w };
  const time = e.allDay ? 'All day' : clockText(e.rangeLabel);
  if (dial && day) return { label: `Up next · ${kind}`, when: `${day} · ${time}` };
  return { label: 'Up next', when: [kind, day, time].filter(Boolean).join(' · ') };
}

const COINS = 6;

/**
 * The Up next card (RD-002): the one green card. A label, the kind and time, the countdown, the title and place, a hairline, then
 * face coins with the going count and one action pill (Nudge for a coach, Accept for a player). Coins overlap by 6 px with a 2 px
 * ring in the card's own green, so no initial is clipped (I-2). A coin outlined with no fill is someone who hasn't accepted.
 *
 * `children`: the countdown. `dial`: it stands inside the green hero's dial. `accept`: the Accept write (tests and preview pass their own). `unaccepted`: the coach's Nudge (HOME-2).
 * The card is one link; the Nudge and Accept are their own taps above it, so then the card is a box with a stretched title link.
 */
export function UpNext({ e, now, children, accept, unaccepted, dial = false }: { e: ChHomeEvent; now: Date | null; children?: ReactNode; kicker?: string; accept?: ChAcceptWrite; unaccepted?: ChUpNextUnaccepted | null; dial?: boolean }) {
  const t = useChClockText();
  const line = upNextLines(e, now, t, dial);
  const clock = useChClock();
  // P-14: a changed event wears a badge beside its time and its old value struck under the place, until Got it.
  const mark = useRowMark()(e);
  const was = mark && !mark.change.partial ? markSub(e.location, mark.change, clock, false) : null;
  const people = e.invitees ?? [];
  const waiting = new Set((e.awaiting ?? []).map((p) => p.name));
  const [answered, setAnswered] = useState(false);
  const asking = answered || asksToAccept(e);
  const boxed = asking || !!unaccepted;
  const open = () => chTrail('home open next event');
  const body = (
    <>
      <p className="ch-h-up__k">{line.label}</p>
      <p className="ch-h-up__when ch-num">
        {line.when}
        {mark && <MarkBadge change={mark.change} />}
        <MineBadge mine={e.mine} />
      </p>
      {children}
      {boxed ? (
        <h2 className="ch-h-up__t">
          <Link data-ctl="CTL-P002-077" href={eventHref(e)} className="ch-h-up__open" onClick={open}>
            {e.title}
            <LinkPending />
          </Link>
        </h2>
      ) : (
        <h2 className="ch-h-up__t">{e.title}</h2>
      )}
      {e.location && <p className="ch-h-up__place">{e.location}</p>}
      {was && <p className="ch-h-up__was ch-num">{was}</p>}
      {people.length > 0 && !asking && (
        <div className="ch-h-up__f">
          <span className="ch-h-up__coins" aria-hidden="true">
            {people.slice(0, COINS).map((n) => (
              <span key={n} className={'ch-h-up__coin' + (waiting.has(n) ? ' is-waiting' : '')}>
                <Avatar name={n} size="sm" />
              </span>
            ))}
          </span>
          <span className="ch-h-up__going ch-num">{e.going != null ? `${e.going} of ${people.length} going` : `${people.length} invited`}</span>
          {unaccepted?.nudge && (
            <Link data-ctl="CTL-P002-079" href={unaccepted.nudge.href} className="ch-h-up__pill" aria-label={unaccepted.nudge.aria} onClick={() => chTrail('home nudge from up next')} data-ch-press="">
              <Icon icon={MessageSquare} size={16} />
              {unaccepted.nudge.label}
            </Link>
          )}
        </div>
      )}
    </>
  );
  if (boxed) {
    return (
      <div className="ch-h-up is-boxed" data-tile="upnext">
        {body}
        {asking && <AcceptEvent e={e} write={accept} onAccepted={() => setAnswered(true)} />}
      </div>
    );
  }
  return (
    <Link data-ctl="CTL-P002-073" href={eventHref(e)} className="ch-h-up" data-tile="upnext" data-ch-press-scale=".98" onClick={open}>
      {body}
      <LinkPending />
    </Link>
  );
}
