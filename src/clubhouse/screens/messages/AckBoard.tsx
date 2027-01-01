'use client';

import '../../styles/messages-widgets.css';
import { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { chTrail } from '../../lib/track';
import { clock, dayLabel, type ChAnnouncementDetail } from './model';
import type { ChMessagesApi } from './MessagesView';
import { Pips } from './shared/Pips';

/**
 * Who has acknowledged and who hasn't, for the coach who asked. The people still missing come first, each with Message, which
 * opens the conversation with them and sends nothing. Someone without a login has no conversation to open, so no key.
 */
export function AckBoard({ api, detail }: { api: ChMessagesApi; detail: ChAnnouncementDetail }) {
  const [busy, setBusy] = useState<string | null>(null);
  const done = detail.acknowledged.length;
  const total = done + detail.waiting.length;
  const userOf = (playerId: string) => api.directory.find((p) => p.playerId === playerId)?.userId ?? null;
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
    <section className="ch-msw-sheet ch-msw-board" aria-label="Acknowledgements">
      <h3>Acknowledged</h3>
      <p className="ch-msw-fig">
        <b className="ch-num">{done}</b>
        <span>
          <span className="ch-num">
            of {total} players
          </span>
        </span>
      </p>
      <Pips done={done} total={total} />
      {detail.waiting.length > 0 && (
        <>
          <h4>Still waiting</h4>
          {detail.waiting.map((w) => {
            const to = userOf(w.playerId);
            return (
              <div key={w.playerId} className="ch-msw-person">
                <Avatar name={w.name} id={w.playerId} size="md" />
                <b>{w.name}</b>
                {to && (
                  <Button data-ctl="CTL-P007-187" leftIcon={MessageSquare} busy={busy === to} onClick={() => void message(to)}>
                    Message <span className="ch-sr-only">{w.name}</span>
                  </Button>
                )}
              </div>
            );
          })}
        </>
      )}
      {done > 0 && (
        <>
          <h4>Answered</h4>
          {detail.acknowledged.map((x) => (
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
    </section>
  );
}
