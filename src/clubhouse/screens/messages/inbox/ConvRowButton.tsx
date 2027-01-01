'use client';

import type { ChMessagesApi } from '../api/types';
import { type ChConv, isUnread, railTime, firstName } from '../model';
import type { ContextMenuBind } from '../../../ui/ContextMenu';
import { Icon } from '../../../ui/Icon';
import { BellOff, ListChecks, MessageCircleQuestion } from 'lucide-react';
import { Avatar } from '../../../ui/Avatar';
import { convAvatarId, convAvatarName, convYear } from '../shared/conv-ui';
import { TypingMini, typingLabel } from './TypingMini';
import { GroupFace } from '../shared/GroupFace';
import { askedLabel, awaitsReply, convRowLabel, newCountLabel, titleHints } from './model';
import { personOf } from '../person-of';
import { PresenceRow } from '../../../ui/ListPresence';
import { FORMER_MEMBER } from '../../../lib/person-fallback';

export function ConvRowButton({ api, c, onOpen, bind, plain = false, 'data-ctl': ctl }: { api: ChMessagesApi; c: ChConv; onOpen: () => void; bind: ContextMenuBind; plain?: boolean; 'data-ctl'?: string }) {
  // An open announcement covers the conversation still chosen behind it, so the row isn't where the reader is.
  const open = api.selectedId === c.id && !api.selectedAnnId;
  const row = {
    type: "button" as const,
    className: "ch-ms-row" + (c.channel ? " is-channel" : "") + (isUnread(c) ? " is-unread" : "") + (open ? " is-sel" : ""),
    "aria-current": open ? ("true" as const) : undefined,
    onClick: onOpen,
    ...bind,
  };
  const typers = api.typingByConv?.get(c.id);
  // Groups in the list that share this one's title say how they differ (inbox/model.ts).
  const hint = titleHints(api.convs ?? [],(id) => personOf(api, id)?.name).get(c.id);
  const time = railTime(c.lastAt, api.now, api.timeZone, api.clock);
  const sender = !typers?.length && c.lastText && c.lastSenderId && (c.group || c.lastSenderId === api.viewer.userId)
    ? (c.lastSenderId === api.viewer.userId ? "You" : firstName(personOf(api, c.lastSenderId)?.name ?? FORMER_MEMBER))
    : null;
  const preview = typers?.length
    ? typingLabel(api, typers)
    : c.lastText
      ? (c.lastIsPoll ? c.lastText.replace(/^Poll: /, "") : c.lastText)
      : c.lastFailed ? "Last message didn’t load" : "No messages yet";
  // MSG-9, messages-34: the row says how many messages are new.
  const fresh = newCountLabel(c);
  // A question nobody has answered yet: theirs, in a one-to-one conversation (inbox/model.ts).
  const asked = !typers?.length && awaitsReply(c, api.viewer.userId) ? askedLabel(c.lastAt, api.now, api.timeZone) : null;
  // MSG-7: one composed name, so VoiceOver reads who, how many unread, what was said last and by whom, when, and muted.
  // "N unread" already says what the drawn "N new" does, so the label says it once.
  // The name is this hidden sentence, not an aria-label: with an aria-label, axe's label-in-name rule (WCAG 2.5.3) wants
  // every drawn word inside it in drawn order, and the drawn row runs "title, time, N new, sender: text" with no spaces
  // between its blocks. The drawn parts are hidden from assistive tech, so VoiceOver reads the sentence once, as before.
  const label = convRowLabel(c, { hint, sender, preview, time, asked });
  const body = (
    <>
      <span className="ch-sr-only">{label}</span>
      {c.group ? (
        <GroupFace api={api} c={c} />
      ) : (
        <Avatar name={convAvatarName(c)} id={convAvatarId(api, c)} size="lg" year={convYear(api, c)} />
      )}
      <span className="ch-ms-row__main" aria-hidden="true">
        <span className="ch-ms-row__top">
          {/* The unread dot sits in the name's line, so a long name still ellipsizes after it (MSG-109, MSG-113). */}
          <b>
            {/* MSG-6: a muted conversation's dot is hollow: still unread, asking for nothing. */}
            {isUnread(c) && <i className={"ch-msv-dot" + (c.muted ? " is-muted" : "")} aria-hidden="true" />}
            {c.title}
            {hint && <span className="ch-ms-row__hint"> · {hint}</span>}
          </b>
          {c.muted && <Icon icon={BellOff} size={13} className="ch-ms-row__mute" aria-label="Muted" />}
          <span className="ch-num">
            {time}
          </span>
        </span>
        <span className="ch-ms-row__bot">
          <span>
            {/* One inline child, so the phone's two-line clamp (a vertical -webkit-box, which blockifies each child)
                keeps the sender, the poll glyph and the text on one line (F-0052). */}
            {/* CH-7219: a last message that didn't load is a neutral line, never "No messages yet". */}
            <span className="ch-ms-row__prev" data-ch-code={!typers?.length && !c.lastText && c.lastFailed ? 'CH-7219' : undefined}>
              {fresh && !typers?.length && <strong className="ch-ms-row__new ch-num">{fresh} · </strong>}
              {typers?.length ? (
                <TypingMini label={typingLabel(api, typers)} />
              ) : c.lastText ? (
                <>
                  {c.lastSenderId &&
                    (c.group ||
                      c.lastSenderId === api.viewer.userId) && (
                      <em>
                        {c.lastSenderId === api.viewer.userId
                          ? "You"
                          : firstName(
                              personOf(api, c.lastSenderId)
                                ?.name ?? FORMER_MEMBER,
                            )}
                        :{" "}
                      </em>
                    )}
                  {/* D25: a poll reads as its glyph and question, not "Poll: …". */}
                  {c.lastIsPoll ? (
                    <>
                      <Icon icon={ListChecks} size={13} className="ch-ms-row__poll" />
                      {c.lastText.replace(/^Poll: /, "")}
                    </>
                  ) : c.lastText}
                </>
              ) : c.lastFailed ? "Last message didn’t load" : "No messages yet"}
            </span>
          </span>
        </span>
        {asked && (
          <span className="ch-msw-ask ch-num">
            <Icon icon={MessageCircleQuestion} size={14} />
            {asked}
          </span>
        )}
      </span>
    </>
  );
  // On the phone the swipe wrapper is the list's row (its arrivals and departures); the button sits inside it.
  if (plain) return <button data-ctl={ctl ?? 'CTL-P007-071'} {...row}>{body}</button>;
  return (
    // B7: the row itself arrives, leaves and moves (a conversation with a new message slides to the top of its day).
    <PresenceRow as="button" data-ctl={ctl} {...row}>
      {body}
    </PresenceRow>
  );
}
