'use client';

import { FAILURE_COPY } from '../../../ui/Notices';
import { Archive, ArrowRight, ChevronLeft, ChevronRight, Ellipsis, Link as LinkIcon, MessageCircleQuestion, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ChReadView } from '../../../data/coachhelm-read-view-shape';
import { BRIEF_FROM, coachBoardFor, PLAYER_HELM_HREF, readHref, type ChViewLoad, type ChViewVoice, type ReadFrom } from '../../../data/coachhelm-views-shape';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { useBackTo } from '../../../lib/back-to';
import { useChPhone } from '../../../lib/use-phone';
import { usePageKeys, type ChPageKey } from '../../../shell/command/page-keys';
import { usePageCrumbs } from '../../../shell/crumbs';
import { rebuiltHref } from '../../../shell/nav';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Button, IconButton } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';
import { PageRefreshNotice, RefreshNotice } from '../../../ui/RefreshNotice';
import { Segmented } from '../../../ui/Segmented';
import { EmptyState } from '../../../ui/States';
import { Swap } from '../../../ui/Swap';
import { useToast } from '../../../ui/Toast';
import { askAboutReadHref } from '../chat/ask-links';
import { messageCoachHref } from '../../home/player-links';
import { Head, useFocusActions } from '../parts';
import { HelmOff } from '../views/Frame';
import { LIVE_COACHHELM_WRITES, LIVE_PLAYER_WRITES, type ChCoachHelmWrites, type ChPlayerWrites } from '../writes';
import { useReadAnswers } from '../use-read-answers';
import { readBack } from './read-back';
import { CoachActions, LIVE_READ_WRITES, PlayerActions, READ_HOLD_MS, type ChReadWrites, type ReadHeld } from './actions';
import { Cause, Corrections, Measured, Moved, NextReads, Plan, ReadHead, readOrder, ReadsRail, Rounds, Scorecard, Sure, Week, Where } from './parts';

/** A read's own keys on desktop, as the shortcuts sheet lists them (B11). */
const READ_KEYS: readonly ChPageKey[] = [
  { label: 'Next read', keys: ['J'] },
  { label: 'Previous read', keys: ['K'] },
];

/**
 * One CoachHelm read, in full (7 Nov design, design/refresh/coachhelm-read/redesign): the root-cause read on a player as What, Why,
 * Next and When in the green head, the actions directly under it, then the evidence. The phone is one pushed screen with three tabs
 * (Measured, Cause, Rounds); desktop is the Deep dive with this read selected and every section open, a stepper and J and K to move
 * between the player's reads.
 *
 * A coach reads about the player by first name, against the team pool and the Tour, with the likely cause and the rung. A player reads
 * their own in the second person, against the Tour only, and only what was counted in their own shots: the shaper builds their copy
 * without the coach's fields (`data/coachhelm-read-view-shape.ts`), so nothing here hides one.
 */

type Tab = 'measured' | 'cause' | 'rounds';

/**
 * The pushed bar's title: the player's name for a coach, the read's category for a player. With no read to name (failed, gone) a
 * player's bar says "Read": the back label beside it already says CoachHelm.
 */
export const readBarTitle = (coachName: string | null, category: string | null): string => coachName ?? category ?? 'Read';

