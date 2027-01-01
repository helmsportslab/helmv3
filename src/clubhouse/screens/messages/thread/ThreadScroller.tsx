'use client';

import { MessageCircle } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { clock, firstName, type ChConv, type ChThreadItem } from '../model';
import type { ChMessagesApi } from '../api/types';
import { FAILURE_COPY, InlineNotice } from '../../../ui/Notices';
import { EmptyState, Skeleton } from '../../../ui/States';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { useBusyReveal } from '../../../lib/use-busy';
import { KeepPlace, ThreadTop } from './ThreadTop';
import { ThreadIntro } from './ThreadIntro';
import { useArrivalAnnouncement } from './use-arrival-announcement';

type MsgItem = Extract<ChThreadItem, { kind: 'msg' }>;

/**
 * The scrolling column both threads share (desktop `Thread`, phone `PhoneThread`): the stale and error notices, the
 * loading skeleton, the empty line, the day markers, the "New" line and bubbles, and the typing dots. A thread passes what
 * differs: the scroller's class, how a bubble is wired, and how the typers draw.
 */
export function ThreadScroller({
  api,
  conv,
  scroller,
  className,
  items,
  renderBubble,
  renderTyping,
}: {
  api: ChMessagesApi;
  conv: ChConv;
  scroller: RefObject<HTMLDivElement | null>;
  className: string;
  items: ChThreadItem[];
  /** One message's bubble, keyed by `it.key`. */
  renderBubble: (it: MsgItem) => ReactNode;
  /** The typing dots (drawn only while the thread has loaded). */
  renderTyping: () => ReactNode;
}) {
  // 3.5 late content: the messages that take the skeleton's place fade in over the quick beat, opacity only. The skeleton
  // itself still shows at once, without the 150 ms wait (3.9): a search hit's jump (use-focus-message.ts) looks for its row
  // the moment loading ends, so the rows must be in the page then.
  const loading = api.msgsLoading && !api.msgs.length;
  const { older } = api;
  const reveal = useBusyReveal<HTMLDivElement>(loading && !api.msgsError ? 'skeleton' : 'ready');
  const arrivals = useArrivalAnnouncement(api, conv);
  return (
      <div
        className={className}
        ref={scroller}
        // CH-7601: a message that arrives or is sent eases in at the end of the thread. The scroller is not a live region:
        // made one, a screen reader could read the whole thread as it loaded in place of the skeleton, and again on a switch. Only a
        // message someone else sends while the thread is open is said, once, by the log below (use-arrival-announcement.ts).
      >
        <div className="ch-ms-msgs" ref={reveal}>
          <KeepPlace key={`place:${conv.id}`} scroller={scroller} first={loading ? null : (api.msgs[0]?.id ?? null)} top={`${api.msgsStale}|${older?.failed}|${older?.hasOlder}|${older?.known}`} />
          {api.msgsStale && (
            <InlineNotice
              code="CH-7216"
              title="This conversation may be out of date"
              body="It didn’t refresh. What’s here is what was last loaded. Try again."
              onRetry={api.refetchMsgs}
            />
          )}
          {older && !api.msgsError && !!api.msgs.length && <ThreadTop older={older} />}
          {older?.known && !older.hasOlder && !older.failed && !api.msgsError && !!api.msgs.length && <ThreadIntro api={api} conv={conv} />}
          {api.msgsError ? (
            <InlineNotice
              code="CH-7202"
              title="This conversation didn’t load"
              body={FAILURE_COPY.page}
              onRetry={api.refetchMsgs}
            />
          ) : loading ? (
            <div
              style={{ display: "grid", gap: 12, paddingTop: 24 }}
              aria-busy="true"
              data-ch-code="CH-7403"
            >
              <Skeleton width="46%" height={40} radius={18} />
              <div style={{ justifySelf: "end", width: "52%" }}>
                <Skeleton width="100%" height={40} radius={18} />
              </div>
              <Skeleton width="38%" height={40} radius={18} />
            </div>
          ) : !api.msgs.length ? (
            // #2958: one empty for every conversation kind, one quiet line that names who it is with. Nothing canned:
            // the composer below is ready (and focused on desk, Thread.tsx), and the header already shows the person.
            <EmptyState
              compact
              kind="first-run"
              icon={MessageCircle}
              heading
              code="CH-7304"
              title={conv.group ? `No messages in ${conv.title} yet` : `No messages with ${firstName(conv.title)} yet`}
            />
          ) : (
            // B7, 3.5: a deleted message closes in place; one that arrives (yours or theirs) rises 8 px in at its full height,
            // and the thread above it moves up to make room (useThreadMakeRoom). The scroll stays with useThreadAnchor (no
            // FLIP), and another conversation is a new list, whose messages never arrive.
            // Older messages going in above are a cut, not arrivals: they are there at once, and the reader's place holds (KeepPlace).
            <ListPresence key={conv.id} flip={false} view={api.msgs[0]?.id}>
              {items.flatMap<ReactNode>((it) =>
                it.kind === "day"
                  ? [
                      <PresenceRow as="div" key={it.key} className="ch-ms-day">
                        <span className="ch-num">{it.label}<b> {clock(it.at, api.timeZone, api.clock)}</b></span>
                      </PresenceRow>,
                    ]
                  : [
                      it.startsNew && (
                        <PresenceRow as="div" key={`new:${it.key}`} className="ch-ms-newline" role="separator" aria-label="New messages" data-ch-new="">
                          <span aria-hidden="true">New</span>
                        </PresenceRow>
                      ),
                      renderBubble(it),
                    ],
              )}
            </ListPresence>
          )}
          {/* No dots under a thread that didn't load or is still loading (states audit c9): nothing to type into yet. */}
          {api.typing && !api.msgsError && !loading && (
            renderTyping()
          )}
        </div>
        {/* The conversation's log (WAI-ARIA `log`, implicitly polite): each arrival is a line appended to it (MSG-7), so a
            screen reader says each one once and two in a row are both said, in order. After the list: use-thread-anchor
            observes the scroller's first child, which must stay `.ch-ms-msgs`. */}
        <span className="ch-sr-only" role="log">
          {arrivals.map((a) => <span key={a.seq}>{a.text}</span>)}
        </span>
      </div>
  );
}
