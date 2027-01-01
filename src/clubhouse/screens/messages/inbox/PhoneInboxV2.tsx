'use client';

import type { ChMessagesApi } from '../api/types';
import type { ChConv } from '../model';
import { useState, useRef, useEffect } from 'react';
import { useBusy, useBusyReveal } from '../../../lib/use-busy';
import { type ChConvFilter, INBOX_FILTERS, askedCount, filterConvs, pinnedThreads } from './model';
import { RailEmpty } from '../RailEmpty';
import { isMessagesFirstRun, MessagesFirstRun } from '../MessagesFirstRun';
import { noteTappedFace } from '../thread-v2';
import { SearchField } from '../../../ui/SearchField';
import { Icon } from '../../../ui/Icon';
import { MessageSquare, SquarePen } from 'lucide-react';
import { Segmented } from '../../../ui/Segmented';
import { InlineNotice } from '../../../ui/Notices';
import { EmptyState } from '../../../ui/States';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { ConvRow } from './ConvRow';
import { PinTile } from './PinTile';
import { InboxSkeleton } from './InboxSkeleton';
import { AnnouncementsSection } from '../announcements';
import { AckCard } from './AckCard';
import { LeadCard } from './LeadCard';
import { MessageHits } from '../message-hits';

/* Inbox */

const searchingFor = (q: string) => q.trim().length > 0;
/** The Recent card's own rows: the questions counted in its head are the ones marked under it. */
const recentOf = (convs: ChConv[], pinned: ChConv[]) => convs.filter((c) => !pinned.includes(c));

/**
 * The phone inbox (MSG-102 to MSG-115): search and New, the filter well, the Pinned card of faces and the Recent card.
 * No large title and no context line; the shell's green bar above it is unchanged. Under All, pinned people are in the
 * Pinned card and not again in Recent (MSG-107). Unread and Groups are answers to a question, so they list every
 * conversation that fits, pinned ones too, and the Pinned card steps aside (MSG-C12: a pinned unread chat read as "nothing
 * unread"). A search always returns the conversation it found.
 */
