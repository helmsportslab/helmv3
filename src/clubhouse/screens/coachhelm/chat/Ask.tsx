'use client';

import { useQuickChatRun } from '../../../shell/quick-chat/QuickChatProvider';
import { AnimatePresence } from 'motion/react';
import { lastTurnIsGeneral, lastTurnWindow, scopeWho } from './ask-scope-window';
import { AskKnowsPanel } from './parts/KnowsPanel';
import { AllowanceMeter, PlayerOut } from './parts/Allowance';
import { ArtifactBody, ArtifactView } from './parts/Artifact';
import { askSlashCommands } from '../../../data/coachhelm-slash';
import type { AskArtifact } from './parts/artifacts';
import { ChevronDown, MessagesSquare, PanelLeftOpen, Settings2, SquarePen } from 'lucide-react';
import { Modal } from '../../../ui/Modal';
import { useSafariKeyboardFit } from '../../../shell/PhoneScreen';
import { useRouter } from 'next/navigation';
import { announceLanding } from '../../../shell/quick-chat/landing';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { stillBeingAnswered, useCoachHelmChat } from '@/hooks/coachhelm/useCoachHelmChat';
import { CHAT_ERROR_DID_NOT_FINISH, describeChatError } from '../../../data/coachhelm-chat-error';
import { titleFromQuestion, type ChAskConversation, type ChAskData, type ChAskLoad } from '../../../data/coachhelm-chat-shape';
import { EarlierMessages } from './EarlierMessages';
import { answerNeverCame, pendingApproval, type EvidenceFocus } from '../../../data/coachhelm-chat-thread';
import { useChPhone } from '../../../lib/use-phone';
import { useOnline } from '../../../lib/use-online';
import { noteSendSource } from './send-source';
import { PhoneIconAction } from '../../../ui/PhoneBar';
import { Icon } from '../../../ui/Icon';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { useToast } from '../../../ui/Toast';
import { Tooltip } from '../../../ui/Tooltip';
import { DeskTop, PhoneTop, usePhoneStackHistory, usePhoneTabsHidden } from '../../../shell/phone-chrome';
import { AskComposer, useRefuseOffline } from './Composer';
import { askDraftKey, useAskKept, useSeedOnce } from './drafts';
import { AskEvidencePanel } from './EvidencePanel';
import { conversationHref, HistoryDrawer, HistoryPanel } from './History';
import { cleanChatTitle, deleteChat, readChatTitle, renameChat, restoreChat } from '../../../data/coachhelm-chat-manage';
import { AskHomeV2 } from './Home';
import { AskHomeA } from './HomeA';
import { AskInputsFailed, AskNoRoster, AskThreadFailed, AskUnavailable } from './States';
import { useViewSwitch } from '../use-view-switch';
import { useAskBack, useAskPageAtRest } from './AskBack';
import { COACHHELM_HREF } from './SubTabs';
import { useDockHeight } from './use-dock-height';
import { AskThread } from './Thread';
import { MissCompassGate, type MissCompassGateValue } from './studio/compass-gate';
import { rateAnswer } from '@/app/golf/actions/coachhelm-feedback';
import type { RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import '../../../styles/coachhelm-ask-a.css';

import { AskLook, type ChAskLook } from './look';
import { useJoinedRun } from './joined-run';
import { useKeepChat, useOpenedChat } from './left-chats';
import { AskOfflineQueue, useOfflineQueue } from './offline-queue';
export type { ChAskLook } from './look';

/** The chat implementation: the production hook, or a stand-in for the preview and the tests (nothing goes over the network). */
export type ChAskChat = typeof useCoachHelmChat;

/** Where the screen starts, for the dev preview (and the tests): the evidence open, the phone drawer open, the panel folded away. */
export interface ChAskInitial {
  evidence?: EvidenceFocus | null;
  drawer?: boolean;
  panelOpen?: boolean;
}


/** The `useViewSwitch` value that stands for "no chat open". */
const NEW_CHAT = 'new';

/** A desktop window too narrow for the chats, the conversation and the evidence together (the `has-panel.has-evidence` grid). */
const narrowDesktop = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1440px)').matches === true;

/** The team's name beside the sub-tab strip: a label, not a switcher (the shell owns the active team). */
function TeamLabel({ name }: { name: string }) {
  return (
    <span className="ch-ask-team">
      <i aria-hidden="true" />
      {name}
    </span>
  );
}

/**
 * The frame the states without a chat share. The switch (so the Team page is one tap away) is the route's, above this view
 * (SwitchFrame, N13C-67); on a desk the team's name follows it in the top bar.
 */
