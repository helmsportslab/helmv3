'use client';

import '../../../styles/messages-widgets.css';
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { isPollClosed, pollEligibleCount } from '@/lib/golf/message-polls';
import type { ChMessagesApi } from '../api/types';
import type { ChConv } from '../model';
import { pollLine, pollNow, threadPolls } from '../thread/PollBar';
import { chTrail } from '../../../lib/track';
import { Icon } from '../../../ui/Icon';
import { Pips } from '../shared/Pips';

const SHOWN = 3;

/** The group's newest polls, open ones first: the question, who has voted and when it closes. A press goes to the poll. Not drawn when there are none. */
export function PollsCard({ api, conv, onPicked }: { api: ChMessagesApi; conv: ChConv; /** The phone goes back to the thread. */ onPicked?: () => void }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(pollNow(api.now)), [api.now]);
  if (now === null || !api.polls || !api.goToMessage || api.selectedId !== conv.id) return null;
  const polls = threadPolls(api.msgs);
  const isOpen = (m: (typeof polls)[number]) => !isPollClosed(m.poll, now);
  const list = [...polls.filter(isOpen), ...polls.filter((m) => !isOpen(m))].slice(0, SHOWN);
  if (!list.length) return null;
  const people = [...new Set([api.viewer.userId, ...conv.memberIds])];
  return (
    <section className="ch-msd-lcard ch-msw-card" aria-label="Recent polls">
      <header className="ch-msd-lcard__h">
        <b>Recent polls</b>
      </header>
      {list.map((m) => {
        const tally = api.polls!.tally(m.id, m.poll);
        const open = isOpen(m);
        return (
          <button
            data-ctl="CTL-P007-186"
            key={m.id}
            type="button"
            className="ch-msw-row"
            onClick={() => {
              chTrail('messages open poll from details');
              api.goToMessage?.(m.id);
              onPicked?.();
            }}
          >
            <span className="ch-msw-row__b">
              <b>{m.poll.question}</b>
              <span className="ch-num">{pollLine(api, conv, m.poll, tally, now)}</span>
              {open && tally && <Pips small done={tally.voterCount} total={pollEligibleCount(tally, people)} />}
            </span>
            <Icon icon={ChevronRight} size={16} className="ch-msp-chev" />
          </button>
        );
      })}
    </section>
  );
}
