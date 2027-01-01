'use client';

import '../../../styles/messages-widgets.css';
import Link from 'next/link';
import { CalendarPlus, ChartColumn } from 'lucide-react';
import type { ChMessagesApi } from '../api/types';
import type { ChConv } from '../model';
import { personOf } from '../person-of';
import { monthDay, parts } from '../model-time';
import { rebuiltHref } from '../../../shell/nav';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { firstName } from '../../../lib/names';
import { convAvatarId, convAvatarName, convYear } from '../shared/conv-ui';
import { GroupFace } from '../shared/GroupFace';

/** "Ava, Sam, Jonah and 3 more", from the people the directory can name; null for a one-to-one conversation. */
export function whoIsIn(api: Pick<ChMessagesApi, 'directory' | 'members' | 'viewer'>, conv: ChConv): string | null {
  if (!conv.group) return null;
  const others = conv.memberIds.filter((id) => id !== api.viewer.userId);
  const names = others.map((id) => personOf(api, id)?.name).filter((n): n is string => !!n).map(firstName);
  if (!names.length) return null;
  const shown = names.slice(0, 3);
  const more = others.length - shown.length;
  return more > 0 ? `You, ${shown.join(', ')} and ${more} more` : `You, ${shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0]}`;
}

/** "Started October 14", with the year once it isn't this one. */
function startedOn(api: ChMessagesApi): string | null {
  const at = api.msgs[0]?.at;
  if (!at) return null;
  const year = parts(at, api.timeZone).slice(0, 4);
  return monthDay(at, api.timeZone) + (year === parts(api.now, api.timeZone).slice(0, 4) ? '' : `, ${year}`);
}

/**
 * The head of a conversation, above its first message: who it is with, when it began and, for a coach and a player, the two
 * places a conversation with them usually leads. Drawn once everything older has been read, so it never claims a start it
 * hasn't seen.
 */
export function ThreadIntro({ api, conv, empty }: { api: ChMessagesApi; conv: ChConv; /** With nothing written yet, the sentence that says so, in the start's place (CH-7304). */ empty?: string }) {
  const other = conv.group ? undefined : personOf(api, conv.memberIds[0] ?? '');
  const player = api.viewer.role === 'coach' && other?.role === 'player' && other.playerId ? other.playerId : null;
  const stats = player && rebuiltHref(`/golf/dashboard/stats?player=${encodeURIComponent(player)}`, 'coach');
  const plan = player && rebuiltHref(`/golf/dashboard/calendar?new=1&with=${encodeURIComponent(player)}`, 'coach');
  const since = startedOn(api);
  const who = whoIsIn(api, conv) ?? conv.subtitle;
  return (
    <div className="ch-msw-intro">
      {conv.group ? <GroupFace api={api} c={conv} size="xl" /> : <Avatar name={convAvatarName(conv)} id={convAvatarId(api, conv)} size="xl" year={convYear(api, conv)} />}
      <b>{conv.title}</b>
      {who && <span>{who}</span>}
      {empty ? (
        <h2 className="ch-msw-intro__none" data-ch-code="CH-7304">
          {empty}
        </h2>
      ) : (
        <span className="ch-num">Start of the conversation{since ? ` · ${since}` : ''}</span>
      )}
      {(stats || plan) && (
        <span className="ch-msw-intro__go">
          {stats && (
            <Link data-ctl="CTL-P007-179" href={stats} className="ch-msw-chip">
              <Icon icon={ChartColumn} size={16} />
              Stats
            </Link>
          )}
          {plan && (
            <Link data-ctl="CTL-P007-180" href={plan} className="ch-msw-chip">
              <Icon icon={CalendarPlus} size={16} />
              Plan a 1:1
            </Link>
          )}
        </span>
      )}
    </div>
  );
}