function AskFrame({ team, look, children }: { team?: string; look?: ChAskLook; children: ReactNode }) {
  const phone = useChPhone();
  const back = useAskBack();
  return (
    <main className={'ch-ask is-plain' + (phone ? ' is-phone' : '') + (look === 'a' ? ' ch-ask-a' : '')} aria-label="Ask CoachHelm" data-ask-look={look} data-ch-code="CH-13820">
      {phone && <PhoneTop back={back} title="CoachHelm" />}
      {!phone && team && look !== 'a' && (
        <DeskTop>
          <TeamLabel name={team} />
        </DeskTop>
      )}
      <div className="ch-ask-plain">{children}</div>
    </main>
  );
}

/**
 * Ask CoachHelm: the chat, as the Ask sub-tab of the CoachHelm screen (docs/clubhouse/drafts/intelligence.md section 3.5;
 * the owner's chat mockups). Coach-only: the route never hands this to a player.
 *
 * `load` is what the server read (data/coachhelm-chat.ts): a roster of nobody and a context that did not load are their own
 * pages; everything else is the chat. The conversation itself runs on the production hook and route, unchanged.
 */
/** The scope line's words: who, from a name in the question, and the window only if the question gave one (QA-5: a guessed "last 30 days" contradicted answers read over the season). Never a figure, so it can't overclaim. */
export function askScope(question: string, team: string, names: readonly string[], readWindow?: string | null): string {
  const q = question.toLowerCase();
  const who = scopeWho(question, team, names);
  const rounds = q.match(/last (\d+) rounds/)?.[0];
  // The window the reads used wins over the question's words: the answer was read over that.
  const window = readWindow ?? rounds ?? (/this season|this fall|this spring/.exec(q)?.[0]) ?? (/last season|last fall/.exec(q)?.[0]) ?? (/last 30 days/.exec(q)?.[0]);
  return window ? `${who} · ${window}` : who;
}

/** `rate`: how a thumb on an answer is saved. The server action in production; the preview hands in a stand-in. */
export function Ask({ load, chat = useCoachHelmChat, initial, slashFlags, rate = rateAnswer, look }: { slashFlags?: { plans: boolean; lineup: boolean }; load: ChAskLoad; chat?: ChAskChat; initial?: ChAskInitial; rate?: RateAnswer; /** Said by every page. When it could be left out, players kept the old look while coaches moved on (17 Dec 2026). */ look: ChAskLook | undefined }) {
  if (load.status === 'noRoster') {
    return (
      <AskFrame team={load.teamName} look={look}>
        <AskNoRoster />
      </AskFrame>
    );
  }
  if (load.status === 'failed') {
    return (
      <AskFrame look={look}>
        <AskInputsFailed />
      </AskFrame>
    );
  }
  // A different conversation is a different chat: the hook reads its starting messages once.
  return <AskChat key={load.data.notFound ? 'gone' : (load.data.thread?.id ?? 'new')} data={load.data} useChatImpl={chat} initial={initial} slashFlags={slashFlags} rate={rate} look={look} />;
}