/** "Penalty strokes: 1.1 per round" as the bar and the breadcrumb say it: the claim up to its figure. */
const shortOf = (title: string): string => title.split(/[:(]/)[0]?.trim() || title;

// The page in waiting lives in its own light module, so a route's loading part can draw it without this page's writes.
export { ReadSkeleton } from './ReadSkeleton';

export function ReadPage({
  load,
  asked,
  voice,
  writes = LIVE_COACHHELM_WRITES,
  playerWrites = LIVE_PLAYER_WRITES,
  readWrites = LIVE_READ_WRITES,
  holdMs = READ_HOLD_MS,
  hrefOf,
  from,
}: {
  load: ChViewLoad<ChReadView>;
  /** The read the address names. */
  asked?: string;
  voice: ChViewVoice;
  writes?: ChCoachHelmWrites;
  playerWrites?: ChPlayerWrites;
  /** Remove focus and Re-check now: the read page's own two writes. */
  readWrites?: ChReadWrites;
  /** How long Assign and Remove focus wait behind Undo. */
  holdMs?: number;
  /** Where another of this player's reads opens. The page's own address by default; the preview passes its own. */
  hrefOf?: (insightId: string) => string;
  /** The page this read was opened from, when that is not CoachHelm's own board: Back returns there (CH-C23). */
  from?: ReadFrom;
}) {
  const phone = useChPhone();
  const router = useRouter();
  const toast = useToast();
  const coach = voice.role === 'coach' ? voice : null;
  const boardHref = coach ? coachBoardFor(coach.playerId) : PLAYER_HELM_HREF.board;
  // The brief is a coach's page, so a player's read never goes back to it.
  const origin = coach && from === BRIEF_FROM ? BRIEF_FROM : undefined;
  const back = readBack(coach?.playerId ?? null, from);
  const goBack = useBackTo(back.href);
  const fa = useFocusActions(writes);
  const answers = useReadAnswers();
  const live = load.status === 'ready' ? load.data : null;
  // A dismissal reads the page again, and the read is then on no list. Dismissed here, it stays on the page as it was, with its one
  // line and its Undo, until the coach leaves it; "no longer open" is for a read that was gone before they came.
  const [kept, setKept] = useState<ChReadView | null>(live?.read ? live : null);
  const [droppedHere, setDroppedHere] = useState<string | null>(null);
  if (live?.read && live !== kept) setKept(live);
  const keptId = kept?.read?.insight.id ?? null;
  if (keptId && fa.dismissed[keptId] && droppedHere !== keptId) setDroppedHere(keptId);
  // Undone and read again: open as any other, so if it goes later, it is gone.
  if (droppedHere && live?.read?.insight.id === droppedHere && !fa.dismissed[droppedHere]) setDroppedHere(null);
  const data = live && !live.read && kept && droppedHere === keptId && (asked ?? keptId) === keptId ? kept : live;
  const read = data?.read ?? null;
  const id = read?.insight.id ?? '';
  const short = read ? shortOf(read.insight.title) : null;
  usePageCrumbs(coach ? ['CoachHelm', coach.name, ...(short ? [short] : [])] : ['CoachHelm', ...(short ? [short] : [])]);
  const to = useCallback((insightId: string) => (hrefOf ? hrefOf(insightId) : readHref(coach ? coach.playerId : null, insightId, origin)), [hrefOf, coach, origin]);

  // A write waiting behind its Undo is this read's alone: another read never shows it.
  const [heldFor, setHeldFor] = useState<{ id: string; kind: ReadHeld }>({ id, kind: null });
  // The focus taken away on this page, by the read it was made from. Kept here, not in the row: stepping to another read sends the
  // removal at once and takes the row with it, and on the way back the row still has to know.
  const [removed, setRemoved] = useState<{ id: string; focusId: string } | null>(null);
  if (removed && live?.read?.insight.id === removed.id && live.read.todo.plan.focus?.id !== removed.focusId) {
    setRemoved(null);
    if (heldFor.id === removed.id && heldFor.kind === 'remove') setHeldFor({ id: removed.id, kind: null });
  }
  const held: ReadHeld = heldFor.id === id ? heldFor.kind : null;

  // The tab is the read's: another read opens on Measured.
  const [tab, setTab] = useState<{ id: string; tab: Tab }>({ id, tab: 'measured' });
  const shownTab: Tab = tab.id === id ? tab.tab : 'measured';

  // Where this read is among the player's reads, and the two steps (desktop: the stepper, J and K).
  const order = useMemo(() => (data ? readOrder(data) : []), [data]);
  const at = order.indexOf(id);
  const step = useCallback(
    (by: 1 | -1) => {
      const next = order[at + by];
      if (at < 0 || !next) return;
      haptic('select');
      router.replace(to(next));
    },
    [order, at, router, to],
  );
  // J and K: page letters, through the shell's one guard and desk gate (#2874); not on the phone.
  usePageKeys('this read', phone || at < 0 ? null : READ_KEYS, phone || at < 0 ? null : { j: () => step(1), k: () => step(-1) });

  const messageHref = coach ? rebuiltHref(`/golf/dashboard/messages?player=${encodeURIComponent(coach.playerId)}`, 'coach') : rebuiltHref(messageCoachHref(data?.coach?.userId ?? null), 'player');
  const askHref = read ? askAboutReadHref({ insightId: read.insight.id, title: read.insight.title, first: coach?.first }) : null;
  const dismissTarget = read && coach ? { playerId: coach.playerId, first: coach.first, ins: read.insight } : null;
  const canDismiss = !!dismissTarget && !fa.dismissed[id];
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: 'Link copied' });
    } catch {
      // The browser refused the clipboard (its setting, or a page that is not secure): said, not reported.
      haptic('error');
      toast({ tone: 'error', title: 'Couldn’t copy the link', body: 'Copy it from the address bar.', code: 'CH-3006' });
    }
  };
  const moreItems: MenuItem[] = [
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => {
        void copyLink();
      },
    },
    ...(coach && messageHref ? [{ label: `Message ${coach.first}`, icon: MessageSquare, href: messageHref }] : []),
    ...(!coach && askHref ? [{ label: 'Ask about this', icon: MessageCircleQuestion, href: askHref }] : []),
    ...(canDismiss && dismissTarget ? [{ kind: 'separator' as const }, { label: 'Dismiss read', icon: Archive, danger: true, feel: 'warning' as const, onSelect: () => void fa.dismiss.run(dismissTarget) }] : []),
  ];
  const bar = phone && (
    <PhoneTop
      back={{ label: back.label, onBack: goBack }}
      title={readBarTitle(coach ? coach.name : null, read?.insight.category ?? null)}
      titleId="ch-hr-bar-t"
      action={
        read ? (
          <Menu
            label="More for this read"
            align="end"
            items={moreItems}
            trigger={(p) => (
              <button data-ctl="CTL-P013-221" type="button" className="ch-pbar__icon" aria-label="More" {...p}>
                <Icon icon={Ellipsis} size={20} />
              </button>
            )}
          />
        ) : undefined
      }
    />
  );
  const frame = (body: ReactNode, state: string) => (
    <main className={'ch-hl ch-hv ch-hr ch-hr-page ' + (phone ? 'is-phone' : 'is-desk')} data-ch-screen="coachhelm-read" data-ch-read-state={state} data-ch-read-viewer={voice.role} aria-labelledby={phone ? 'ch-hr-bar-t' : undefined} aria-label={phone ? undefined : 'CoachHelm read'} data-canopy={phone ? undefined : ''}>
      {bar}
      {body}
    </main>
  );

  const board = (
    <Link data-ctl="CTL-P013-223" className="ch-hv-role-link" href={back.href}>
      {back.label}
    </Link>
  );
  // A desk page with no read to draw keeps its head, so its title and its way back stand in every state; the phone's bar holds both.
  const titled = (body: ReactNode) => (
    <>
      {!phone && <Head who={board} title={coach ? coach.name : 'Your reads'} tight look="home" />}
      {body}
    </>
  );

  if (load.status === 'off') return frame(titled(<HelmOff reason={load.reason} voice={voice} />), 'off');
  if (load.status !== 'ready' || !data) {
    // CH-13866: the page's one read failed. The centred danger page, with Try again first (it re-runs the server render).
    return frame(titled(<EmptyState size="page" tone="danger" code="CH-13866" title="This read didn’t load" body={FAILURE_COPY.page} />), 'failed');
  }
  if (!read) {
    return frame(
      titled(
        <>
        <div className="ch-br-empty">
        <EmptyState
        size="page"
        code="CH-13861"
        icon={Archive}
        title="This read is no longer open"
        body="It was replaced by a fresher read, cleared or dismissed after this link was made."
        action={
          <Button data-ctl="CTL-P013-222" variant="primary" rightIcon={ArrowRight} href={boardHref}>
            {coach ? `Open ${coach.first}’s reads` : 'Open your reads'}
          </Button>
        }
      />
        </div>
        {/* What is still open, so a dead link is not a dead end. */}
        <NextReads view={data} current={id} voice={voice} hrefOf={to} />
        </>,
      ),
      'gone',
    );
  }

  const pictures = data.calls.pictures;
  const mine = held === 'assign' ? 'proposed' : held === 'remove' ? null : (fa.assigned[id] ?? read.insight.assigned);
  // What this visit changed shows on the head's pill and the list at once; the stance the page loaded stays otherwise.
  const shown = coach && mine && !read.insight.assigned ? { ...read, stance: 'Assigned', stanceCls: 'done' } : read;
  const head = <ReadHead d={shown} voice={voice} pictures={pictures} area={data.rail.find((g) => g.rows.some((r) => r.id === id))?.label} />;
  const actions = coach ? (
    <CoachActions key={id} d={read} coach={coach} fa={fa} writes={readWrites} missing={data.missing} messageHref={messageHref} held={held} onHeld={(kind) => setHeldFor({ id, kind })} removed={removed?.id === id} onRemoved={(focusId) => setRemoved({ id, focusId })} holdMs={holdMs} />
  ) : (
    <PlayerActions d={read} askHref={askHref} messageHref={messageHref} coachName={data.coach?.name ?? null} coachUserId={data.coach?.userId ?? null} writes={playerWrites} />
  );
  const dossier = (
    <article className="ch-hd-dos ch-hr-dos" aria-labelledby="ch-hr-title">
      {head}
      {actions}
    </article>
  );
  const measured = <Measured d={read} voice={voice} pictures={pictures} />;
  const moved = <Moved d={read} />;
  const score = <Scorecard d={read} />;
  const cause = <Cause d={read} voice={voice} pictures={pictures} />;
  // S8: the reads beside the rounds (the trend's round-by-round cache, each hole's score) that did not load (`failed.extras`).
  const extrasFailed = data.failed.extras ?? [];
  // On a phone each tab stands alone, so the notice goes on the tab whose part is missing: the trend's chart is on Measured.
  const noteWithMeasured = phone && extrasFailed.includes('cache');
  // Two reads or more that failed are one page notice with the one Try again (ui/RefreshNotice); each card keeps its title.
  // Rounds that failed empty a counted cause's holes too: two cards of this read.
  const whereLost = data.failed.rounds && read.cause?.state === 'counted' && read.cause.holes.length === 0;
  const lost = [data.failed.rounds && 'The rounds', whereLost && 'Where it happened', data.failed.plans && 'The plan', extrasFailed.includes('cache') && 'The trend', extrasFailed.includes('holes') && 'The hole scores'].filter((x): x is string => !!x);
  const covered = [data.failed.rounds, whereLost, data.failed.plans, extrasFailed.length > 0].filter(Boolean).length > 1;
  const lostNote = covered && (
    <div className="ch-hr-lost">
      <PageRefreshNotice parts={lost} />
    </div>
  );
  const extrasNote =
    extrasFailed.length > 0 ? (
      <RefreshNotice
        code="CH-13949"
        title="Part of this read didn’t load"
        body={`${[extrasFailed.includes('cache') && 'The round-by-round trend didn’t load, so the chart is left out.', extrasFailed.includes('holes') && 'Each hole’s score didn’t load, so the holes are listed without it.'].filter(Boolean).join(' ')} Try again.`}
        covered={covered}
      />
    ) : null;
  const where = (
    <>
      {(!noteWithMeasured || extrasFailed.includes('holes')) && extrasNote}
      <Where d={read} failed={data.failed.rounds} covered={covered} />
    </>
  );
  const rounds = <Rounds d={read} failed={data.failed.rounds} covered={covered} voice={voice} />;
  const tail = (
    <>
      <Sure key={`sure:${id}`} d={read} voice={voice} pictures={pictures} />
      <Week d={read} />
      <div className="ch-hr-pair">
      <Plan d={read} voice={voice} failed={data.failed.plans} covered={covered} proposed={!!coach && mine === 'proposed' && !read.insight.assigned} removed={held === 'remove'} />
      {/* The answer is this read's alone: on a phone another read opens in the same page. */}
      <Corrections key={id} d={read} answers={answers} />
      </div>
    </>
  );
  const state = fa.dismissed[id] ? 'dismissed' : fa.here('assign', id) ? 'assigning' : held === 'remove' ? 'removed' : read.insight.stale ? 'stale' : mine ? (coach ? 'assigned' : mine === 'proposed' ? 'proposed' : 'focus') : 'open';

  if (phone) {
    const hasCause = !!read.cause || !!(read.legacy && (read.legacy.drivers.length > 0 || read.legacy.reason));
    const tabs: Array<{ value: Tab; label: string }> = [{ value: 'measured', label: 'Measured' }, ...(hasCause ? [{ value: 'cause' as const, label: coach ? 'Cause' : 'What it shows' }] : []), { value: 'rounds', label: 'Rounds' }];
    const open: Tab = tabs.some((t) => t.value === shownTab) ? shownTab : 'measured';
    return frame(
      <>
        {lostNote}
        {dossier}
        <div className="ch-hr-tabs ch-br-seg">
          <Segmented block label="Parts of this read" value={open} options={tabs} onChange={(v) => setTab({ id, tab: v })} hook="read-tab" />
        </div>
        <Swap swapKey={`${id}:${open}`}>
          <div className="ch-hr-panel" data-ch-read-panel={open}>
            {open === 'measured' && (
              <>
                {measured}
                {noteWithMeasured && extrasNote}
                {moved}
                {score}
              </>
            )}
            {open === 'cause' && (
              <>
                {cause}
                {where}
              </>
            )}
            {open === 'rounds' && rounds}
          </div>
        </Swap>
        <div className="ch-hr-tail">{tail}</div>
        <NextReads view={data} current={id} voice={voice} hrefOf={to} />
      </>,
      state,
    );
  }

  const stepper = at >= 0 && (
    <div className="ch-hr-step">
      <span className="ch-num">
        {at + 1} of {order.length}
      </span>
      <IconButton data-ctl="CTL-P013-224" icon={ChevronLeft} label="Previous read" shortcut={['K']} variant="secondary" size="sm" disabled={at === 0} onClick={() => step(-1)} />
      <IconButton data-ctl="CTL-P013-225" icon={ChevronRight} label="Next read" shortcut={['J']} variant="secondary" size="sm" disabled={at === order.length - 1} onClick={() => step(1)} />
    </div>
  );
  return frame(
    <>
      <Head who={board} title={coach ? coach.name : 'Your reads'} aside={stepper || undefined} tight look="home">
        <span className="ch-num">{coach ? coach.line : `${plural(data.counts.insights, 'read')} on your game`}</span>
      </Head>
      {lostNote}
      <div className="ch-hd">
        <ReadsRail view={data} current={id} voice={voice} hrefOf={to} said={(rid) => (fa.dismissed[rid] ? 'Dismissed' : fa.assigned[rid] || (rid === id && held === 'assign') ? 'Assigned' : null)} />
        <div className="ch-hd-main">
          {/* Read to read: the rail and the header stay still; the main column swaps (the old one fades, the new one rises 6px). */}
          <Swap swapKey={id}>
            <div className="ch-hr-stack">
              {dossier}
              {moved}
              <div className="ch-hr-pair">
                {measured}
                {score}
              </div>
              {cause}
              {where}
              {rounds}
              {tail}
            </div>
          </Swap>
        </div>
      </div>
    </>,
    state,
  );
}
