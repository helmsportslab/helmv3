'use client';

import '../../../styles/messages-widgets.css';
import { useEffect, useState } from 'react';
import { ChevronRight, Megaphone } from 'lucide-react';
import type { ChMessagesApi } from '../api/types';
import type { ChAnnouncement, ChAnnouncementDetail } from '../model';
import { dayDiff, parts } from '../model-time';
import { BrassSeat, StatFigure } from '../../../ui/Brass';
import { Icon } from '../../../ui/Icon';
import { Swap } from '../../../ui/Swap';
import { chReport, chTrail } from '../../../lib/track';
import { firstName } from '../../../lib/names';
import { plural } from '../../../lib/plural';
import { Pips } from '../shared/Pips';
import { boardOf } from '../AckBoard';

/** After two weeks an unanswered announcement is history, not today's business; it stays in Announcements. */
export const LEAD_DAYS = 14;

/** The newest announcement a coach is still waiting on, or null. */
export function waitingOnPlayers(api: Pick<ChMessagesApi, 'announcements' | 'viewer' | 'now' | 'timeZone'>): ChAnnouncement | null {
  if (api.viewer.role !== 'coach') return null;
  const daysAgo = (at: string) => dayDiff(parts(api.now, api.timeZone), parts(at, api.timeZone));
  return (
    api.announcements.find(
      (a) => a.requiresAck && a.total > 0 && a.ackCount < a.total && !!a.publishedAt && Date.parse(a.publishedAt) <= Date.parse(api.now) && daysAgo(a.publishedAt) <= LEAD_DAYS,
    ) ?? null
  );
}

/** "Waiting on Ava and Sam", "Waiting on Ava, Sam, Jonah and 3 more"; the count until the names have loaded. */
export function waitingLine(names: readonly string[] | null, left: number): string {
  if (!names?.length) return `Waiting on ${plural(left, 'player')}`;
  const first = names.map(firstName);
  if (first.length > 4) return `Waiting on ${first.slice(0, 3).join(', ')} and ${first.length - 3} more`;
  return `Waiting on ${first.length > 1 ? `${first.slice(0, -1).join(', ')} and ${first.at(-1)}` : first[0]}`;
}

/**
 * What leads a coach's inbox: the announcement players still have to acknowledge, how many have, and who hasn't. The one green
 * card on the page, and only while somebody is missing; it opens the announcement, where each one can be messaged. The player's
 * side of the same thing is AckCard. Hidden while a search asks, so the results come first.
 */
export function LeadCard({ api, q = '' }: { api: ChMessagesApi; q?: string }) {
  const a = waitingOnPlayers(api);
  const [detail, setDetail] = useState<ChAnnouncementDetail | null>(null);
  const load = api.announcementDetail;
  const id = a?.id ?? null;
  const acked = a?.ackCount ?? 0;
  useEffect(() => {
    if (!id) return;
    let live = true;
    load(id)
      .then((d) => live && d && setDetail(d))
      // The card stands without the names: it says how many instead.
      .catch((err: unknown) => chReport(err, { surface: 'messages.lead', severity: 'low', extra: { announcementId: id } }));
    return () => {
      live = false;
    };
  }, [load, id, acked]);
  if (api.viewer.role !== 'coach' || q.trim()) return null;
  // Named only when the names are everyone: with a player who has no login among them, the count says it.
  const board = a && detail?.id === a.id ? boardOf(api, a, detail) : null;
  const names = board && board.waiting.length === board.left ? board.waiting.map((w) => w.name) : null;
  const open = !!a && api.selectedAnnId === a.id;
  return (
    <Swap swapKey={id ?? 'none'} className="ch-ms-ackswap">
      {a && (
        <button
          data-ctl="CTL-P007-178"
          type="button"
          className={'ch-msw-lead is-btn ch-br-green ch-br-frame ch-br-press' + (open ? ' is-open' : '')}
          aria-current={open ? 'true' : undefined}
          onClick={() => {
            chTrail('messages open waiting announcement');
            api.selectAnn(a.id);
          }}
        >
          <span className="ch-msw-lead__head">
            <BrassSeat icon={Megaphone} tone="foil" />
            <span>
              <span className="ch-msw-lead__k">{a.urgent ? 'Urgent announcement' : 'Announcement'}</span>
              <span className="ch-msw-lead__t">{a.title}</span>
            </span>
          </span>
          <StatFigure label="Acknowledged" value={a.ackCount} unit={`of ${a.total}`}>
            <Pips done={a.ackCount} total={a.total} />
          </StatFigure>
          <span className="ch-msw-lead__foot">
            <span>{waitingLine(names, a.total - a.ackCount)}</span>
            <Icon icon={ChevronRight} size={18} />
          </span>
        </button>
      )}
    </Swap>
  );
}
