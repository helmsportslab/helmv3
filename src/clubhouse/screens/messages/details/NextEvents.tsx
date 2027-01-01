'use client';

import '../../../styles/messages-widgets.css';
import Link from 'next/link';
import type { ChNextEvent, ChNextFor } from '../../../data/thread-context';
import type { ChMessagesApi } from '../api/types';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { clock, weekdayShort, parts, dayDiff } from '../model-time';
import { zoneFormat } from '../../../lib/zone-format';
import { Icon } from '../../../ui/Icon';
import { firstName } from '../../../lib/names';
import { rebuiltHref } from '../../../shell/nav';
import { InlineNotice } from '../../../ui/Notices';
import { Skeleton } from '../../../ui/States';
import { Tile } from '../../../ui/Tile';
import { useRead } from './use-read';

const REPLY: Record<NonNullable<ChNextEvent['reply']>, string> = { accepted: 'Going', maybe: 'Maybe', declined: 'Not going', pending: 'No reply yet' };

/** A calendar date as an instant to format in UTC: the date itself, whatever the zone. */
const noon = (day: string) => `${day}T12:00:00Z`;

/** "Today · 3:30 PM", "Tomorrow", "Thu · 8:42 AM": the tile beside it already has the month and the day. */
export function nextWhen(e: Pick<ChNextEvent, 'day' | 'startsAt' | 'allDay'>, api: Pick<ChMessagesApi, 'now' | 'timeZone' | 'clock'>): string {
  const d = dayDiff(e.day, parts(api.now, api.timeZone));
  const day = d <= 0 ? 'Today' : d === 1 ? 'Tomorrow' : weekdayShort(noon(e.day), 'UTC');
  return `${day} · ${e.allDay ? 'all day' : clock(e.startsAt, api.timeZone, api.clock)}`;
}

/** Whose events a conversation is about: the player a coach is talking to, a player's own, the team's for its channel. Null: no one's. */
export function nextFor(api: Pick<ChMessagesApi, 'viewer' | 'viewerPlayerId' | 'teamId'>, conv: { group: boolean; channel?: boolean }, other: { role: string; playerId: string | null } | undefined): ChNextFor | null {
  const { teamId } = api;
  if (!teamId) return null;
  if (api.viewer.role === 'player') return api.viewerPlayerId ? { teamId, playerId: api.viewerPlayerId } : null;
  if (!conv.group) return other?.role === 'player' && other.playerId ? { teamId, playerId: other.playerId } : null;
  return conv.channel ? { teamId } : null;
}

/** What is next on the calendar for the people in this conversation, three at most, each opening its event. */
export function NextEvents({ api, who, name }: { api: ChMessagesApi; who: ChNextFor; name: string | null }) {
  const load = api.nextEvents;
  const { value, failed, retry } = useRead<ChNextEvent[]>(load ? () => load(who) : null, `next:${who.teamId}:${who.playerId ?? ''}`);
  if (!load) return null;
  const mine = api.viewer.role === 'player';
  const title = mine ? 'Next for you' : name ? `Next for ${firstName(name)}` : 'Next for the team';
  const month = zoneFormat('en-US', 'UTC', 'msw-month', { month: 'short' });
  const day = zoneFormat('en-US', 'UTC', 'msw-day', { day: 'numeric' });
  const calendar = rebuiltHref('/golf/dashboard/calendar', api.viewer.role);
  return (
    <Tile
      title={title}
      icon={CalendarDays}
      level={3}
      flush
      list
      className="ch-msw-card"
      action={
        calendar && !!value?.length ? (
          <Link data-ctl="CTL-P007-184" className="ch-msd-link ch-msw-more" href={calendar}>
            Calendar
          </Link>
        ) : undefined
      }
    >
      {failed ? (
        <InlineNotice code="CH-7223" title="The calendar didn’t load" body="Try again." onRetry={retry} />
      ) : !value ? (
        <div className="ch-msw-pad" aria-busy="true" data-ch-code="CH-7413">
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : !value.length ? (
        <p className="ch-msp-none" data-ch-code="CH-7312">
          Nothing coming up on the calendar.
        </p>
      ) : (
        value.map((e) => {
          const at = new Date(noon(e.day));
          const body = (
            <>
              <span className="ch-msw-seat is-day ch-num" aria-hidden="true">
                <small>{month.format(at)}</small>
                {day.format(at)}
              </span>
              <span className="ch-msw-row__b">
                <b>{e.title}</b>
                <span className="ch-num">{[nextWhen(e, api), e.location?.split(',')[0]].filter(Boolean).join(' · ')}</span>
                {e.reply && <span className={'ch-msw-reply is-' + e.reply}>{REPLY[e.reply]}</span>}
              </span>
            </>
          );
          const href = rebuiltHref(`/golf/dashboard/calendar?date=${e.day}&event=${encodeURIComponent(e.id)}`, api.viewer.role);
          return href ? (
            <Link data-ctl="CTL-P007-185" key={e.id} className="ch-msw-row" href={href}>
              {body}
              <Icon icon={ChevronRight} size={16} className="ch-msp-chev" />
            </Link>
          ) : (
            <div key={e.id} className="ch-msw-row">
              {body}
            </div>
          );
        })
      )}
    </Tile>
  );
}
