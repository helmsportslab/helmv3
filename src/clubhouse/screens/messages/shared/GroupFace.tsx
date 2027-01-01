import '../../../styles/messages-widgets.css';
import { Flag, Users } from 'lucide-react';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import type { ChMessagesApi } from '../api/types';
import type { ChConv, ChPerson } from '../model';
import { personOf } from '../person-of';

/** Two people who stand for a group: whoever wrote last, then the next one the directory can name; never the viewer. */
export function groupPair(api: Pick<ChMessagesApi, 'directory' | 'members' | 'viewer'>, c: Pick<ChConv, 'memberIds' | 'lastSenderId'>): ChPerson[] {
  const ids = [...new Set([c.lastSenderId, ...c.memberIds])].filter((id): id is string => !!id && id !== api.viewer.userId && c.memberIds.includes(id));
  return ids.map((id) => personOf(api, id)).filter((p): p is ChPerson => !!p).slice(0, 2);
}

const ICON = { md: 17, lg: 20, xl: 32 } as const;

/**
 * A group's face: two of its people, overlapped. The team's channel keeps its flag, in a brass rim, because it is a place and
 * not a handful of people; a group whose people can't be named keeps the group mark.
 */
export function GroupFace({ api, c, size = 'lg' }: { api: ChMessagesApi; c: ChConv; size?: keyof typeof ICON }) {
  const pair = c.channel ? [] : groupPair(api, c);
  if (pair.length < 2) {
    return (
      <span className={`ch-msw-seat is-${size}` + (c.channel ? ' is-channel' : '')} aria-hidden="true">
        <Icon icon={c.channel ? Flag : Users} size={ICON[size]} />
      </span>
    );
  }
  return (
    <span className={`ch-msw-pair is-${size}`} aria-hidden="true">
      {pair.map((p) => (
        <span key={p.userId}>
          {size === 'xl' ? <Avatar name={p.name} id={p.playerId ?? p.userId} size="lg" /> : <Avatar name={p.name} id={p.playerId ?? p.userId} size="xs" />}
        </span>
      ))}
    </span>
  );
}
