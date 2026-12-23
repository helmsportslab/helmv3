'use client';

import type { ChMessagesApi } from '../api/types';
import { type ChConv, type ChMsg, threadItems, firstName } from '../model';
import type { FirstMessage } from '../details/phone-types';
import { useToast } from '../../../ui/Toast';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { useState, useRef, useMemo, useEffect } from 'react';
import { receiptCarrierId, SEEN_BY_VISIBILITY, seenByAccess } from '@/lib/golf/message-receipts';
import { useSeenByList, HoldSeenRow } from '../seen-by';
import { type PollThreadActions, PollThreadContext, notePollHold } from '../polls';
import { useThreadAnchor } from '../use-thread-anchor';
import { useFocusMessage } from '../use-focus-message';
import { useThreadDragTimes } from '../use-thread-drag-times';
import { useThreadMakeRoom, useSpringToEnd, useFaceFlight, useSendStamps, ThreadDatePill, ThreadJumpKey } from '../thread-v2';
import { haptic } from '../../../lib/haptics';
import { chReport } from '../../../lib/track';
import { PhoneScreen } from '../../../shell/PhoneScreen';
import { PhoneBar, PhoneIconAction } from '../../../ui/PhoneBar';
import { GroupMark, convAvatarId, convAvatarName, convYear } from '../shared/conv-ui';
import { Avatar } from '../../../ui/Avatar';
import { ThreadClassSub } from '../ThreadClassSub';
import { personOf } from '../person-of';
import { Info, Reply, Copy, Pencil, Trash2, Flag, Ban, ShieldMinus } from 'lucide-react';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { useFirstUnread, useOpenAtUnread } from '../use-first-unread';
import { useReadOnReturn } from '../use-read-on-return';
import { useThreadHistory } from './use-thread-history';
import { ThreadScroller } from './ThreadScroller';
import { Bubble } from './Bubble';
import { Composer } from './Composer';
import { TypingRows } from './TypingRows';
import { useThreadLayers } from './use-thread-layers';
import { HoldLift, useLiftPick } from '../hold-lift';
import { HoldReactKeys } from '../overlays/HoldKeys';
import { PollSheetRows, SheetRow, SeenSheetRow } from '../overlays/sheet-rows';
import { DeleteMessageModal } from '../overlays/message-modals';
import { useSafetySheets } from '../overlays/safety-sheets';

/**
 * A conversation on the phone: the pushed screen, and the thread inside it. The screen's content renders a frame after
 * the screen itself (POP-02), so the thread is a component of its own that mounts with its scroller: hooks given the
 * scroller here, at the screen, found none and never attached. A thread whose messages were already loaded then stayed
 * at its oldest message, and its Jump to latest slid in as it opened (nightly motion gate, messages-stress, 2026-11-26).
 */
