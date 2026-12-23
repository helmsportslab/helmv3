'use client';

import { Button } from '../../../../ui/Button';

import { Avatar } from '../../../../ui/Avatar';

import { CH_SECTION_ICON } from '../../../../shell/nav';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { placeScores } from '@/lib/golf/practice-scores';
import { PlayerScores, ScoresNote, StopScore, type PlayerScoring } from '../../../practice/ScoreEntry';
import { recordPracticePlanOpen } from '@/app/golf/actions/practice-plans';
import { Icon } from '../../../../ui/Icon';
import { LargeTitle } from '../../../../ui/LargeTitle';
import { Segmented } from '../../../../ui/Segmented';
import { EmptyState } from '../../../../ui/States';
import { SectionBoundary } from '../../../../ui/SectionBoundary';
import type { PlayerDrill } from '../../../../data/player-drill';
import { useChPhone } from '../../../../lib/use-phone';
import { StopDrill } from '../../../practice/DrillSheet';
import { wholeFacts } from '../../../practice/facts';
import { StopsDesk } from './StopsDesk';

export interface PlayerStop {
  time: string;
  /** Epochs for Now and Next, worked out on this phone: a plan left open stays true. */
  startsAt?: number;
  endsAt?: number;
  place: string;
  line: string;
  now?: boolean;
  next?: boolean;
  /** Whose stop it is: the whole team's, the player's group's (a station), or their own work. */
  kind?: 'team' | 'group' | 'own' | 'course' | 'break';
  /** RULES R12: the drill as the coach published it (the version's frozen card), never the bank as it is today. */
  drill?: PlayerDrill;
  /** The part of the plan it is, and its drill: a score is entered at its own stop (PRAC-C15). */
  blockId?: string;
  drillId?: string;
}
export interface PlayerPracticeData {
  context: string;
  /** When it starts: epoch ms, and the clock time in the team's zone (a player's scores open then, PRAC-C17). */
  starts?: { at: number; time: string };
  title: string;
  when: string;
  focus: string;
  /** The plan's notes, which are written for players (R20). */
  notes?: string | null;
  group: { name: string; mates: string[]; me?: string } | null;
  stops: PlayerStop[];
  documents: { label: string; href: string } | null;
  planHref: string | null;
}

/** Which stop is on now, and which is next, at this moment. */
export function stopsAt(stops: readonly PlayerStop[], at: number): PlayerStop[] {
  const nowAt = stops.findIndex((s) => s.startsAt != null && s.endsAt != null && s.startsAt <= at && at < s.endsAt);
  const nextAt = nowAt >= 0 ? nowAt + 1 : stops.findIndex((s) => s.startsAt != null && s.startsAt > at);
  return stops.map((s, i) => ({ ...s, now: i === nowAt, next: i === nextAt }));
}

