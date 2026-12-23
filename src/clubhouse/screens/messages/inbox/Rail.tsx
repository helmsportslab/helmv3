'use client';

import { type ChPageKey, usePageKeys } from '../../../shell/command/page-keys';
import { unreadLine, unreadTotals } from '../../../lib/unread-line';
import { plural } from '../../../lib/plural';
import type { ChMessagesApi } from '../api/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBusy, useBusyReveal } from '../../../lib/use-busy';
import { usePanelSmoothScroll } from '../../../lib/smooth-scroll';
import { useRovingRows } from '../../../lib/roving';
import { type ChConvFilter, INBOX_FILTERS, filterConvs } from './model';
import { RailEmpty } from '../RailEmpty';
import { isMessagesFirstRun } from '../MessagesFirstRun';
import { Tooltip } from '../../../ui/Tooltip';
import { Icon } from '../../../ui/Icon';
import { SquarePen, MessageSquare } from 'lucide-react';
import { SearchField } from '../../../ui/SearchField';
import { Segmented } from '../../../ui/Segmented';
import { InlineNotice } from '../../../ui/Notices';
import { EmptyState } from '../../../ui/States';
import { PinnedAndRecent } from './PinnedAndRecent';
import { ConvRow } from './ConvRow';
import { InboxSkeleton } from './InboxSkeleton';
import { AnnouncementsSection } from '../announcements';
import { MessageHits } from '../message-hits';
import { useNextUnreadKey } from './next-unread-key';
import { AckCard } from './AckCard';

/**
 * What ↑ and ↓ walk on the rail, in the order it draws them: the conversations, then the Announcements row, the
 * announcements it opens to, and "earlier announcements". The Announcements row was left out, so the arrows stopped on
 * the last conversation and Safari's Tab went past it to the thread.
 */
export const RAIL_ROWS = ".ch-ms-row, .ch-ms-fold, .ch-ms-more";

/** B11: the rail's keys, as the shortcuts sheet lists them. */
const RAIL_KEYS: readonly ChPageKey[] = [
  { label: "Move between conversations", keys: ["Up", "Down"] },
  // MSG-8: the next unread conversation, and back to the one it left.
  { label: "Next unread conversation", keys: ["Option", "Down"] },
  { label: "Back to the previous conversation", keys: ["Option", "Up"] },
];

/**
 * The desktop rail's line: "5 new in 2 chats", the words the menu and the search use (item 34), so it reads as the same
 * count as the badge beside it (F-0021); "7 conversations" with nothing unread.
 */
export function inboxContextDesktop(unread: { messages: number; chats: number }, total: number): string {
  return unread.messages > 0 ? unreadLine(unread.messages, unread.chats) : plural(total, "conversation");
}

export function Rail({ api, onNew }: { api: ChMessagesApi; onNew: () => void }) {
  const body = useRef<HTMLDivElement | null>(null);
  usePanelSmoothScroll(body);
  // B11: ↑ and ↓ walk the conversations and the announcements under them; the rail is one Tab stop.
  useRovingRows(body, RAIL_ROWS);
  usePageKeys("Messages", RAIL_KEYS);
  useNextUnreadKey(api);
  const [filter, setFilter] = useState<ChConvFilter>(api.designFilter ?? "all");
  const [q, setQ] = useState("");
  const unread = unreadTotals(api.convs);
  const list = filterConvs(api.convs, filter, q);
  // A filter or search change cuts its leaving rows in one frame; rows that stay glide (MOT-LIST-4).
  const scope = `${filter}\u0000${q}`;
  const lastScope = useRef(scope);
  const changedScope = lastScope.current !== scope;
  useEffect(() => {
    lastScope.current = scope;
  });
  // The lane's first run (S-MSG.empty): the rail keeps Messages, New and Search; the card in the pane says the rest.
  const firstRun = isMessagesFirstRun(api);
  // 3.5 late content, 3.9: the list waits 150 ms before its skeleton shows, holds it 300 ms once shown, and the
  // conversations that take its place fade in over the quick beat (the body's opacity, no translate).
  const pending = (api.convsLoading && !api.convs.length) || !!api.annLoading;
  const busy = useBusy(pending);
  const reveal = useBusyReveal<HTMLDivElement>(busy);
  const shown = busy === "skeleton" ? "skeleton" : pending ? "idle" : "ready";
  const bodyRef = useCallback(
    (el: HTMLDivElement | null) => {
      body.current = el;
      reveal(el);
    },
    [reveal],
  );
  return (
    <aside className="ch-ms-rail ch-inb ch-inb--rail" aria-label="Conversations">
      <div className="ch-ms-rail__head">
        <div className="ch-ms-rail__title">
          <h1>Messages</h1>
          <Tooltip>
            <button data-ctl="CTL-P007-075" type="button" className="ch-msv-new" aria-label="New message" onClick={onNew}>
              <Icon icon={SquarePen} size={19} />
            </button>
          </Tooltip>
        </div>
        <p className="ch-ms-rail__ctx ch-num">{firstRun ? "No conversations yet" : (api.convsLoading && !api.convs.length) || api.annLoading ? "Loading conversations" : inboxContextDesktop(unread, api.convs.length)}</p>
        <SearchField
          value={q}
          onChange={setQ}
          placeholder="Search"
          label="Search conversations and messages"
        />
        {!firstRun && <Segmented<ChConvFilter> redraws block plate="thumb" size="sm" label="Filter conversations" value={filter} onChange={setFilter} options={INBOX_FILTERS} />}
      </div>
      <div className="ch-ms-rail__body" ref={bodyRef}>
        {api.convsError ? (
          // The rail's full width (states audit c9): at the body's inset its body wrapped to a narrow column.
          <div className="ch-ms-rail__notice">
            <InlineNotice
              code="CH-7201"
              title="Conversations didn’t load"
              body="Your messages are safe. Try again."
              onRetry={api.refetchConvs}
            />
          </div>
        ) : shown === "skeleton" ? (
          <InboxSkeleton layout="rail" labelled={!!api.pins?.ids.length} />
        ) : shown === "idle" || firstRun ? null : !api.convs.length ? (
          <>
            {/* MSG-2: what waits on the player leads the rail. */}
            <AckCard api={api} q={q} />
            <EmptyState
              code="CH-7301"
              kind="first-run"
              compact
              icon={MessageSquare}
              title="No conversations yet"
            />
            {/* An announcements-only inbox (most players) and a failed announcements read (GAP-S-01, CH-7206) both
                draw under the empty conversation list, never behind it. */}
            {filter !== "groups" && <AnnouncementsSection api={api} q={q} />}
          </>
        ) : (
          <>
            <AckCard api={api} q={q} />
            <PinnedAndRecent
                api={api}
                list={list}
                row={(c) => <ConvRow key={c.id} api={api} c={c} />}
                cut={changedScope}
              />
            {!list.length && !q.trim() && filter !== "all" && <RailEmpty filter={filter} layout="flat" />}
            {/* Messages first; the team's announcements fold under them (owner, 2026-10-16). */}
            {filter !== "groups" && <AnnouncementsSection api={api} q={q} />}
            <MessageHits api={api} q={q} nameMatches={list.length} />
          </>
        )}
      </div>
    </aside>
  );
}
