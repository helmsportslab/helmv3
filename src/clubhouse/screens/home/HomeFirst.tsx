'use client';

import type { ChHomeFirst } from '../../data/home-first';
import { useChPhone } from '../../lib/use-phone';
import { Skeleton } from '../../ui/States';
import { BoardPage, useBoardNow } from './HomeBoard';
import { HomeActions } from './HomeActions';
import { PlanSkel, QueueSkel, RoundsSkel, ScoringSkel, UpNextSkel, WeekSkel } from './HomeSkeleton';
import { PlayerPills } from './PlayerPills';
import { UpNextSlot } from './UpNextSlot';
import { WeekTile } from './WeekTile';

/**
 * Home while its rounds are still being read (HOME-C2): the real date, greeting, actions, Up next and This week, on the board's own
 * grid, with the other cards in waiting. The loaded board takes its place, card for card. It records nothing: what this device has
 * seen, the day's rollover and Since you looked all belong to the loaded page. A card whose own read failed waits here too; the
 * loaded page says so once it knows how many did.
 */
export function HomeFirst({ first, who, at }: { first: ChHomeFirst; who: 'coach' | 'player'; /** When the server built the page (ms). */ at: number }) {
  const phone = useChPhone();
  const now = useBoardNow(undefined, at);
  const player = who === 'player';
  const card = { phone, player };
  const e = first.next ?? first.after;
  const upReady = !first.week.error && !!e;
  return (
    <BoardPage
      who={who}
      phone={phone}
      date={first.todayLabel}
      greeting={first.greeting}
      // The coach's sentence sums up the rounds: two lines are held for it.
      brief={
        player ? null : (
          <div className={phone ? 'ch-h-bhead__brief' : 'ch-h-head__sub'} aria-hidden="true">
            <Skeleton width="90%" height={14} />
            <Skeleton width="60%" height={14} />
          </div>
        )
      }
      pills={player ? <PlayerPills phone={phone} coachUserId={first.messageTo} /> : phone ? null : <HomeActions teamChatId={first.messageTo} />}
      board={
        <>
          {upReady ? <UpNextSlot who={who} e={e} now={now} serverNow={at} fail={false} /> : <UpNextSkel {...card} />}
          {phone && !player && (
            <div data-slot="acts">
              <HomeActions teamChatId={first.messageTo} phone />
            </div>
          )}
          <PlanSkel phone={phone} />
          <ScoringSkel {...card} />
          <RoundsSkel {...card} />
          {first.week.error ? <WeekSkel {...card} /> : <WeekTile days={first.week.days} note={first.weekNote} agenda={first.week.agenda} fail={false} desk={!phone} who={who} />}
          <QueueSkel {...card} />
        </>
      }
    />
  );
}