/** A player's Practice page (S-PLY.practice): their own stops only, with Now and Next. A player's model never carries a Why, an Aim or another group's stops, and the sheet tab is their own copy. */
export function PlayerPractice({ data, everyone, planId = null, scores = null, scoring = null, ownWork = null }: { /** The plan's scored drills, each drawn in its own stop. */ scoring?: PlayerScoring | null; data: PlayerPracticeData; everyone: ReactNode; planId?: string | null; /** Practice F5: the player's own score entry. */ scores?: ReactNode; /** Practice F3: the player's own-work checks. */ ownWork?: ReactNode }) {
  // The one open this view records, after paint (Seen by). A preview passes no plan.
  useEffect(() => {
    if (planId) void recordPracticePlanOpen({ planId });
  }, [planId]);
  const phone = useChPhone();
  const asked = useSearchParams().get('view');
  const [tab, setTab] = useState<'mine' | 'all'>(() => (asked === 'sheet' ? 'all' : 'mine'));
  // Now and Next from the clock here, and again on a return to the app: the server's answer is only true when it was asked.
  const [clockAt, setClockAt] = useState<number | null>(null);
  useEffect(() => {
    if (!data.stops.some((s) => s.startsAt != null)) return;
    const tick = () => setClockAt(Date.now());
    const seen = () => {
      if (document.visibilityState === 'visible') tick();
    };
    tick();
    const t = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [data.stops]);
  const stops = clockAt == null ? data.stops : stopsAt(data.stops, clockAt);
  const placed = placeScores(data.stops, scoring?.drills ?? [], scoring?.results ?? [], scoring?.planId ?? '');
  return (
    <main className="ch-page ch-cpv ch-cpv-ply" data-ch="player-practice">
      <LargeTitle>Practice</LargeTitle>
      <p className="ctx">{data.context}</p>
      <section className="art">
        <header className="art-h">
          <span className="tile">
            <Icon icon={CH_SECTION_ICON.practice} size={18} />
          </span>
          <div className="hd">
            <span className="t">{data.title}</span>
            <span className="m ch-num">{wholeFacts(data.when)}</span>
          </div>
        </header>
        {data.focus && <div className="focus">{data.focus}</div>}
        {data.notes && (
          <div className="notes" data-ch="player-notes">
            <span className="t">From your coach</span>
            <p>{data.notes}</p>
          </div>
        )}
        {data.group && (
          <div className="grpl">
            <span className="avs" aria-hidden="true">
              {[...(data.group.me ? [data.group.me] : []), ...data.group.mates].slice(0, 3).map((m) => (
                <Avatar key={m} name={m} size="xs" />
              ))}
            </span>
            <span>
              <b>Group {data.group.name}</b>
              {data.group.mates.length > 0 && ` · with ${data.group.mates.join(' and ')}`}
            </span>
          </div>
        )}
      </section>
      {ownWork}
      <Segmented
        label="Whose plan"
        block
        value={tab}
        options={[
          { value: 'mine', label: 'Your practice' },
          { value: 'all', label: 'Your sheet' },
        ]}
        onChange={setTab}
      />
      {tab === 'mine' && stops.length === 0 ? (
        <EmptyState kind="first-run" title="No stops for you in this one" body="Your coach hasn’t put you in a group on this plan yet." />
      ) : tab === 'mine' ? (
        // Each view fails on its own (GAP-S-10, CH-13204): the head, the switch and Documents stay.
        <SectionBoundary surface="practice.plan.stops" label="Your stops" code="CH-13204">
          {!phone ? (
            <div className="ch-cpv-ply__cols">
              <StopsDesk stops={stops} scoring={scoring} scored={placed.at} />
            </div>
          ) : (
            <section className="art" aria-label="Your stops">
              {stops.map((s, i) => (
                <div className={'stop' + (s.kind === 'own' ? ' is-own' : '')} key={s.time + s.place} data-kind={s.kind}>
                  <span className="tm ch-num">{s.time}</span>
                  <div>
                    <div className="pl">{s.place}</div>
                    <div className="dr">{wholeFacts(s.line)}</div>
                    {s.drill && <StopDrill drill={s.drill} />}
                    {/* Whose stop it is, in a word: the team's together, or the player's own work. A group's station needs no word. */}
                    {(s.kind === 'own' || s.kind === 'team') && <span className="who">{s.kind === 'own' ? 'Your own work' : 'Everyone'}</span>}
                  </div>
                  {s.now ? <span className="now">Now</span> : s.next ? <span className="nx">Next</span> : <span />}
                  {scoring && placed.at.has(i) && <StopScore scoring={scoring} drill={placed.at.get(i)!} named={!s.drill} />}
                </div>
              ))}
              {scoring && placed.at.size > 0 && <ScoresNote opens={scoring.opens} />}
            </section>
          )}
          {scores}
          {scoring && <PlayerScores {...scoring} drills={placed.rest} />}
        </SectionBoundary>
      ) : (
        <SectionBoundary surface="practice.plan.sheet" label="Your sheet" code="CH-13204">
          {everyone}
        </SectionBoundary>
      )}
      {data.documents && (
        <section className="art is-docs">
          <a data-ctl="CTL-P013-219" className="docrow" href={data.documents.href}>
            <span className="t">In Documents</span>
            <span className="m">{data.documents.label}</span>
          </a>
          <Button data-ctl="CTL-P013-220" variant="secondary" size="sm" onClick={() => setTab('all')}>
            Open the plan
          </Button>
        </section>
      )}
    </main>
  );
}
