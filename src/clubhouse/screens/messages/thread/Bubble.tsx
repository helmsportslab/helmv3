'use client';

import type { ChMessagesApi } from '../api/types';
import { clock, firstName, type ChMsg } from '../model';
import { personOf } from '../person-of';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { PresenceRow } from '../../../ui/ListPresence';
import { SenderPeek } from '../shared/conv-ui';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { Reply } from 'lucide-react';
import { classYearKey } from '../../../lib/class-year';
import { BubbleHoldLift, BubbleReactBar, BubbleReactions, useBubbleActions, type BubbleSafety } from '../overlays/bubble-actions';
import { BubbleBody } from './BubbleBody';
import { ReplyQuote } from './MessageText';
import { BubbleHoverBar } from './BubbleHoverBar';
import { BubbleReceipt } from './BubbleReceipt';
import { FORMER_MEMBER } from '../../../lib/person-fallback';
import { FailedMark, sendStateLabel, useSendStateMenu } from './SendState';

export function Bubble({
  api,
  m,
  first,
  last,
  group,
  picking,
  setPicking,
  onEdit,
  onDelete,
  onActions,
  onReply,
  carrier = false,
  onSeenBy,
  safety,
}: {
  api: ChMessagesApi;
  m: ChMsg;
  first: boolean;
  last: boolean;
  group: boolean;
  /** P-1: this is the message that carries the thread's receipt (the viewer's newest confirmed one). */
  carrier?: boolean;
  /** P-1: open the Seen by list for this message (coaches), anchored to the element that asked. */
  onSeenBy?: (m: ChMsg, anchor: HTMLElement | null) => void;
  picking: boolean;
  setPicking: (v: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Phone: the message's actions open in a sheet on a long press, in place of the hover tools. */
  onActions?: () => void;
  onReply?: () => void;
  /** App Store 1.2 (desktop menu): Report, Block and a coach's Remove on someone else's message. */
  safety?: BubbleSafety;
}) {
  const who = personOf(api, m.senderId);
  // A message that arrives, yours or theirs, is an insert (3.5): the list's 8 px rise on the iOS curve (ListPresence). A deleted
  // message still closes in place.
  // A message waiting for signal (MSG-1) was never sent: it takes none of a sent message's actions (react, reply, edit),
  // only its own menu, so the shared actions treat it as unsent.
  const unsent = !!m.failed || !!m.waiting;
  const act = useBubbleActions({ api, m: m.waiting ? { ...m, failed: "refused" } : m, group, picking, setPicking, onEdit, onDelete, onActions, onReply, onSeenBy, safety });
  // MSG-3: a failed or waiting message opens Try again / Send now and Delete message from its mark or the bubble itself.
  const sendState = useSendStateMenu(api, m);
  if (m.deleted) {
    return (
      <div
        id={`ch-ms-message-${m.id}`}
        className={
          "ch-ms-msg" +
          (group ? " is-group" : "") +
          (m.mine ? " is-mine" : "") +
          (first ? " is-first" : "") +
          (last ? " is-last" : "")
        }
      >
        {!m.mine && <span className="ch-ms-msg__av" />}
        <div className="ch-ms-msg__col">
          <div className="ch-ms-bub is-deleted">Message deleted</div>
        </div>
      </div>
    );
  }
  if (m.covered) {
    // Held back until the viewer asks (safety.ts). It keeps the message's place, so a team notice is never silently missing.
    return (
      <div id={`ch-ms-message-${m.id}`} className={"ch-ms-msg" + (group ? " is-group" : "") + (first ? " is-first" : "") + (last ? " is-last" : "")}>
        <span className="ch-ms-msg__av" />
        <div className="ch-ms-msg__col">
          <button type="button" data-ctl="CTL-P007-165" className="ch-ms-bub is-covered" onClick={() => api.safety?.showCovered(m.id)}>
            <span>{m.covered === "blocked" ? `From ${firstName(who?.name ?? FORMER_MEMBER)}, who you blocked` : "We couldn’t check who you blocked"}</span>
            <b>Show message</b>
          </button>
        </div>
      </div>
    );
  }
  // S-MSG.hold: Seen by has its own row on your own group message; the rest keep today's actions, Delete last.
  return (
    <PresenceRow
      as="div"
      id={`ch-ms-message-${m.id}`}
      ref={act.rowRef as never}
      data-ch-bar={act.barHeld ? "" : undefined}
      className={
        "ch-ms-msg" +
        (group ? " is-group" : "") +
        (m.mine ? " is-mine" : "") +
        (first ? " is-first" : "") +
        (last ? " is-last" : "") +
        (m.failed ? " is-failed" : "") +
        (m.waiting ? " is-waiting" : "") +
        (api.foundMessageId === m.id ? " is-found" : "")
      }
    >
      {!m.mine && (
        <span className="ch-ms-msg__av">
          {last && (
            <SenderPeek api={api} who={who}>
              <Avatar
                name={who?.name ?? FORMER_MEMBER}
                id={who ? (who.playerId ?? who.userId) : null}
                size={30}
                year={who?.gradYear ? classYearKey(who.gradYear, new Date(api.now), api.timeZone) : null}
              />
            </SenderPeek>
          )}
        </span>
      )}
      <div className="ch-ms-msg__col">
        {/* MSG-218: the quote is a chip above the bubble, in the column; the line below is exactly as wide as the bubble. */}
        {m.replyToId && <ReplyQuote api={api} replyToId={m.replyToId} />}
        <div className="ch-ms-msg__line">
          <div
            className="ch-ms-msg__stack"
            {...act.press}
            {...act.rightClick}
            {...(unsent
              ? { onClick: (e: ReactMouseEvent<HTMLElement>) => sendState.open(e.currentTarget) }
              : !m.deleted
                ? { "data-ch-press-scale": ".97", onClick: act.toggleLikeOnDouble, onDoubleClick: (e: ReactMouseEvent) => e.preventDefault() }
                : {})}
          >
            <BubbleBody api={api} m={m} first={first} last={last} group={group} who={who} />
            {/* Swipe to reply (thread/bubble-swipe.ts): the icon fades in beside the bubble as it is dragged right. */}
            {onActions && onReply && !unsent && (
              <span className="ch-ms-reply-cue" aria-hidden="true">
                <Icon icon={Reply} size={16} />
              </span>
            )}
          </div>
          {m.mine && m.failed && <FailedMark m={m} onOpen={sendState.open} />}
          {/* A waiting message's menu for VoiceOver and a keyboard (the bubble is not a tab stop while it waits). */}
          {m.mine && m.waiting && (
            <button data-ctl="CTL-P007-156" type="button" className="ch-sr-only ch-sr-only--focusable" aria-haspopup="menu" onClick={(e) => sendState.open(e.currentTarget)}>
              {sendStateLabel(m)}. Options
            </button>
          )}
          {onActions && !unsent && (
            <button data-ctl="CTL-P007-118"
              type="button"
              className="ch-sr-only ch-sr-only--focusable"
              data-ch-code="CH-7804"
              onClick={onActions}
            >
              Message actions
            </button>
          )}
          {!unsent && !m.deleted && !onActions && (
            <BubbleHoverBar
              api={api}
              m={m}
              reacts={act.reacts}
              onReply={onReply}
              onMore={() => {
                act.refreshMenu();
                act.setLifted(true);
              }}
            />
          )}

          <BubbleReactBar api={api} m={m} picking={picking} act={act} />
          {/* MSG-406: the badges hang from the bubble's own top corner, so they live in the line, which is the bubble's width. */}
          <BubbleReactions api={api} m={m} act={act} />
        </div>
        <BubbleReceipt api={api} m={m} group={group} carrier={carrier} onSeenBy={onSeenBy} showTime={act.showTime} reduced={act.reduced} />
      </div>
      <span className="ch-msv-time ch-num">{clock(m.at, api.timeZone, api.clock)}</span>
      {act.lifted && <BubbleHoldLift api={api} m={m} group={group} onSeenBy={onSeenBy} act={act} />}
      {sendState.menu}
    </PresenceRow>
  );
}
