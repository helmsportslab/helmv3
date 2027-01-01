'use client';

import '../../../styles/messages-widgets.css';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { ChevronRight, ListChecks } from 'lucide-react';
import { isPollClosed, pollEligibleCount, pollState, type Poll, type PollTally } from '@/lib/golf/message-polls';
import type { ChMessagesApi } from '../api/types';
import type { ChConv, ChMsg } from '../model';
import { closesLabel } from '../polls';
import { dayDiff, parts } from '../model-time';
import { LEAD_DAYS } from '../inbox/LeadCard';
import { chTrail } from '../../../lib/track';
import { Icon } from '../../../ui/Icon';

export type PollMsg = ChMsg & { poll: Poll };

/** The polls among the messages loaded, newest first. */
export const threadPolls = (msgs: readonly ChMsg[]): PollMsg[] => msgs.filter((m): m is PollMsg => !!m.poll && !m.deleted && !m.covered).reverse();

/** "5 of 8 voted · Closes Friday 8 PM"; nothing about votes until they have loaded. */
export function pollLine(api: Pick<ChMessagesApi, 'now' | 'timeZone' | 'clock' | 'viewer'>, conv: Pick<ChConv, 'memberIds'>, poll: Poll, tally: PollTally | null, nowMs: number): string {
  const people = [...new Set([api.viewer.userId, ...conv.memberIds])];
  return [tally ? `${tally.voterCount} of ${pollEligibleCount(tally, people)} voted` : null, closesLabel(poll, pollState(poll, nowMs), api.now, api.timeZone, api.clock ?? '12', nowMs)].filter(Boolean).join(' · ');
}

/** The page's clock, never earlier than the device's own: an end that has passed is never drawn as open. */
export const pollNow = (now: string) => Math.max(Date.parse(now) || 0, Date.now());

/** Does this poll still want the viewer's attention? */
function stillAsks(api: ChMessagesApi, conv: ChConv, m: PollMsg, nowMs: number): boolean {
  const tally = api.polls?.tally(m.id, m.poll);
  if (!tally || isPollClosed(m.poll, nowMs)) return false;
  if (api.viewer.role !== 'coach') return !tally.mine.length;
  if (!m.poll.closesAt && dayDiff(parts(api.now, api.timeZone), parts(m.at, api.timeZone)) > LEAD_DAYS) return false;
  return tally.voterCount < pollEligibleCount(tally, [...new Set([api.viewer.userId, ...conv.memberIds])]);
}

/**
 * An open poll stays in reach while the thread has moved past it: one glass bar under the header with the question, how many
 * have voted and when it closes. It goes to the poll. It is gone while the poll itself can be seen, for a player once they have
 * voted, and for a coach once everyone has or, with no closing time, two weeks on. Not drawn before the votes are known.
 */
export function PollBar({ api, conv, scroller }: { api: ChMessagesApi; conv: ChConv; scroller: RefObject<HTMLElement | null> }) {
  const [now, setNow] = useState<number | null>(null);
  // Null until the thread has said whether the poll is on screen, so the bar never flashes over a poll already in view.
  const [seen, setSeen] = useState<boolean | null>(null);
  // The clock is the browser's, so the bar is drawn after the page is up, never in the server's markup.
  useEffect(() => setNow(pollNow(api.now)), [api.now]);
  const open = now === null || !api.polls || api.msgsError ? undefined : threadPolls(api.msgs).find((m) => stillAsks(api, conv, m, now));
  const id = open?.id ?? null;
  useEffect(() => setSeen(null), [id]);
  useEffect(() => {
    const root = scroller.current;
    const el = id && root?.querySelector(`[id="ch-ms-message-${id}"]`);
    if (!root || !el || typeof IntersectionObserver === 'undefined') return setSeen(false);
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { root, threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [id, scroller, api.msgs.length]);
  // The day's label floats under the bar, whatever height its words make it.
  const bar = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const b = bar.current;
    if (!b || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => b.parentElement?.style.setProperty('--msw-pollbar-h', `${b.offsetHeight}px`));
    ro.observe(b);
    return () => ro.disconnect();
  }, [id]);
  if (!open || now === null || !api.goToMessage) return null;
  const tally = api.polls?.tally(open.id, open.poll) ?? null;
  const off = seen !== false;
  const line = pollLine(api, conv, open.poll, tally, now);
  return (
    <button
      ref={bar}
      data-ctl="CTL-P007-181"
      type="button"
      className="ch-msw-pollbar"
      data-off={off ? '' : undefined}
      inert={off}
      onClick={() => {
        chTrail('messages open poll from bar');
        api.goToMessage?.(open.id);
        // The bar leaves as the poll arrives, so the keyboard goes with the reader.
        const el = scroller.current?.querySelector<HTMLElement>(`[id="ch-ms-message-${open.id}"]`);
        if (el) {
          el.tabIndex = -1;
          el.focus({ preventScroll: true });
        }
      }}
    >
      <span className="ch-msw-seat is-sm" aria-hidden="true">
        <Icon icon={ListChecks} size={16} />
      </span>
      <span className="ch-msw-pollbar__b">
        <b>{open.poll.question}</b>
        {line && <span className="ch-num">{line}</span>}
      </span>
      {tally && !tally.mine.length ? <span className="ch-msw-pollbar__go">Vote</span> : <Icon icon={ChevronRight} size={16} />}
    </button>
  );
}
