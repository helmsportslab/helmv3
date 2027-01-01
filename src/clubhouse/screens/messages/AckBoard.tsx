'use client';

import '../../styles/messages-widgets.css';
import { useState } from 'react';
import { CircleCheck, MessageSquare } from 'lucide-react';
import { Avatar } from '../../ui/Avatar';
import { StatFigure } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { chTrail } from '../../lib/track';
import { Skeleton } from '../../ui/States';
import { Tile } from '../../ui/Tile';
import { plural } from '../../lib/plural';
import { clock, dayLabel, type ChAnnouncement, type ChAnnouncementDetail } from './model';
import type { ChMessagesApi } from './MessagesView';
import { Pips } from './shared/Pips';

/**
 * The people behind the list's own count. The detail names everyone the post was written to or answered by, players who have left
 * included; those are dropped when the directory can tell, so the names never outnumber the figure.
 */
export function boardOf(api: Pick<ChMessagesApi, 'directory'>, a: Pick<ChAnnouncement, 'ackCount' | 'total'>, detail: ChAnnouncementDetail | null) {
  const here = new Set(api.directory.map((p) => p.playerId));
  const onTeam = <T extends { playerId: string }>(xs: T[], most: number) => (xs.length > most && here.size ? xs.filter((x) => here.has(x.playerId)) : xs);
  const acknowledged = onTeam(detail?.acknowledged ?? [], a.ackCount);
  // Someone who answered since the list was read counts at once.
  const done = Math.min(a.total, Math.max(a.ackCount, acknowledged.length));
  const left = a.total - done;
  return { acknowledged, waiting: onTeam(detail?.waiting ?? [], left), done, left };
}

/**
 * Who has acknowledged and who hasn't, for the coach who asked. The people still missing come first, each with Message, which
 * opens the conversation with them and sends nothing. Someone without a login has no conversation to open, so no key. The count is
 * the list's own (`a`), over the players on the team now, so this and the inbox's card never disagree; it is there before the names.
 */
export function AckBoard({ api, a, detail }: { api: ChMessagesApi; a: Pick<ChAnnouncement, 'ackCount' | 'total'>; detail: ChAnnouncementDetail | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const userOf = (playerId: string) => api.directory.find((p) => p.playerId === playerId)?.userId ?? null;
  const { acknowledged, waiting, done, left } = boardOf(api, a, detail);
  const { total } = a;
  const message = async (userId: string) => {
    if (busy) return;
    setBusy(userId);
    chTrail('messages message waiting player');
    try {
      await api.startDirect(userId);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Tile title="Acknowledgements" icon={CircleCheck} level={3} rank="rim" className="ch-msw-sheet ch-msw-board">
      <StatFigure label="Acknowledged so far" value={done} unit={`of ${plural(total, 'player')}`}>
        <Pips done={done} total={total} />
      </StatFigure>
      {!detail && Array.from({ length: Math.min(total, 8) }, (_, i) => <Skeleton key={i} height={48} />)}
      {detail && left > 0 && (
        <>
          <h4>Waiting on</h4>
          {waiting.map((w) => {
            const to = userOf(w.playerId);
            return (
              <div key={w.playerId} className="ch-msw-person">
                <Avatar name={w.name} id={w.playerId} size="md" />
                <b>{w.name}</b>
                {to && (
                  <Button data-ctl="CTL-P007-187" variant="ghost" leftIcon={MessageSquare} busy={busy === to} onClick={() => void message(to)}>
                    Message <span className="ch-sr-only">{w.name}</span>
                  </Button>
                )}
              </div>
            );
          })}
          {left > waiting.length && <p className="ch-msw-nologin">{plural(left - waiting.length, waiting.length ? 'more player' : 'player')} without a login yet</p>}
        </>
      )}
      {acknowledged.length > 0 && (
        <>
          <h4>Acknowledged</h4>
          {acknowledged.map((x) => (
            <div key={x.playerId} className="ch-msw-person">
              <Avatar name={x.name} id={x.playerId} size="md" />
              <b>{x.name}</b>
              {/* P-1 8.6: the act is acknowledging, not reading; "Read" appears nowhere in Messages. */}
              <span className="ch-num">
                {dayLabel(x.at, api.now, api.timeZone)} · {clock(x.at, api.timeZone, api.clock)}
              </span>
            </div>
          ))}
        </>
      )}
    </Tile>
  );
}
