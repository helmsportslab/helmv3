'use client';

import type { ReactNode } from 'react';
import { CalendarPlus, MessageSquare, Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { ChRosterHelm, ChRosterPlayer } from '../../data/roster';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { Surface } from '../../ui/Surface';
import { changeTone, formatFixed, formatHcp, formatSigned, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { sgWindowLine } from '../../lib/sg-window-line';
import { rebuiltHref } from '../../shell/nav';
import { AvailabilityPanel, CoachNote, HelmPanel, insightsHref, type AvailabilityControl, type NoteSaved } from './RosterPeek';
import { RosterTrend } from './RosterTrend';
import { partRows } from './parts';
import { PlayerParts } from './RosterParts';
import { againstTeam, PlayerWork, PROFILE_ICON, SeatTitle } from './RosterPlayerCards';
import { AVAILABILITY_WORD, roundDay, rowNote, yearKeyOf, yearLineOf, type RosterClock } from './format';

/**
 * The pushed profile behind the lane's flag (06 8): centred head on the page, then cards in the order 05 S-ROSTER.profile.order gives:
 * This season, Scoring trend, Recent rounds, About, Availability, Coach's note, CoachHelm. Same data and writes as today's RosterProfile.
 */
export function RosterProfileCrh({
  p,
  notesLocked,
  statsError,
  onRetry,
  onNoteSaved,
  availability,
  helm,
  clock,
  sgVs,
  onNoteDirty,
  sgBasisUnknown = false,
  teamAvg = null,
}: {
  /** The team's season average, which theirs is read against. */
  teamAvg?: number | null;
  p: ChRosterPlayer;
  notesLocked: boolean;
  statsError: boolean;
  /** Reads the roster again (EAR-C49). */
  onRetry: () => void;
  onNoteSaved: NoteSaved;
  availability: AvailabilityControl;
  helm: ChRosterHelm;
  clock: RosterClock;
  /** The team's baseline name under SG / round ("vs Tour"). */
  sgVs: string;
  onNoteDirty: (dirty: boolean) => void;
  /** S10: the measured-rounds read failed, so the strokes gained figure's basis is unknown. */
  sgBasisUnknown?: boolean;
}) {
  const note = rowNote({ ...p, availability: 'available' }, statsError);
  const messageHref = rebuiltHref(`/golf/dashboard/messages?player=${p.id}`);
  const planHref = rebuiltHref(`/golf/dashboard/calendar?new=1&with=${p.id}`);
  const prepHref = helm.status === 'off' ? null : insightsHref(p);
  const roundsHref = rebuiltHref(`/golf/dashboard/stats?player=${p.id}&window=season&holes=all&tab=rounds`);
  const year = yearKeyOf(p.gradYear, clock);
  const line = yearLineOf(p.gradYear, clock);
  const out = p.availability !== 'available' ? AVAILABILITY_WORD[p.availability] : null;
  const facts: Array<[string, ReactNode]> = [
    ['Hometown', p.hometown ?? <NoData />],
    ['High school', p.highSchool ?? <NoData />],
    ['On GolfHelm since', p.joined ?? <NoData />],
    ['Rounds this season', statsError ? 'Didn’t load' : String(p.roundsAll ?? p.rounds)],
    ...(p.practices === null ? ([['Practices this season', 'Didn’t load']] as Array<[string, ReactNode]>) : []),
    ...(p.practices?.taken ? ([['Practices this season', `${p.practices.attended} of ${p.practices.taken}`]] as Array<[string, ReactNode]>) : []),
    ...(p.practices?.missed.length ? ([['Practices missed', p.practices.missed.join(', ')]] as Array<[string, ReactNode]>) : []),
    ...(p.jersey ? ([['Jersey', p.jersey]] as Array<[string, ReactNode]>) : []),
  ];
  const sg = p.sgPerRound;
  const vsTeam = againstTeam(p.avg, teamAvg);
  return (
    <article className="ch-rsm-prof ch-rsx-prof">
      <section className="ch-rsx-head">
        <Avatar name={p.name} id={p.id} size="xl" year={year} dim={p.status === 'inactive'} share={`avatar:${p.id}`} />
        <h2>{p.name}</h2>
        {p.hometown && <p>{p.hometown}</p>}
        {line ? (
          <span className="ch-rs-ychip" data-year={year ?? undefined}>
            <i aria-hidden="true" />
            {[line, p.status === 'inactive' ? 'Inactive' : null, out].filter(Boolean).join(' · ')}
          </span>
        ) : p.status === 'inactive' || out ? (
          <span className="ch-rs-ychip">{[p.status === 'inactive' ? 'Inactive' : null, out].filter(Boolean).join(' · ')}</span>
        ) : null}
        {(messageHref || planHref) && (
          <div className="ch-rsx-head__btns">
            {messageHref && (
              <Button data-ctl="CTL-P003-043" variant="primary" leftIcon={MessageSquare} href={messageHref}>
                Message
              </Button>
            )}
            {planHref && (
              <Button data-ctl="CTL-P003-044" leftIcon={CalendarPlus} href={planHref}>
                Plan 1:1
              </Button>
            )}
          </div>
        )}
        {/* REC-C37: the CoachHelm card is the last on this page; a coach about to sit down with the player starts here. */}
        {prepHref && (
          <Button data-ctl="CTL-P003-070" variant="ghost" leftIcon={Sparkles} href={prepHref}>
            Prep a one-on-one
          </Button>
        )}
      </section>

      <div className="ch-rsx-sec">
        <Surface variant="card" level={2} padded={false} title={<SeatTitle icon={PROFILE_ICON.season}>This season</SeatTitle>}>
          <dl className="ch-rsx-figs">
            <div>
              <dt>Scoring average</dt>
              {/* MO-11: where a roster row's average lands over the push (lib/share-morph.ts). */}
              <dd className="ch-num" data-ch-share={p.avg == null ? undefined : 'roster-avg'}>
                {formatFixed(p.avg)}
              </dd>
              {vsTeam && <dd className="ch-rsx-figs__f ch-num">{vsTeam}</dd>}
            </div>
            <div>
              <dt>Handicap</dt>
              <dd className="ch-num">{formatHcp(p.handicap)}</dd>
              {/* REC-C25: players type both handicap fields in Settings and nothing checks either, so neither reads as an official index. */}
              {p.handicap != null && <dd className="ch-rsx-figs__f">Self-reported</dd>}
            </div>
            <div>
              <dt>Strokes gained</dt>
              <dd className={'ch-num ' + (sg == null ? 'is-none' : changeTone(sg, false, 1))} data-ch-share={sg == null ? undefined : 'roster-sg'}>
                {sg == null ? <NoData /> : formatSigned(sg)}
              </dd>
              <dd className="ch-rsx-figs__f">a round</dd>
              {/* F-0005: inside "This season", the figure says its rounds: the last ten can start before the season. */}
              {sg != null && sgWindowLine(p.sgWindow) && <dd className="ch-rsx-figs__f ch-num">{sgWindowLine(p.sgWindow)}</dd>}
              {/* S10 (owner decision 2 Dec): the measured-rounds read failed, so the figure's basis is unknown. */}
              {sg != null && sgBasisUnknown && <dd className="ch-rsx-figs__f">SG basis unknown</dd>}
              <dd className="ch-rsx-figs__f">{sgVs}</dd>
            </div>
          </dl>
        </Surface>
      </div>

      <div className="ch-rsx-sec is-tight">
        {statsError ? (
          <InlineNotice code="CH-3202" title="Season stats didn’t load" body="Averages, form and recent rounds are missing until the rounds load." onRetry={onRetry} />
        ) : (
          <Surface variant="card" level={2} padded={false} title={<SeatTitle icon={PROFILE_ICON.trend}>Scoring trend</SeatTitle>} actions={p.trend.length > 0 ? <span className="ch-rsx-meta ch-num">Last {p.trend.length}</span> : undefined} footerNote={p.trend.length > 0 ? note?.text : undefined}>
            <div className="ch-rsx-chart">
              {p.trend.length === 0 ? (
                <p className="ch-rsx-none" data-ch-code="CH-3305">
                  No 18-hole rounds this season. Form appears once rounds are posted.
                </p>
              ) : p.trend.length === 1 ? (
                <p className="ch-rsx-none ch-num">One 18-hole round so far: {p.trend[0]}. The trend draws from two.</p>
              ) : (
                <RosterTrend name={p.name} scores={p.trend} dates={p.trendDates} />
              )}
            </div>
          </Surface>
        )}
      </div>

      {partRows(p) && (
        <div className="ch-rsx-sec is-tight">
          <Surface variant="card" level={2} padded={false} title={<SeatTitle icon={PROFILE_ICON.parts}>Where the strokes go</SeatTitle>}>
            <div className="ch-rsx-pad">
              <PlayerParts p={p} vs={sgVs} />
            </div>
          </Surface>
        </div>
      )}

      {p.recent.length > 0 && (
        <div className="ch-rsx-sec is-tight">
          <Surface
            variant="card"
            level={2}
            padded={false}
            title={<SeatTitle icon={PROFILE_ICON.rounds}>Recent rounds</SeatTitle>}
            actions={
              roundsHref && (p.roundsAll ?? p.rounds) > 0 ? (
                <Link data-ctl="CTL-P003-045" href={roundsHref} className="ch-rsx-link ch-num" aria-label={`All ${p.roundsAll ?? p.rounds} rounds this season`}>
                  All {p.roundsAll ?? p.rounds}
                </Link>
              ) : undefined
            }
          >
            <RecentRounds rounds={p.recent} />
          </Surface>
        </div>
      )}

      <div className="ch-rsx-sec is-tight">
        <Surface variant="card" level={2} padded={false} title={<SeatTitle icon={PROFILE_ICON.work}>Working on</SeatTitle>}>
          <div className="ch-rsx-pad">
            <PlayerWork p={p} />
          </div>
        </Surface>
      </div>

      <div className="ch-rsx-sec is-tight">
        <Surface variant="card" level={2} padded={false} title={<SeatTitle icon={PROFILE_ICON.about}>About</SeatTitle>}>
          <dl className="ch-rsx-facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Surface>
      </div>

      <div className="ch-rsx-sec is-tight ch-rsx-panel">
        <AvailabilityPanel key={`avail-${p.id}`} p={p} control={availability} block tz={clock?.tz} />
      </div>
      <div className="ch-rsx-sec is-tight ch-rsx-panel">
        <CoachNote key={p.id} p={p} locked={notesLocked} onSaved={onNoteSaved} onDirty={onNoteDirty} />
      </div>
      <div className="ch-rsx-sec is-tight ch-rsx-panel">
        <HelmPanel p={p} helm={helm} />
      </div>
    </article>
  );
}

const hrefOf = (roundId: string) => rebuiltHref(`/golf/dashboard/rounds/${roundId}`, 'coach');

/** The last rounds they posted, of any kind, each opening its round (REC-C44); a practice round says it is one (roster-07). */
export function RecentRounds({ rounds }: { rounds: ChRosterPlayer['recent'] }) {
  return (
    <ul className="ch-group" style={{ ['--ch-group-inset' as string]: '16px' }}>
      {rounds.map((r) => (
        <li key={r.id} className="ch-group__row" data-two-line="">
          <span className="ch-rsx-row__b">
            <b>
              {hrefOf(r.id) ? (
                <Link data-ctl="CTL-P003-068" href={hrefOf(r.id)!} className="ch-rsx-rnd">
                  {r.course}
                </Link>
              ) : (
                r.course
              )}
            </b>
            <span>{roundDay(r)}</span>
          </span>
          <span className="ch-rsx-well">
            <b className="ch-num">{r.score}</b>
            <span className={'ch-num' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>{formatToPar(r.toPar)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