export function PhoneThread({
  api,
  conv,
  onBack,
  onDetails,
  firstMessage,
  onFirstSent,
  covered,
}: {
  api: ChMessagesApi;
  conv: ChConv;
  onBack: () => void;
  onDetails: () => void;
  firstMessage?: FirstMessage;
  onFirstSent: () => void;
  /** Details is pushed over the thread. */
  covered: boolean;
}) {
  // A coach's own group run-ends keep room for the receipt's 44 px tap box (changelog P-01).
  const seenListAccess = conv.group && seenByAccess(SEEN_BY_VISIBILITY, api.viewer.role, true).list;
  // The first message as it was handed over: the parent clears its copy below, and the composer, which renders with the
  // screen's content a moment after the screen itself (POP-02), still takes it.
  const [first] = useState(firstMessage);
  useEffect(() => {
    if (firstMessage) onFirstSent();
    // The composer has taken the first message; nothing else to hand over.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const titleId = `ch-msp-thread-${conv.id}`;
  return (
    <PhoneScreen labelledBy={titleId} className={"ch-msp-thread" + (seenListAccess ? " is-seen-list" : "")} keyboardAware covered={covered}>
      <PhoneThreadContent api={api} conv={conv} onBack={onBack} onDetails={onDetails} first={first} titleId={titleId} />
    </PhoneScreen>
  );
}

function PhoneThreadContent({
  api,
  conv,
  onBack,
  onDetails,
  first,
  titleId,
}: {
  api: ChMessagesApi;
  conv: ChConv;
  onBack: () => void;
  onDetails: () => void;
  first: FirstMessage | undefined;
  titleId: string;
}) {
  const toast = useToast();
  const threadReduced = useChReducedMotion();
  const [acting, setActing] = useState<ChMsg | null>(null);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replySending, setReplySending] = useState(false);
  const replySendingRef = useRef(false);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const reply = (message: ChMsg) => {
    if (replySendingRef.current) return;
    setReplyToId(message.id);
    setActing(null);
  };
  // P-1: the message that carries the receipt, and the Seen by sheet.
  const carrierId = useMemo(
    () => receiptCarrierId(api.msgs, { viewerId: api.viewer.userId, scope: conv.group && SEEN_BY_VISIBILITY === "everyone" ? "thread" : "mine" }),
    [api.msgs, api.viewer.userId, conv.group],
  );
  const seenList = useSeenByList();
  // D30: Remind and Share result reply to the poll with a prefilled draft (the coach presses Send).
  const [seed, setSeed] = useState<{ text: string; nonce: number } | null>(null);
  const pollThread = useMemo<PollThreadActions>(
    () => ({
      replyWith: (messageId, text) => {
        if (replySendingRef.current) return;
        setReplyToId(messageId);
        setActing(null);
        setSeed({ text, nonce: Date.now() });
      },
    }),
    [],
  );
  useEffect(() => {
    if (replyToId && !acting) composerRef.current?.querySelector("textarea")?.focus();
  }, [replyToId, acting]);
  const [editing, setEditing] = useState<ChMsg | null>(null);
  // A pick runs on the tap and the lift fades over it (MSG-C26).
  const lift = useLiftPick(() => setActing(null));
  const pickHold = (then: () => void) => {
    if (acting) lift.pick(acting.id, then);
  };
  const [deleting, setDeleting] = useState<ChMsg | null>(null);
  // App Store 1.2: Report, Block and a coach's Remove message on someone else's message.
  const safetySheets = useSafetySheets(api);
  const scroller = useRef<HTMLDivElement | null>(null);
  // The thread follows its end only while the reader is there (audit T25); see useThreadAnchor. A search hit holds it
  // (useFocusMessage) until the thread has come to the message and its mark has faded.
  const focusing = !!api.focusMessageId || (!!api.foundMessageId && api.msgs.some((m) => m.id === api.foundMessageId));
  const history = useThreadHistory(scroller, api, conv.id);
  const unread = useFirstUnread(api, conv, focusing);
  const items = useMemo(() => threadItems(api.msgs, api.now, api.timeZone, unread.messageId), [api.msgs, api.now, api.timeZone, unread.messageId]);
  const anchor = useThreadAnchor(scroller, { convId: conv.id, count: history.count, lastMine: !!api.msgs.at(-1)?.mine, typing: api.typing, paused: focusing || unread.holding });
  // After the anchor's own effects, so the New line has the last word on where the thread opens.
  useOpenAtUnread(scroller, conv.id, unread.messageId, unread.settled);
  useReadOnReturn({ convId: conv.id, atEnd: anchor.atEnd, unread: conv.unread, msgs: api.msgs, markOpenRead: api.markOpenRead });
  const reducedMotion = useChReducedMotion();
  useFocusMessage(scroller, { target: api.focusMessageId ?? null, loading: api.msgsLoading || history.seeking, count: api.msgs.length, reduced: reducedMotion, onDone: (id) => api.messageFocused?.(id), toEnd: anchor.toEnd });
  useThreadDragTimes(scroller, true, threadReduced);
  useThreadMakeRoom(scroller, history.count, true, threadReduced);
  const jumpToEnd = useSpringToEnd(scroller, anchor.toEnd, threadReduced);
  useFaceFlight(true, threadReduced);
  useSendStamps(scroller, history.count, true);
  // MSG-201/203/307: the scroller runs under the bar and the composer, and both ride the keyboard.
  useThreadLayers(scroller, { kind: 'phone', convId: conv.id, reduced: threadReduced });
  const sub = conv.group ? `${conv.memberCount} members` : conv.subtitle;
  const copy = async (m: ChMsg) => {
    try {
      await navigator.clipboard.writeText(m.text);
      haptic("success");
      toast({ title: "Copied" });
    } catch (err) {
      chReport(err, { surface: "messages.thread", action: "copyMessage", severity: "low", extra: { messageId: m.id } });
      haptic("error");
      toast({ tone: "error", title: "Couldn’t copy the message", body: "Try again.", code: "CH-7020" });
    }
  };
  return (
    <PollThreadContext.Provider value={pollThread}>
      <PhoneBar
        lead
        back={{ onBack, ariaLabel: "Back to Messages" }}
        title={
          // The push lands focus on the name's box (PhoneScreen focuses the labelled element when it takes focus), not on
          // the key inside it: a key focused by script on a fresh load (a notification, a link) draws its keyboard ring.
          <span className="ch-msp-whobox" id={titleId} tabIndex={-1}>
          <button data-ctl="CTL-P007-132" type="button" className="ch-msp-who" onClick={onDetails} aria-label={`Details for ${conv.group ? conv.title : firstName(conv.title)}`}>
            {conv.group ? <GroupMark size="md" flag={!!conv.channel} /> : <Avatar name={convAvatarName(conv)} id={convAvatarId(api, conv)} size="md" year={convYear(api, conv)} />}
            <span>
              <b>{!conv.group ? firstName(conv.title) : conv.title}</b>
              <em>
                <ThreadClassSub cls={api.classDay} conv={conv} other={conv.group ? undefined : personOf(api, conv.memberIds[0] ?? "")} sub={sub} where="phone" />
              </em>
            </span>
          </button>
          </span>
        }
        action={<PhoneIconAction data-ctl="CTL-P007-133" icon={Info} label="Details" onClick={onDetails} />}
      />
      <SectionBoundary surface="messages.thread" label="This conversation" code="CH-7212">
        <ThreadScroller
          api={api}
          conv={conv}
          scroller={scroller}
          className="ch-msp-scroll ch-ms-scroll"
          items={items}
          renderBubble={(it) => (
          <Bubble
            key={it.key}
            api={api}
            m={it.m}
            first={it.first}
            last={it.last}
            group={conv.group}
            picking={false}
            setPicking={() => {}}
            onEdit={() => setEditing(it.m)}
            onDelete={() => setDeleting(it.m)}
            onActions={it.m.deleted || it.m.covered ? undefined : () => (notePollHold(), setActing(it.m))}
            onReply={() => reply(it.m)}
            carrier={it.m.id === carrierId}
            onSeenBy={conv.group ? (m) => seenList.open(m, null) : undefined}
          />
          )}
          renderTyping={() => <TypingRows api={api} conv={conv} />}
        />
      </SectionBoundary>
      <>
          <ThreadDatePill scroller={scroller} />
          <ThreadJumpKey scroller={scroller} unseen={anchor.unseen} onJump={jumpToEnd} />
        </>
      <div ref={composerRef} className="ch-msp-composer">
      <Composer
        key={conv.id}
        api={api}
        conv={conv}
        editing={editing}
        onEditDone={() => setEditing(null)}
        phone
        unavailable={api.msgsError}
        initialDraft={first?.text}
        initialFiles={first?.files}
        autoSend={!!first}
        replyToId={replyToId}
        onClearReply={() => setReplyToId(null)}
        onSendingChange={(sending) => { replySendingRef.current = sending; setReplySending(sending); }}
        seed={seed}
      />
      </div>

      {acting && (
        <HoldLift
          key={acting.id}
          messageId={acting.id}
          mine={acting.mine}
          closeSignal={lift.closeSignal}
          onClosed={lift.onClosed}
          bar={<HoldReactKeys reacts={api.reactions.get(acting.id) ?? []} onPick={(key, on) => pickHold(() => api.react(acting.id, key, on))} />}
        >
          {acting.poll && <PollSheetRows hold id={acting.id} done={() => pickHold(() => undefined)} />}
          <SheetRow data-ctl="CTL-P007-134" hold icon={Reply} label="Reply" disabled={replySending} onClick={() => pickHold(() => {
            reply(acting);
            composerRef.current?.querySelector("textarea")?.focus();
          })} />
          {conv.group && !acting.mine && <SeenSheetRow hold api={api} m={acting} open={() => pickHold(() => seenList.open(acting, null))} />}
          {acting.text && <SheetRow data-ctl="CTL-P007-135" hold icon={Copy} label={acting.poll ? "Copy poll" : "Copy"} onClick={() => pickHold(() => void copy(acting))} />}
          {acting.mine && acting.text && !acting.poll && <SheetRow data-ctl="CTL-P007-136" hold icon={Pencil} label="Edit" onClick={() => pickHold(() => setEditing(acting))} />}
          {conv.group && acting.mine && <HoldSeenRow api={api} m={acting} onOpen={() => pickHold(() => seenList.open(acting, null))} />}
          {acting.mine && <hr />}
          {acting.mine && <SheetRow data-ctl="CTL-P007-137" hold icon={Trash2} label="Delete" danger onClick={() => pickHold(() => setDeleting(acting))} />}
          {safetySheets.offers(acting) && <hr />}
          {safetySheets.offers(acting) && <SheetRow data-ctl="CTL-P007-162" hold icon={Flag} label="Report…" danger onClick={() => pickHold(() => safetySheets.openReport(acting))} />}
          {safetySheets.offers(acting) && !api.safety?.isBlocked(acting.senderId) && (
            <SheetRow data-ctl="CTL-P007-163" hold icon={Ban} label={`Block ${safetySheets.senderFirst(acting)}`} danger onClick={() => pickHold(() => safetySheets.openBlock(acting.senderId))} />
          )}
          {safetySheets.offers(acting) && safetySheets.canRemove && (
            <SheetRow data-ctl="CTL-P007-164" hold icon={ShieldMinus} label="Remove message" danger onClick={() => pickHold(() => safetySheets.openRemove(acting))} />
          )}
        </HoldLift>
      )}
      <DeleteMessageModal api={api} message={deleting} onClose={() => setDeleting(null)} />
      {safetySheets.render()}
      {seenList.render(api, true)}
    </PollThreadContext.Provider>
  );
}