export function PhoneInboxV2({ api, onNew, onTeam }: { api: ChMessagesApi; onNew: () => void; onTeam: () => void }) {
  const [filter, setFilter] = useState<ChConvFilter>(api.designFilter ?? "all");
  const [q, setQ] = useState("");
  const list = filterConvs(api.convs, filter, q);
  // A filter or search change swaps the list at once (M-MSG-03b, 3.3); a row leaving the list fades and shrinks (M-MSG-CP-11, 3.5).
  const scope = `${filter}\u0000${q}`;
  const lastScope = useRef(scope);
  const changedScope = lastScope.current !== scope;
  useEffect(() => {
    lastScope.current = scope;
  });
  const loading = (api.convsLoading && !api.convs.length) || !!api.annLoading;
  // 3.5 late content, 3.9: the skeleton waits 150 ms, holds 300 ms once shown, and the list that takes its place fades in
  // over the quick beat (opacity only).
  const busy = useBusy(loading);
  const reveal = useBusyReveal<HTMLDivElement>(busy);
  const shown = busy === "skeleton" ? "skeleton" : loading ? "idle" : "ready";
  const pinned = api.pins && filter === "all" ? pinnedThreads(api.convs, api.pins.ids) : [];
  const channel = pinned.find((c) => c.channel);
  const faces = pinned.filter((c) => !c.channel);
  const asked = filter === "all" && !searchingFor(q) ? askedCount(recentOf(api.convs, pinned), api.viewer.userId) : null;
  const firstRun = isMessagesFirstRun(api);
  const searching = searchingFor(q);
  const pinIds = new Set(pinned.map((c) => c.id));
  const recent = searching ? list : list.filter((c) => !pinIds.has(c.id));
  const recentTitle = filter === "unread" ? "Unread" : filter === "groups" ? "Groups" : "Recent";
  // A filter that lists nothing says so in the card's place (MSG-108); a search's empty is MessageHits' (it knows the message hits too).
  const nothing = !recent.length && !searching && filter !== "all";
  return (
    <div className="ch-msp-page ch-msp-home ch-msv-inbox ch-br-empty ch-inb ch-inb--phone" onClickCapture={(e) => noteTappedFace(e.target)}>
      {!firstRun && (
        <div className="ch-msv-top ch-br-seg">
          <div className="ch-msv-srow">
            <SearchField value={q} onChange={setQ} placeholder="Search" label="Search conversations and messages" className="ch-msv-search" />
            <button data-ctl="CTL-P007-072" type="button" className="ch-msv-new" aria-label="New message" onClick={onNew}>
              <Icon icon={SquarePen} size={19} />
            </button>
          </div>
          <Segmented<ChConvFilter> redraws block plate="thumb" label="Filter conversations" value={filter} onChange={setFilter} options={INBOX_FILTERS} />
        </div>
      )}
      {api.convsError ? (
        <InlineNotice code="CH-7201" title="Conversations didn’t load" body="Your messages are safe. Try again." onRetry={api.refetchConvs} />
      ) : shown === "skeleton" ? (
        <InboxSkeleton layout="card" />
      ) : shown === "idle" ? null : firstRun ? (
        <MessagesFirstRun coach={api.viewer.role === "coach"} teamName={api.teamName ?? undefined} onNew={onNew} onTeam={api.viewer.role === "coach" ? onTeam : undefined} />
      ) : (
        <div className="ch-msp-list" ref={reveal}>
          {/* MSG-2: what waits on the player leads, outside the pinned and recent blocks. */}
          {filter !== "groups" && <AckCard api={api} q={q} />}
          {filter !== "groups" && <LeadCard api={api} q={q} />}
          {/* MO-18 (motion 3 Dec 2026): pinning lifts the tile into Pinned (PinTile is a PresenceRow) in the same beat as its
              row leaves Recent. The two cards are rows of their own, so a first pin's Pinned card rises in while Recent
              slides down to make room, and a last unpin's card leaves before Recent closes up, instead of either jumping. */}
          <ListPresence cut={changedScope}>
            {pinned.length > 0 && (
              <PresenceRow as="section" key="pinned" className="ch-msv-card" aria-label="Pinned">
                <h2 className="ch-msv-card__h">Pinned</h2>
                {/* The team's channel is a full row, so its name is never cut; the people pinned after it are faces. */}
                {channel && (
                  <div className={'ch-msw-channel' + (faces.length ? '' : ' is-only')}>
                    <ConvRow api={api} c={channel} phone />
                  </div>
                )}
                {faces.length > 0 && (
                  <div className="ch-msv-pins" data-n={faces.length}>
                    <ListPresence>
                      {faces.map((c, i) => (
                        <PinTile key={c.id} api={api} c={c} place={i} />
                      ))}
                    </ListPresence>
                  </div>
                )}
              </PresenceRow>
            )}
            {recent.length > 0 && (
              <PresenceRow as="section" key="recent" className="ch-msv-card" aria-label={recentTitle}>
                <h2 className="ch-msv-card__h">
                  {recentTitle}
                  {asked && <small className="ch-msw-ctx ch-num">{asked}</small>}
                </h2>
                <ListPresence cut={changedScope}>
                  {recent.map((c) => (
                    <ConvRow key={c.id} api={api} c={c} phone />
                  ))}
                </ListPresence>
              </PresenceRow>
            )}
          </ListPresence>
          {nothing && <RailEmpty filter={filter} layout="card" />}
          {/* No conversations but the inbox is not a first run (announcements to show, or their read failed, GAP-S-01):
              the empty list says so in one line above the announcements. */}
          {!api.convs.length && filter === "all" && !searching && (
            <EmptyState code="CH-7301" kind="first-run" compact icon={MessageSquare} title="No conversations yet" />
          )}
          {filter !== "groups" && <AnnouncementsSection api={api} q={q} />}
          <MessageHits api={api} q={q} nameMatches={list.length} layout="card" />
        </div>
      )}
    </div>
  );
}
