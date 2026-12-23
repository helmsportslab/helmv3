'use client';

import { Plus, UserPlus } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import type { ChPracticeLoad } from '../../data/practice-home-shape';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { useIsOffline } from '../../ui/Retry';
import { useRefresh } from '../../lib/use-refresh';
import { useNow } from '../../lib/use-now';
import { rebuiltHref } from '../../shell/nav';
import { usePhoneHero } from '../../shell/phone-chrome';
import { OFFLINE_LINE } from '../../ui/Retry';
import { CALENDAR } from './event-links';
import { postRoundHref } from './player-links';
import '../../styles/home.css';

/** What Home's board draws, and in which role: the coach's and the player's share one board (RD-002, the Tile board). */
export type BoardWho = 'coach' | 'player';

/** Where each coach action goes (the same places SetupRows used): the event editor, and Roster's invite sheet. */
export const NEW_EVENT_HREF = `${CALENDAR}?new=1`;
export const inviteHref = () => rebuiltHref('/golf/dashboard/roster?invite=1');

/** A coach's New event, on an empty card: the primary button, 44 pt on the phone. */
export function NewEventButton() {
  return (
    <Button data-ctl="CTL-P002-091" variant="primary" size="md" leftIcon={Plus} href={NEW_EVENT_HREF}>
      New event
    </Button>
  );
}

/** A coach's Invite players, on an empty card, while the roster is empty. Null when Roster isn't open to this role. */
export function InvitePlayersButton() {
  const href = inviteHref();
  if (!href) return null;
  return (
    <Button data-ctl="CTL-P002-092" variant="primary" size="md" leftIcon={UserPlus} href={href}>
      Invite players
    </Button>
  );
}

/** "Start your first round": a new player's one card action, where New round goes; nothing until round entry is rebuilt. */
export function FirstRoundButton() {
  const href = postRoundHref();
  if (!href) return null;
  return (
    <Button data-ctl="CTL-P002-107" variant="primary" size="md" leftIcon={Plus} href={href}>
      Start your first round
    </Button>
  );
}

/**
 * The page's clock: frozen for the preview and the tests, otherwise the one shared minute-ticking `useNow`. `serverNow` (ms): when
 * the server built the page, the clock until the device's own takes over, so "Today" and "Now" are in the first drawing.
 */
export function useBoardNow(frozen?: string, serverNow?: number): Date | null {
  const ticking = useNow();
  return useMemo(() => (frozen ? new Date(frozen) : (ticking ?? (serverNow ? new Date(serverNow) : null))), [frozen, ticking, serverNow]);
}

/**
 * Which cards carry an empty state's action, once a page, on the first card in reading order that needs it (Empty states). The
 * phone reads Up next, Today's plan, Scoring, Recent rounds, This week; the desk has New event in its header, so no card shows it.
 * A player gets one, on the Scoring card, and only with no round posted at all: "Start your first round" (HOME-C12).
 */
export function emptyActions({
  who,
  phone,
  upNextEmpty,
  scoringEmpty,
  rosterEmpty,
  noRounds = false,
}: {
  who: BoardWho;
  phone: boolean;
  upNextEmpty: boolean;
  scoringEmpty: boolean;
  rosterEmpty: boolean;
  /** A player with no round posted, both reads answered (model.ts `noRoundsYet`). */
  noRounds?: boolean;
}): { upNext: boolean; week: boolean; scoring: boolean; rounds: boolean } {
  if (who === 'player') return { upNext: false, week: false, scoring: noRounds && scoringEmpty, rounds: false };
  const upNext = phone && upNextEmpty;
  return { upNext, week: phone && !upNext, scoring: rosterEmpty && scoringEmpty, rounds: rosterEmpty && !scoringEmpty };
}

/** "You're offline. Reconnect, then try again." with Try again: the cards keep the last data they drew (Offline). */
function OfflineBanner({ forced }: { forced: boolean }) {
  const offline = useIsOffline() || forced;
  const { refresh, refreshing } = useRefresh();
  if (!offline) return null;
  return <InlineNotice code="CH-1905" title={OFFLINE_LINE} onRetry={refresh} retrying={refreshing} />;
}

/**
 * The page around the board. The phone is the ivory sheet with the date over the greeting and the brief as one line
 * (never a card); the desk is the framed head with its pills. Banners (offline, two or more failed) sit under the head; what
 * stays above Up next (Live now, the class line, Since you looked) comes in `above`. `board` is the grid of tiles.
 */
export function BoardPage({
  who,
  phone,
  date,
  greeting,
  brief,
  pills,
  headFoot,
  banners,
  above,
  board,
  noPlan = false,
  forceOffline = false,
}: {
  who: BoardWho;
  phone: boolean;
  date: string;
  greeting: string;
  brief?: ReactNode;
  /** The desk head's pills, or the player's phone keys. */
  pills?: ReactNode;
  /** The desk head's last row (the class line sits in the head card). */
  headFoot?: ReactNode;
  banners?: ReactNode;
  above?: ReactNode;
  board: ReactNode;
  /** The practice feature is off for this team: Today's plan isn't drawn and Up next spans the first row (C-13). */
  noPlan?: boolean;
  /** The preview's `?state=offline`: the banner on loaded data. */
  forceOffline?: boolean;
}) {
  usePhoneHero(phone);
  const grid = (
    <div className={'ch-h-board' + (phone ? ' is-phone' : '') + (noPlan ? ' is-noplan' : '')} data-who={who}>
      {board}
    </div>
  );
  const notices = (
    <>
      <OfflineBanner forced={forceOffline} />
      {banners}
    </>
  );
  if (phone)
    return (
      <main className={`ch-hm ch-hm--${who} ch-hm--board`} aria-label="Home">
        <header className="ch-h-bhead">
          <span className="ch-h-bhead__date">{date}</span>
          <h1>{greeting}</h1>
          {brief}
          {who === 'player' && pills}
        </header>
        <div className="ch-hm-body ch-h-bbody">
          {notices}
          {above}
          {grid}
        </div>
      </main>
    );
  return (
    <main className="ch-h-main ch-h-main--desk ch-h-main--dash ch-h-main--board" data-canopy="">
      <header className="ch-h-head ch-h-head--card" data-canopy-head="tight">
        <span className="ch-h-head__date">{date}</span>
        <h1 className="ch-display">{greeting}</h1>
        {brief}
        {pills}
        {headFoot}
      </header>
      {notices}
      {above}
      {grid}
    </main>
  );
}

export type { ChPracticeLoad };