function AskChat({ data, useChatImpl, initial, slashFlags, rate, look }: { data: ChAskData; useChatImpl: ChAskChat; initial?: ChAskInitial; slashFlags?: { plans: boolean; lineup: boolean }; rate: RateAnswer; look?: ChAskLook }) {
  const phone = useChPhone();
  const router = useRouter();
  // The switch to the Team page (a player's: Board, Standing, Deep dive) is the route's, mounted once above this view in the same
  // place as on every other view (SwitchFrame, N13C-67, N13P-18). A tap there draws the next view's skeleton in place of the chat.
  const online = useOnline();
  const refuseOffline = useRefuseOffline();
  // The chat as the server read it or, back from another page, as it was left (`left-chats.ts`).
  const opened = useOpenedChat(data);
  const threadFailed = data.threadFailed && !opened.back;
  // The chats this visit started and the server's list does not hold yet. The list itself is the server's (`data.conversations`), read
  // each render: a copy taken once would never take a refreshed list, and History's Try again would leave "your chats didn't load" up.
  const [started, setStarted] = useState<ChAskConversation[]>(opened.started);
  // C2: a chat deleted on this visit leaves the list at once (back if Undo is pressed or the delete fails), and a renamed one
  // shows its new name before the server's list catches up.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [renamed, setRenamed] = useState<Readonly<Record<string, string>>>({});
  const conversations = useMemo(
    () => ({
      ...data.conversations,
      list: [...started.filter((s) => !data.conversations.list.some((c) => c.id === s.id)), ...data.conversations.list]
        .filter((c) => !removed.has(c.id))
        .map((c) => (renamed[c.id] ? { ...c, title: renamed[c.id]! } : c)),
    }),
    [data.conversations, started, removed, renamed],
  );
  const [title, setTitle] = useState<string | null>(opened.title);
  const [openId, setOpenId] = useState<string | null>(opened.id);
  // Choosing a saved chat is a page read (the thread's messages), so it is a switch too: the row takes the selected look on the
  // tap and the conversation dims until the next one lands. 'new' stands for no open chat.
  const chatSw = useViewSwitch<string>(openId ?? NEW_CHAT, (id) => (id === NEW_CHAT ? COACHHELM_HREF.ask : conversationHref(id)));
  const [gone, setGone] = useState(data.notFound && !opened.back);
  // The chats panel stays as the coach left it when they return to this page (owner rule 8): a layout choice, not a chat's own state.
  const [panelOpen, setPanelOpen] = useAskKept('askPanel', initial?.panelOpen ?? true);
  const [drawer, setDrawer] = useState(initial?.drawer ?? false);
  const [artifact, setArtifact] = useState<AskArtifact | null>(null);
  // A draft covers the phone's whole screen, so it is a step in the history: Back closes it, as in Deep dive, and never leaves Ask.
  const closeArtifact = useCallback((level: number) => level < 1 && setArtifact(null), []);
  usePhoneStackHistory(phone && artifact ? 1 : 0, closeArtifact);
  const [evidence, setEvidence] = useState<EvidenceFocus | null>(initial?.evidence ?? null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Below 1440px the chats, the conversation and the evidence do not fit side by side (the thread was about 330px at 1280): opening
  // the evidence moves the chats aside for as long as it is open, without changing the kept choice, and showing the chats closes it.
  const [chatsAside, setChatsAside] = useState(false);
  const openEvidence = (focus: EvidenceFocus | null) => {
    setChatsAside(!phone && focus !== null && narrowDesktop());
    setEvidence(focus);
  };
  // Left before its first question's chat had a name: the name is still to come, with the answer.
  const unnamed = opened.id === null ? stillBeingAnswered(opened.messages) : null;
  const lastSent = useRef(unnamed?.text ?? '');
  // A new chat's id arrives on the first response, after the send, and only this frame knows which send it is for. `epoch` moves each
  // time the coach leaves a chat for a new one; `expecting` is the epoch of the send that is waiting for its chat's id (none for a send
  // into a chat that already has one). An id that arrives for any other send is for a chat that is no longer open, and it must not move
  // the address or the title: the last choice wins. `alive` is the same for a chat left by opening another (this frame is replaced).
  const epoch = useRef(0);
  const expecting = useRef<number | null>(unnamed ? 0 : null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const player = data.role === 'player';
  /** CH-13922: a brand-new thread is in History at once, and the address names it, so a reload resumes. */
  const adopt = useCallback((id: string) => {
    if (!alive.current || expecting.current !== epoch.current) return;
    expecting.current = null;
    const name = titleFromQuestion(lastSent.current);
    setTitle((t) => t ?? name);
    // The server keeps no thread for a player: the id it answers under opens nothing, so it is not listed, not put in the address, and
    // not asked for its name.
    if (player) return;
    setOpenId(id);
    setStarted((s) => (s.some((x) => x.id === id) ? s : [{ id, title: name, updatedAt: new Date().toISOString() }, ...s]));
    window.history.replaceState(window.history.state, '', `${COACHHELM_HREF.ask}&c=${id}`);
  }, [player]);

  const run = useQuickChatRun();
  const threadId = opened.id;
  // While quick chat's own run is answering in this thread, its messages: this chat does not go looking for the same answer.
  const joins = !!run?.busy && threadId !== null && run.conversationId === threadId;
  const own = useChatImpl({
    conversationId: threadId,
    initialMessages: joins ? run.messages : opened.messages.length > 0 ? opened.messages : undefined,
    initialError: opened.error,
    kept: !player,
    // The hook calls this while it updates its own state: adopt the id after that render, not inside it.
    onConversationId: (id) => queueMicrotask(() => adopt(id)),
  });
  const chat = useJoinedRun(run, own, threadId);

  const out = data.allowance === 'out' || chat.messages.some((m) => m.parts.some((p) => p.type === 'data-allowance'));
  // It ran out on this visit, in front of the player, rather than before the page opened.
  const ranOutLive = data.allowance !== 'out';
  const pending = pendingApproval(chat.messages);
  const showHome = chat.messages.length === 0 && !gone && !threadFailed;
  // A thread that ends on a question nobody is answering (a crash, a timeout) is not an idle thread: it says the answer didn't finish and
  // offers Try again, which asks the same question again. A turn the coach stopped says so itself (the thread reads it off the turn).
  const noAnswer = !chat.busy && !chat.error && !showHome && !gone && !threadFailed && !out && answerNeverCame(chat.messages);
  const notice = chat.error ? describeChatError(chat.error) : noAnswer ? CHAT_ERROR_DID_NOT_FINISH : null;
  // A thread covers the page, so the phone tab bar steps aside; the new-chat home keeps it.
  usePhoneTabsHidden(phone && !showHome);

  // Where a question came from on screen (a start, a follow-up): the thread raises the bubble out of it (MOTION MO-3-4).
  useEffect(() => {
    const note = (e: Event) => noteSendSource(e.target);
    document.addEventListener('click', note, { capture: true });
    return () => document.removeEventListener('click', note, { capture: true });
  }, []);
  // FID-ASK-7: read once, then off the address (below), and taken once: the first send ends it.
  const [seededQuestion, consumeSeed] = useSeedOnce(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('q'));
  const send = (text: string, about?: { evidence_ref: string; key: string }, chip?: number) => {
    // A question in the new chat makes it the coach's choice: the Undo that would bring the last chat back goes.
    undoNew.current?.abort();
    undoNew.current = null;
    consumeSeed();
    lastSent.current = text;
    expecting.current = openId === null ? epoch.current : null;
    setGone(false);
    if (about) chat.send(text, { about });
    else if (chip !== undefined) chat.send(text, { chip });
    else chat.send(text);
  };
  // Option A only: a question asked offline waits in the thread and goes out when the connection is back.
  const queue = useOfflineQueue(send, online, chat.busy);
  /** False when it wasn't sent, so a card that sends through this can stay open. `chip`: a follow-up chip, by its position. */
  const ask = (text: string, options?: { chip?: number }): boolean => {
    // A card that waits does not block the next question: the server sets the card aside first (chat v3, SPEC ST-3.card-waiting).
    if (chat.busy || refuseOffline()) return false;
    send(text, undefined, options?.chip);
    return true;
  };
  // Thumbs on each answer, with the ratings the loader read back for this thread's answers.
  const ratings = useRef(opened.ratings);
  const rating = useMemo(() => {
    const saved: RateAnswer = async (input) => {
      const outcome = await rate(input);
      const { [input.messageId]: _was, ...others } = ratings.current;
      if (outcome !== 'failed') ratings.current = input.rating ? { ...others, [input.messageId]: { rating: input.rating, reason: input.reason } } : others;
      return outcome;
    };
    return { rate: saved, ratings: opened.ratings };
  }, [rate, opened.ratings]);
  // Back to this page by Back finds the chat as it is now, not as the server first read it.
  const scroller = useRef<HTMLDivElement>(null);
  const [earlier, setEarlier] = useState(opened.earlier);
  useKeepChat(() => ({ id: openId, title, ...(chat.asLeft?.() ?? { messages: chat.messages }), ratings: ratings.current, earlier, started, top: scroller.current?.scrollTop ?? null }));
  // `send`, for the composer, is the same without the gate: it already refused offline and blocked sends.

  const toast = useToast();
  // GAP-H-08: the chat a New chat left, kept for five seconds behind an Undo (CH-13925). A player has no chats list to find it in.
  const undoNew = useRef<AbortController | null>(null);
  useEffect(() => () => undoNew.current?.abort(), []);
  const newChat = () => {
    // GAP-H-08: a reply still on its way belongs to this chat, and New chat waits for it (its buttons are inert; Stop ends the reply
    // first). An id that arrives later for a chat the coach has left is still not adopted (`epoch`).
    if (chat.busy) return;
    const thread = openId ?? chat.conversationId ?? null;
    const left = !gone && chat.messages.length > 0 ? { messages: chat.messages, conversationId: thread, id: player ? null : thread, title } : null;
    const restore = chat.restore;
    undoNew.current?.abort();
    undoNew.current = null;
    epoch.current += 1;
    expecting.current = null;
    chat.newConversation();
    setOpenId(null);
    setTitle(null);
    setGone(false);
    setEvidence(null);
    setDrawer(false);
    setArtifact(null);
    window.history.replaceState(window.history.state, '', COACHHELM_HREF.ask);
    if (!left || !restore) return;
    const notice = new AbortController();
    undoNew.current = notice;
    toast({
      title: 'New chat started',
      code: 'CH-13925',
      holdMs: 5000,
      signal: notice.signal,
      action: {
        label: 'Undo',
        run: () => {
          if (undoNew.current !== notice || !alive.current) return;
          undoNew.current = null;
          epoch.current += 1;
          expecting.current = null;
          restore({ messages: left.messages, conversationId: left.conversationId });
          setOpenId(left.id);
          setTitle(left.title);
          window.history.replaceState(window.history.state, '', left.id ? conversationHref(left.id) : COACHHELM_HREF.ask);
        },
      },
    });
  };

  // C2: rename in place. The name shows at once; a refusal puts the old one back and says why (an empty or too long name).
  const renameOne = (id: string, next: string) => {
    const current = conversations.list.find((c) => c.id === id)?.title ?? '';
    const clean = cleanChatTitle(next, current);
    if (!clean) return;
    setRenamed((r) => ({ ...r, [id]: clean }));
    if (id === openId) setTitle(clean);
    manualTitle.current.add(id);
    void renameChat(id, clean).then((res) => {
      if (!alive.current) return;
      if (res.ok) return;
      setRenamed((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id)));
      if (id === openId) setTitle(current);
      toast({ title: 'That name didn’t save', body: res.message, tone: 'error', code: 'CH-13926', reported: true });
    });
  };
  // C2: delete hides first, behind an Undo (the decision page's recommendation). Deleting the open chat leaves it for a new one.
  const deleteOne = (id: string) => {
    if (id === openId) {
      if (chat.busy) return;
      undoNew.current?.abort();
      undoNew.current = null;
      epoch.current += 1;
      expecting.current = null;
      chat.newConversation();
      setOpenId(null);
      setTitle(null);
      setGone(false);
      setEvidence(null);
      setArtifact(null);
      window.history.replaceState(window.history.state, '', COACHHELM_HREF.ask);
    }
    const back = () => setRemoved((r) => {
      const next = new Set(r);
      next.delete(id);
      return next;
    });
    setRemoved((r) => new Set(r).add(id));
    void deleteChat(id).then((res) => {
      if (!alive.current) return;
      if (!res.ok) {
        back();
        toast({ title: 'That chat wasn’t deleted', body: res.message, tone: 'error', code: 'CH-13927', reported: true });
        return;
      }
      toast({
        title: 'Chat deleted',
        code: 'CH-13928',
        replace: `chat-deleted-${id}`,
        action: {
          label: 'Undo',
          run: () => {
            back();
            void restoreChat(id).then((undone) => {
              if (!alive.current || undone.ok) return;
              setRemoved((r) => new Set(r).add(id));
              toast({ title: 'That chat couldn’t be brought back', body: undone.message, tone: 'error', code: 'CH-13929', reported: true });
            });
          },
        },
      });
    });
  };
  // A new chat is named from its question at once and renamed from its first answer on the server: read that name once the
  // answer ends, unless the coach has named it themselves.
  const manualTitle = useRef<Set<string>>(new Set());
  const wasBusy = useRef(chat.busy);
  useEffect(() => {
    const ended = wasBusy.current && !chat.busy;
    wasBusy.current = chat.busy;
    const id = openId;
    if (!ended || !id || !started.some((c) => c.id === id) || manualTitle.current.has(id)) return;
    void readChatTitle(id).then((name) => {
      if (!name || !alive.current || manualTitle.current.has(id)) return;
      setStarted((list) => list.map((c) => (c.id === id ? { ...c, title: name } : c)));
      setTitle((t) => (openIdRef.current === id ? name : t));
    });
  }, [chat.busy, openId, started]);
  const openIdRef = useRef(openId);
  openIdRef.current = openId;

  // A reply that ends on its own (not a failure) needs nothing here; a thread that finished and then closed the evidence for a
  // conversation that is no longer open must not keep it.
  useEffect(() => {
    if (chat.messages.length === 0) setEvidence(null);
  }, [chat.messages.length]);

  const heading = gone ? 'Chat not found' : (title ?? 'New chat');
  const histProps = {
    // Desktop: at the foot of the rail. Phone: the settings sheet (S-ASK.settings.sheet).
    // Look A keeps it one key at the foot of the rail, so the rail is the chats; the same sheet opens from the phone's scope chip.
    footer:
      !data.knows || player || phone ? undefined : look === 'a' ? (
        <button data-ctl="CTL-P013-345" type="button" className="ch-aka-setkey" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
          <Icon icon={Settings2} size={18} />
          Chat settings
        </button>
      ) : (
        <AskKnowsPanel knows={data.knows} conversationId={openId} />
      ),
    conversations,
    openId: chatSw.shown === NEW_CHAT ? null : chatSw.shown,
    nowIso: data.nowIso,
    timezone: data.timezone,
    onNew: newChat,
    newWaits: chat.busy,
    onOpen: chatSw.go,
    onRename: player ? undefined : renameOne,
    onDelete: player ? undefined : deleteOne,
    deleteWaits: chat.busy ? openId : null,
  };

  // S-ASK.scope: what the last question is about, in the same words the question used; it changes when a question is sent.
  const lastAsked = [...chat.messages].reverse().find((m) => m.role === 'user')?.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join(' ') ?? '';
  const scopeLine = showHome ? `${player ? 'My rounds' : data.teamName} · this season` : lastTurnIsGeneral(chat.messages) ? 'Golf reference' : askScope(lastAsked, player ? 'My rounds' : data.teamName, player ? [] : (data.players ?? []).map((p) => p.name), lastTurnWindow(chat.messages));

  // FID-ASK-7: read once, then off the address, so a reload doesn't put it back over what the coach has since typed.
  useEffect(() => {
    if (!seededQuestion) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', url);
  }, [seededQuestion]);

  const composer = (variant: 'hero' | 'dock') => (
    <SectionBoundary surface="coachhelm.ask.composer" label="The message box" code="CH-13225">
      <AskComposer
        seed={seededQuestion}
        hint={player ? 'Ask about your game' : 'Ask about your team'}
        // Nothing of a player's is kept, so each question is answered on its own: "a follow-up" would promise that the last one is remembered.
        followHint={player ? 'Ask another question' : undefined}
        waiting={Boolean(pending)}
        scopeOf={(text) => (text.trim() ? askScope(text, player ? 'My rounds' : data.teamName, player ? [] : (data.players ?? []).map((p) => p.name)) : scopeLine).split(' · ')}
        slash={askSlashCommands({ player, plans: !!slashFlags?.plans, lineup: !!slashFlags?.lineup })}
        variant={variant}
        phone={phone}
        players={data.players}
        // A player asks about their own game: no roster to mention, so no Players chip and no Players group (finding 8).
        roster={!player}
        busy={chat.busy}
        // Its text comes back only where the thread offers no Try again: with one, there would be two places to ask it from (SPEC `ST-3.failed-send`).
        failed={Boolean(chat.error) && notice?.recovery !== 'retry'}
        blocked={false}
        paused={player && out ? 'Ask is paused until Monday' : undefined}
        onSend={send}
        onStop={chat.stop}
        // eslint-disable-next-line jsx-a11y/no-autofocus -- a component prop; the composer focuses itself in an effect
        autoFocus={variant === 'hero'}
        fresh={showHome}
        // The unsent text is this coach's, in this chat (the new chat is its own): it comes back when they return to the page.
        draftKey={askDraftKey(data.coachId, openId)}
      />
    </SectionBoundary>
  );

  // Out of this week's Ask: why, what still opens, and Request more. On option A's home it follows the greeting (the home fills the page,
  // so under it the card was off the screen); in a thread it is the last thing said.
  const outCard = <PlayerOut live={ranOutLive} from={data.firstName ? `${data.firstName} · ${data.teamName}` : data.teamName} />;
  const body = gone ? (
    <AskUnavailable onNew={newChat} phone={phone} />
  ) : threadFailed ? (
    <AskThreadFailed onNew={newChat} />
  ) : showHome && look === 'a' ? (
    // Option A's home: the phone's, and the desk's with the composer in the page (step 10). A player's reads only their own data.
    <AskHomeA data={data} onAsk={ask} heroComposer={phone ? undefined : composer('hero')} recent={conversations.list} onOpenChat={player ? undefined : chatSw.go} paused={player && out ? outCard : undefined} />
  ) : showHome ? (
    <AskHomeV2 data={data} phone={phone} heroComposer={composer('hero')} onAsk={ask} focus={data.focus} />
  ) : (
    <SectionBoundary surface="coachhelm.ask.thread" label="The conversation" code="CH-13225">
      {/* R8: the loader names where the newest page began when the chat has more before it (`earlier.before`). */}
      {opened.id && openId === opened.id && chat.prependEarlier && opened.earlier && (
        <EarlierMessages
          key={opened.id}
          conversationId={opened.id}
          before={earlier}
          onLoaded={(messages, next) => {
            const taken = chat.prependEarlier!(messages);
            if (taken) setEarlier(next);
            return taken;
          }}
        />
      )}
      <AskThread
        timezone={data.timezone}
        viewer={data.role === 'player' ? 'player' : 'coach'}
        team={data.teamName}
        onArtifact={setArtifact}
        messages={chat.messages}
        busy={chat.busy}
        rejoining={chat.phase === 'rejoining'}
        openAt={opened.top}
        error={notice}
        offline={!online}
        queued={look === 'a' ? queue.queued : undefined}
        phone={phone}
        players={data.players}
        onApprove={chat.approve}
        onDeny={chat.deny}
        onSend={ask}
        rating={rating}
        onStop={chat.stop}
        // Stopped or failed, on this visit or an earlier one, Try again asks the same question under its own key: an answered key replays
        // its answer, nothing is asked twice.
        onRetry={chat.retry}
        onNewChat={newChat}
        evidenceFocus={evidence}
        onOpenEvidence={openEvidence}
        // The cards' own behaviours: edit a waiting card in place, confirm several together, and open what was just saved by the
        // app's own push (never a page load), so the page it lands on still knows the row is new.
        onEditCard={chat.revise}
        onApproveAll={chat.approveAll}
        onOpenReceipt={(view, receipt, href) => {
          const made = receipt.created.find((c) => c.href) ?? receipt.created[0];
          announceLanding({ key: view.key, tool: view.tool, lands: view.proposal.lands ?? null, label: made?.label ?? view.proposal.summary, id: made?.id ?? null, subject: view.proposal.affects.find((x) => x.kind === 'player')?.id ?? null });
          router.push(href);
        }}
      />
    </SectionBoundary>
  );

  // The big box sits inside the new-chat page on desktop; everywhere else it docks at the foot.
  const docked = !(showHome && !phone) && !threadFailed;
  const evidenceOpen = evidence !== null && !showHome;
  const chatsShown = panelOpen && !(chatsAside && evidenceOpen);
  const showChats = () => {
    setPanelOpen(true);
    setChatsAside(false);
    if (evidenceOpen && narrowDesktop()) setEvidence(null);
  };
  // ASK-2, ASK-P-01: on Safari the keyboard covers the page without moving it, and --keyboard-height is the app's. The shell's
  // bar and the box follow what's visible together, so the heading stays under the bar and the dock sits on the keys.
  const askRoot = useRef<HTMLElement>(null);
  useSafariKeyboardFit(askRoot, phone, 'shell');
  useAskPageAtRest(askRoot);
  const dock = useDockHeight();
  const back = useAskBack();
  const artifactView = artifact && <ArtifactView key={artifact.id} artifact={artifact} phone={phone} body={(b) => <ArtifactBody body={b} />} onPublish={(title) => { if (phone) setArtifact(null); ask(`Publish “${title}” for the team.`); }} onClose={() => setArtifact(null)} />;
  // The phone sheet's subject, kept after it closes so its exit still has the content it showed.
  const [sheetEvidence, setSheetEvidence] = useState<EvidenceFocus | null>(null);
  if (phone && evidenceOpen && evidence !== sheetEvidence) setSheetEvidence(evidence);
  // The Miss Compass (coach only): on here, and its "Ask about these shots" sends through the same gate as a starter.
  const compass: MissCompassGateValue = {
    on: !player,
    askAbout: (text, about) => {
      if (chat.busy || refuseOffline()) return false;
      send(text, about);
      return true;
    },
  };

  return (
    <MissCompassGate.Provider value={compass}>
    <AskLook.Provider value={look}>
    <AskOfflineQueue.Provider value={look === 'a' ? queue.hold : undefined}>
    <main ref={askRoot} data-fw-keyboard-aware="" className={'ch-ask ch-ak-root' + (phone ? ' is-phone' : '') + (showHome ? ' is-home' : '') + (look === 'a' ? ' ch-ask-a' : '')} aria-label="Ask CoachHelm" aria-busy={chatSw.pending || undefined} data-switch={chatSw.pending ? 'chat' : undefined} data-ch-busy={chatSw.busy} data-ask-look={look} data-ch-code="CH-13820">
      {phone && (
        <>
          <PhoneTop
            back={back}
            lead={look !== 'a'}
            title={
              look === 'a' ? (
                <span className="ch-ask-ph__title">{showHome && !gone ? 'CoachHelm' : heading}</span>
              ) : (
                <>
                  {/* A player's Ask keeps no history until HM3 (02 §AK10a), so there is no Chats list to open, as on desktop. */}
                  {!player && (
                    <Tooltip>
                      <button data-ctl="CTL-P013-012" type="button" className="ch-pbar__icon" aria-label="Chats" onClick={() => setDrawer(true)}>
                        <Icon icon={MessagesSquare} size={20} />
                      </button>
                    </Tooltip>
                  )}
                  <span className="ch-ask-ph__title">{showHome && !gone ? 'CoachHelm' : heading}</span>
                </>
              )
            }
            action={
              look === 'a' ? (
                // Look A: the design's right capsule, Chats and New chat as two slices of one pill (the left capsule, the
                // menu and the brass wheel, is the shell's own tab-root bar). Chat settings lives in the thread's menu.
                <span className="ch-aka-pill">
                  {!player && (
                    <button data-ctl="CTL-P013-333" type="button" className="ch-pbar__icon" aria-label="Chats" onClick={() => setDrawer(true)}>
                      <Icon icon={MessagesSquare} size={20} />
                    </button>
                  )}
                  <button data-ctl="CTL-P013-014" type="button" className="ch-pbar__icon" aria-label="New chat" aria-disabled={chat.busy || undefined} onClick={() => !chat.busy && newChat()}>
                    <Icon icon={SquarePen} size={20} />
                  </button>
                </span>
              ) : (
                <>
                  {data.knows && !player && <PhoneIconAction data-ctl="CTL-P013-013" icon={Settings2} label="Chat settings" onClick={() => setSettingsOpen(true)} />}
                  <PhoneIconAction data-ctl="CTL-P013-334" icon={SquarePen} label="New chat" disabled={chat.busy} onClick={newChat} />
                </>
              )
            }
          />
          <h1 className="ch-sr-only">Ask CoachHelm</h1>
        </>
      )}
      {data.knows && !player && (phone || look === 'a') && (
        <Modal open={settingsOpen} title="Chat settings" detent={0.62} className="ch-ak-settings" onClose={() => setSettingsOpen(false)}>
          <AskKnowsPanel knows={data.knows} conversationId={openId} />
        </Modal>
      )}
      {/* Desktop keeps the meter beside the switch in a thread, and the team's name after it, in the top bar where the route's
          switch is (SwitchFrame). On the phone the meter sat off screen in the tab row and its height opened an empty band above
          and below the tabs; the phone shows it on Ask's home only. */}
      {!phone && (
        <DeskTop>
          {player && data.allowance && !showHome && look !== 'a' && <AllowanceMeter bucket={data.allowance} />}
          {/* Look A leaves the team to the sidebar and the line under the box: in the top bar the label ran into the search field. */}
          {look !== 'a' && <TeamLabel name={data.teamName} />}
        </DeskTop>
      )}
      {/* A player's Ask keeps no chats list (HM3), so on a desk its body has no chats column (`is-solo`). The coach's first
          column, with nothing in it, held a player's whole conversation in 280px (owner's preview, 11 Nov 2026). */}
      <div className={'ch-ask-body' + (!phone && player ? ' is-solo' : '') + (!phone && !player && chatsShown ? ' has-panel' : '') + (!phone && evidenceOpen ? ' has-evidence' : '')}>
        {!phone && !player && (
          <SectionBoundary surface="coachhelm.ask.history" label="Your chats" code="CH-13225">
            <HistoryPanel {...histProps} heading={look === 'a' ? 'Chats' : 'CoachHelm'} open={chatsShown} onHide={() => setPanelOpen(false)} />
          </SectionBoundary>
        )}
        <section className="ch-ask-main" aria-label="Conversation">
          {!phone && (
            <header className="ch-ask-head">
              {/* A player has no chats to show, and New chat is their only way out of a thread, as on the phone. */}
              {(player || !chatsShown) && (
                <>
                  {!player && (
                    <Tooltip>
                      <button data-ctl="CTL-P013-015" type="button" className="ch-ask-head__btn" aria-label="Show chats" onClick={showChats}>
                        <Icon icon={PanelLeftOpen} size={19} />
                      </button>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <button data-ctl="CTL-P013-016" type="button" className="ch-ask-head__btn is-accent" aria-label="New chat" aria-disabled={chat.busy || undefined} onClick={newChat}>
                      <Icon icon={SquarePen} size={19} />
                    </button>
                  </Tooltip>
                </>
              )}
              <h1 className="ch-ask-head__t">{heading}</h1>
              {/* Look A keeps the week's word in the page's own head: in the top bar its card ran under the search field. */}
              {look === 'a' && player && data.allowance && !showHome && <AllowanceMeter bucket={data.allowance} />}
            </header>
          )}
          {phone && showHome && !gone && (
            // The new chat says what the first answer will read. In a thread every answer names its own subject on its leaf.
            <div className="ch-ak-islhost is-home">
              {look === 'a' && data.knows && !player ? (
                // Look A: the chip is the way into Chat settings (the design's chevron), since the bar has no sliders key.
                <button data-ctl="CTL-P013-335" type="button" className="ch-ak-scope is-key" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
                  <span>
                    Reading <b>{scopeLine}</b>
                  </span>
                  <span className="ch-sr-only">. Chat settings</span>
                  <Icon icon={ChevronDown} size={14} />
                </button>
              ) : (
                <p className="ch-ak-scope">
                  Reading <b>{scopeLine}</b>
                </p>
              )}
            </div>
          )}
          <div ref={scroller} className={'ch-ask-scroll' + (showHome ? ' is-home' : !gone && !threadFailed ? ' is-thread' : '')}>
            {body}
            {player && out && !(look === 'a' && showHome) && outCard}
            {/* On the new chat the line follows the question box in the page, so it is always a gap under it. Pinned under the
                scrolling page, it sat on the box's edge, and a short window ran the box beneath it (G7, preview grading 12 Nov). */}
            {showHome && !phone && <p className="ch-ask-foot is-home">CoachHelm reads {data.teamName} data only. Check the numbers before you act on them.</p>}
          </div>
          {docked && (
            <div ref={dock} className="ch-ask-dock">
              {composer('dock')}
              {!phone && (
                <p className="ch-ask-foot">CoachHelm reads {data.teamName} data only. Check the numbers before you act on them.</p>
              )}
            </div>
          )}
        </section>
        {artifact && !phone && artifactView}
        {!phone && evidenceOpen && evidence && (
          <div className="ch-ask-ev">
            <AskEvidencePanel focus={evidence} messages={chat.messages} phone={false} onClose={() => setEvidence(null)} />
          </div>
        )}
      </div>
      {/* Only keeps the pane mounted for its exit: ArtifactView honours prefers-reduced-motion itself. */}
      <AnimatePresence>{artifact && phone && artifactView}</AnimatePresence>
      {phone && (
        <>
          {!player && <HistoryDrawer {...histProps} open={drawer} onClose={() => setDrawer(false)} />}
          {/* On the phone the evidence panel is its own sheet (EvidencePanel, CH-13851); wrapping it in a second Modal here
              stacked an empty Evidence sheet in front of the real one. */}
          {/* Kept mounted after its first opening, so it slides out when closed rather than vanishing (audit A-18). */}
          {sheetEvidence && <AskEvidencePanel open={evidenceOpen} focus={sheetEvidence} messages={chat.messages} phone onClose={() => setEvidence(null)} />}
        </>
      )}
    </main>
    </AskOfflineQueue.Provider>
    </AskLook.Provider>
    </MissCompassGate.Provider>
  );
}
