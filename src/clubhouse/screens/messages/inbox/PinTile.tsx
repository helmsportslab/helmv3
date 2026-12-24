'use client';

import type { ChMessagesApi } from '../api/types';
import type { ChConv } from '../model';
import { Flag, Users } from 'lucide-react';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { PresenceRow } from '../../../ui/ListPresence';
import { convAvatarId, convAvatarName, convYear } from '../shared/conv-ui';
import { TypingMini, typingLabel } from './TypingMini';
import { bubbletLine, isUnread, pinLabel, pinUnread } from './model';
import { useConvActions } from './ConvRow';

/**
 * One face in the Pinned card (MSG-105, MSG-106): the coin, the first name under it, and the latest line above it in a
 * bubblet (three dots while someone is typing). A tap opens the conversation. A long press opens the row's menu (Q-39),
 * because a pinned person is not listed in Recent, so this is the one place to unpin them; VoiceOver and a keyboard get the
 * same menu from the button that appears when focused.
 *
 * MSG-C12: a pinned conversation is not listed in Recent, so the tile is where its unread messages show: the count sits on
 * the coin's corner, a plain dot when it was only marked unread, hollow when it is muted (as a row's dot is, MSG-6).
 *
 * MO-18 (motion 3 Dec 2026, CH-7610): the tile is a PresenceRow in the Pinned card's ListPresence, so a pinned conversation rises
 * 8 px into Pinned over the base beat on the iOS curve in the same beat as its row shrinks out of Recent, and an unpinned
 * one (or a pin the server refused, which reverts) shrinks out while the faces beside it close up. Reduce Motion: it fades
 * over the quick beat; Animations off: at once.
 */
export function PinTile({ api, c, place }: { api: ChMessagesApi; c: ChConv; place: number }) {
  const { ctx, sheets, open } = useConvActions(api, c, true);
  const typers = api.typingByConv?.get(c.id);
  const said = typers?.length ? null : bubbletLine(c, api.viewer.userId);
  return (
    <>
      <PresenceRow as="div" className="ch-msv-pinw" data-place={place}>
        <button data-ctl="CTL-P007-073" type="button" className="ch-msv-pin" onClick={open} {...ctx.bind(c)}>
          {typers?.length ? (
            <span className="ch-msv-bubblet">
              <TypingMini label={typingLabel(api, typers)} />
            </span>
          ) : said ? (
            <span className="ch-msv-bubblet">{said}</span>
          ) : null}
          <span className="ch-msv-pin__face">
            {c.group ? (
              <span className="ch-ms-grp ch-msv-pin__grp">
                <Icon icon={c.channel ? Flag : Users} size={31} />
              </span>
            ) : (
              <Avatar name={convAvatarName(c)} id={convAvatarId(api, c)} size="xl" year={convYear(api, c)} />
            )}
            {isUnread(c) && (
              <span className={"ch-msv-pin__n ch-num" + (c.unread > 0 ? "" : " is-dot") + (c.muted ? " is-muted" : "")} aria-hidden="true">
                {pinUnread(c)}
              </span>
            )}
          </span>
          <span className="ch-msv-pin__l">{pinLabel(c)}</span>
          {isUnread(c) && <span className="ch-sr-only">{c.unread > 0 ? `${c.unread} unread` : "Marked unread"}</span>}
        </button>
        <span className="ch-sr-only ch-sr-only--focusable">
          <button data-ctl="CTL-P007-074" type="button" onClick={(e) => ctx.openAt(c, e.currentTarget)}>
            Actions for {c.title}
          </button>
        </span>
      </PresenceRow>
      {sheets}
    </>
  );
}
