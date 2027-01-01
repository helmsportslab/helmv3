'use client';

import { ChevronRight, CloudRain, Flag, Pause, Trophy, User, Users, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode, useTransition } from 'react';
import { enterTournamentScore, linkTournamentRound, publishTournamentLineup, setTournamentRoundStatus, type TourScoreNow } from '@/app/golf/actions/tournaments';
import { formatClock } from '../../lib/dates';
import { useLocalDraft } from '../../lib/use-local-draft';
import { haptic } from '../../lib/haptics';
import { useAction } from '../../lib/use-action';
import { useRefresh } from '../../lib/use-refresh';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ConfirmAction } from '../../ui/ConfirmAction';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { TrustChip, type TrustState } from '../../ui/TrustChip';
import { formatToPar, plural, tourDay } from './format';
import { HoleSheet, type SheetHole } from './HoleSheet';
import { stillOut } from './live-model';
import { ReasonSheet, SwapSheet } from './round-actions';
import { hasTeamScore } from './scoring';
import { changedScore, emptyForm, fillNines, formOf, STATUS_OPTIONS, STATUS_WORDS, unusualTotal, validateScore, type NineKey, type NinesFill, type ScoreErrors, type ScoreForm } from './score-entry';
import { ToPar, TourCard, TourChip, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, useTourPhone } from './parts';
import { TourBars } from './TourBars';
import { HolesSoFar } from './DeskWidgets';
import { countEdge, holesLeft } from './season-model';
import { useSheet } from './use-sheet';
import { useTourPaths } from './paths';
import type { ChTourCount, ChTourLivePlayer, ChTourLiveSnapshot, ChTourRoundStatus, ChTourScoreSheet, LiveRoundProps } from './types';
import { useChangedWash } from './use-changed-wash';
import { RankChip } from '../qualifiers/RankChip';
import { useMoverGlide, useRankMovers } from '../qualifiers/rank-slide';
import { LiveStamp, useLiveRefresh } from './live-refresh';
import '../../styles/tournaments-live.css';
import { Input } from '../../ui/Input';
import { DraftKept, DraftOffer } from '../../ui/DraftOffer';

const TITLE_ID = 'ch-tour-live-title';

const COUNT_WORDS: Record<ChTourCount, string> = { counted: 'Counting', dropped: 'Not counting', tie: 'Tied for the last counting score', individual: 'Individual', none: '' };
const STATE_OF: Record<ChTourRoundStatus, TrustState> = { upcoming: 'upcoming', live: 'live', suspended: 'suspended', final: 'final', official: 'official' };

/**
 * The live round (plan 4.33, 5L): the counting line, a lane per player (thru, to par, whether the score counts), the
 * field, and the keys a coach needs on the day: Enter score for any lane, and Start, Suspend, Resume and Finish for the
 * round. Coach only. Scores come from the entered and linked totals and from the holes a linked GolfHelm round has
 * scored so far, and the team line is the scoring engine's (`live-model.ts`), never worked out here. Values change in
 * place with the changed-wash (D-100). The screen re-reads every 30 seconds while the round is in play; the hole map,
 * moments and presence need the hole feed (held file 6) and are not drawn.
 */
export function LiveRound({ data, load, phone: forced }: LiveRoundProps) {
  const phone = useTourPhone(forced);
  // A round picked in the switch fades in as it takes the last one's place; the first one is still.
  const [shown, setShown] = useState({ round: data.round.roundEventId, turned: false });
  if (shown.round !== data.round.roundEventId) setShown({ round: data.round.roundEventId, turned: true });
  return tourGate(load, {
    loading: () => (
      <TourLoading view="live" phone={phone} title={`Round ${data.round.number}`} className="ch-tour-live">
        <TourBars view="live" phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="live" phone={phone} id={TITLE_ID} eyebrow={data.event.name} title={`Round ${data.round.number}`} className="ch-tour-live" />,
    // Keyed on the round: R1 to R2 is navigation, a new page, so no lane or count washes as if a score had moved it (MO-14).
    ready: () => <LivePage key={data.round.roundEventId} data={data} phone={phone} turned={shown.turned} />,
  });
}

function LivePage({ data, phone, turned }: { data: ChTourLiveSnapshot; phone: boolean; turned: boolean }) {
  const paths = useTourPaths();
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  const e = data.event;
  const r = data.round;
  // The round the switch shows, kept here so a press answers at once; it follows the page's round when the page lands (the
  // address changes only its query, so the route has no loading state of its own to stand in for the wait).
  const [seenRound, setSeenRound] = useState(r.number);
  const [pickedRound, setPickedRound] = useState(r.number);
  if (seenRound !== r.number) {
    setSeenRound(r.number);
    setPickedRound(r.number);
  }
  // Until the picked round lands, what is on screen is the last one: it dims and takes no press, so nothing is saved to it.
  const [turning, startTurn] = useTransition();
  const playing = r.status === 'live' || r.status === 'suspended';
  const behind = useLiveRefresh(playing, data.now);
  const score = useSheet<ChTourLivePlayer>();
  const byHole = useSheet<ChTourLivePlayer>();
  // The course's holes for this round's length: hole-by-hole scoring needs each hole's par, so it is offered only with them.
  const courseHoles = data.course.holes.filter((h) => h.n <= e.format.holes);
  // A final or official round is closed: its scores change only after "Reopen round" (T4, T5).
  const open = r.status !== 'final' && r.status !== 'official';
  const canHole = courseHoles.length === e.format.holes && open;
  const reason = useSheet<'reopen' | 'cancel'>();
  const swap = useSheet<true>();
  const sheetHoles = (l: ChTourLivePlayer): SheetHole[] => courseHoles.map((h) => ({ n: h.n, par: h.par, strokes: l.holes.find((x) => x.n === h.n)?.strokes ?? null }));
  const [finishing, setFinishing] = useState(false);
  const [starting, setStarting] = useState(false);
  // Going live locks the lineup but doesn't send it: a start with one players can't see asks to publish it too.
  const lineupHidden = e.lineup.publishedAt == null || !!e.lineup.unpublished;
  const player = (id: string) => data.players.find((p) => p.id === id);
  const lineup = data.lanes.filter((l) => l.role === 'lineup');
  const individuals = data.lanes.filter((l) => l.role === 'individual');
  const course = data.course.name;
  // An individual event has no team score, so no team line and no lineup: its players are the individuals.
  const solo = e.format.kind === 'individual';
  // Nobody in the round yet: the empty state says so once and offers the lineup; going live has no one to score.
  const nobody = data.lanes.length === 0;

  const status = useAction<[ 'live' | 'suspended_weather' | 'suspended_other' | 'final' | 'cancelled', string?, boolean?], unknown>(
    'tournaments.roundStatus',
    async (to, why, publish) => {
      if (publish) {
        const out = await publishTournamentLineup(e.id);
        if (!out.success) return out;
      }
      const res = await setTournamentRoundStatus(r.roundEventId, to, why ?? null);
      if (res.success) {
        reason.hide();
        setStarting(false);
        router.refresh();
      } else if (publish) {
        // Half done: players have the lineup now, so the page has to show it as out.
        setStarting(false);
        router.refresh();
        return { ...res, error: `The lineup is published, but the round didn’t start. ${res.error}` };
      }
      return res;
    },
    (to) => ({
      done:
        to === 'cancelled'
          ? `Round ${r.number} is cancelled and doesn’t count`
          : to === 'live'
            ? r.status === 'upcoming'
              ? `Round ${r.number} is live`
              : r.status === 'final' || r.status === 'official'
                ? `Round ${r.number} is reopened`
                : `Round ${r.number} is back on`
            : to === 'final'
              ? `Round ${r.number} is final`
              : `Round ${r.number} is suspended`,
      failed: to === 'cancelled' ? 'Couldn’t cancel the round' : to === 'final' ? 'Couldn’t finish the round' : to === 'live' ? (r.status === 'final' || r.status === 'official' ? 'Couldn’t reopen the round' : 'Couldn’t start the round') : 'Couldn’t suspend the round',
      hint: 'Nothing was changed. Try again.',
      code: 'CH-16071',
      about: `round status ${r.roundEventId}`,
    }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );

  const primary =
    r.status === 'upcoming' ? (
      nobody ? null : (
        <Button data-ctl="CTL-P016-073" variant="primary" busy={status.pending} onClick={() => (lineupHidden ? setStarting(true) : void status.run('live'))}>
          Go live
        </Button>
      )
    ) : r.status === 'live' ? (
      <Button data-ctl="CTL-P016-074" variant="primary" leftIcon={Flag} busy={status.pending} onClick={() => setFinishing(true)}>
        Finish round
      </Button>
    ) : r.status === 'suspended' ? (
      <Button data-ctl="CTL-P016-075" variant="primary" busy={status.pending} onClick={() => void status.run('live')}>
        Resume play
      </Button>
    ) : null;

  // G16: on a phone the keys sit in one row, Suspend play quiet beside the one primary, not two full-width keys stacked.
  const keys = (
    <>
      {r.status === 'live' && (
        <Menu
          label="Suspend play"
          items={[
            { label: 'Suspend for weather', icon: CloudRain, onSelect: () => void status.run('suspended_weather') },
            { label: 'Suspend, another reason', icon: Pause, onSelect: () => void status.run('suspended_other') },
            { label: 'Cancel round (doesn’t count)', icon: XCircle, onSelect: () => reason.show('cancel') },
          ]}
          trigger={(p) => (
            <Button data-ctl="CTL-P016-076" variant={phone ? 'ghost' : 'secondary'} menu={p} disabled={status.pending}>
              Suspend play
            </Button>
          )}
        />
      )}
      {r.status === 'suspended' && (
        <Button data-ctl="CTL-P016-141" variant={phone ? 'ghost' : 'secondary'} disabled={status.pending} onClick={() => reason.show('cancel')}>
          Cancel round
        </Button>
      )}
      {r.status === 'upcoming' && e.lineup.status === 'locked' && lineup.length > 0 && (
        <Button data-ctl="CTL-P016-142" variant={phone ? 'ghost' : 'secondary'} onClick={() => swap.show(true)}>
          Swap player
        </Button>
      )}
      {!open && (
        <Button data-ctl="CTL-P016-143" variant={phone ? 'ghost' : 'secondary'} disabled={status.pending} onClick={() => reason.show('reopen')}>
          Reopen round
        </Button>
      )}
      {!open && (
        <Button data-ctl="CTL-P016-077" variant="secondary" href={paths.desk(e.id)}>
          Open the event
        </Button>
      )}
      {primary}
    </>
  );
  const actions = (
    <div className={phone ? 'ch-tour-live-acts' : 'ch-tour-live-keys'} inert={turning}>
      {keys}
    </div>
  );

  return (
    <TourMain view="live" phone={phone} labelledBy={TITLE_ID} className="ch-tour-live">
      <TourPhoneTop phone={phone} title={`Round ${r.number}`} back={{ label: e.short, href: paths.desk(e.id) }} />
      <TourHead
        tightAlways
        id={TITLE_ID}
        phone={phone}
        crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-078" href={paths.desk(e.id)}>{e.name}</TourCrumb>}
        eyebrow={e.name}
        title={`Round ${r.number}`}
        line={[course, tourDay(r.date, { weekday: 'short', month: 'short', day: 'numeric' }), r.cancelled ? 'Doesn’t count' : null].filter(Boolean).join(' · ')}
        meta={
          <div className="ch-tour-live-meta">
            {/* A cancelled round is over, but it is no result: never "Final". */}
            {r.cancelled ? <TourChip tone="warn">Cancelled</TourChip> : <TrustChip state={STATE_OF[r.status]} />}
            <LiveStamp readAt={data.now} timezone={data.timezone} playing={playing} behind={behind} />
          </div>
        }
        actions={actions}
      />
      {e.rounds.length > 1 && (
        <div className="ch-tour-live-rounds ch-br-seg">
          <Segmented
            label="Round"
            size={phone ? 'sm' : 'md'}
            block={phone}
            value={String(pickedRound)}
            onChange={(v) => {
              setPickedRound(Number(v));
              startTurn(() => router.push(paths.live(e.id, Number(v))));
            }}
            options={e.rounds.map((x) => ({ value: String(x.number), label: `R${x.number}` }))}
          />
        </div>
      )}
      {data.errors.holes && <InlineNotice code="CH-16271" title="Some live scores didn’t load" body="Entered totals are unaffected. Holes from GolfHelm rounds are left out for now." onRetry={refresh} retrying={refreshing} />}
      {!nobody && !solo && (
        // GAP-S-10: each part of the live round is its own section, so one that crashes leaves the lanes and scoring working.
        <SectionBoundary surface="tournaments.live.team" label="The team line" code="CH-16294">
          <TeamLine data={data} />
        </SectionBoundary>
      )}
      {nobody ? (
        <div className="ch-br-empty"><EmptyState size="page" kind="first-run" code="CH-16370" title="Nobody is in this round yet" body="Set the lineup, then the lanes show here as scores come in." action={<Button data-ctl="CTL-P016-079" href={paths.lineup(e.id)}>Open the lineup</Button>} /></div>
      ) : (
        <div className="ch-tour-live-body ch-tour-cols is-two is-table" data-turned={turned || undefined} aria-busy={turning || undefined} inert={turning}>
          <div className="ch-tour-col">
          {!solo && (
            <TourCard id="ch-tour-live-lineup" icon={Users} rank="rim" title="Lineup" count={hasTeamScore(e.format) ? `${e.format.counting} of ${e.format.players} count` : undefined}>
              <SectionBoundary surface="tournaments.live.lineup" label="The lineup" code="CH-16294">
                <Lanes lanes={lineup} nameOf={(id) => player(id)?.name ?? 'Player'} phone={phone} onEnter={score.show} onHoles={canHole ? byHole.show : undefined} editable={open} holes={e.format.holes} />
              </SectionBoundary>
            </TourCard>
          )}
          {individuals.length > 0 && (
            <TourCard id="ch-tour-live-ind" icon={User} title={solo ? 'Players' : 'Individuals'} note={solo ? 'Everyone plays for themselves; there is no team score' : 'Play for themselves; never count toward the team'}>
              <SectionBoundary surface="tournaments.live.individuals" label="The individuals" code="CH-16294">
                <Lanes lanes={individuals} nameOf={(id) => player(id)?.name ?? 'Player'} phone={phone} onEnter={score.show} onHoles={canHole ? byHole.show : undefined} editable={open} holes={e.format.holes} />
              </SectionBoundary>
            </TourCard>
          )}
          </div>
          <div className="ch-tour-col">
            <SectionBoundary surface="tournaments.live.field" label="The field" code="CH-16294">
              <Field data={data} />
              {!solo && <HolesSoFar lanes={data.lanes} />}
            </SectionBoundary>
          </div>
        </div>
      )}
      <ReasonSheet
        key={`reason-${reason.key}`}
        open={reason.open}
        onClose={reason.hide}
        busy={status.pending}
        title={reason.value === 'cancel' ? `Cancel round ${r.number}` : `Reopen round ${r.number}`}
        description={
          reason.value === 'cancel'
            ? 'The round won’t count toward the team score or the event, and the results can be made official without it. Scores already entered stay as a record.'
            : 'Its scores can change again until you finish it. If the results were official, they stop being official. The reason is kept with the results.'
        }
        confirm={reason.value === 'cancel' ? 'Cancel round' : 'Reopen round'}
        onConfirm={(why) => void status.run(reason.value === 'cancel' ? 'cancelled' : 'live', why)}
      />
      {swap.value && (
        <SwapSheet
          key={`swap-${swap.key}`}
          open={swap.open}
          onClose={swap.hide}
          roundEventId={r.roundEventId}
          roundNumber={r.number}
          lineup={lineup.map((l) => l.playerId)}
          candidates={swapCandidates(data)}
          nameOf={(id) => player(id)?.name ?? 'Player'}
        />
      )}
      {byHole.value && (
        <HoleSheet
          key={`holes-${byHole.key}`}
          open={byHole.open}
          onClose={byHole.hide}
          name={player(byHole.value.playerId)?.name ?? 'Player'}
          roundEventId={r.roundEventId}
          playerId={byHole.value.playerId}
          date={r.date}
          holes={sheetHoles(byHole.value)}
          roundLabel={`round ${r.number}`}
        />
      )}
      <ScoreSheet
        key={`score-${score.key}`}
        data={data}
        open={score.open}
        lane={score.value}
        name={score.value ? (player(score.value.playerId)?.name ?? 'Player') : ''}
        onClose={score.hide}
        // A phone's lane has one way in, its score; scoring by hole is offered from there (G16).
        onHoles={
          phone && canHole && score.value
            ? () => {
                byHole.show(score.value!);
                score.hide();
              }
            : undefined
        }
      />
      <ConfirmAction
        open={starting}
        onClose={() => setStarting(false)}
        title={`Publish the lineup and start round ${r.number}?`}
        body={
          e.lineup.publishedAt == null
            ? 'Players can’t see this lineup yet. They’ll be told now, and it locks when the round starts.'
            : 'Players can’t see your latest lineup changes yet. They’ll be told now, and it locks when the round starts.'
        }
        confirm="Publish and start"
        destructive={false}
        busy={status.pending}
        onConfirm={() => void status.run('live', undefined, true)}
      />
      <Modal
        head="large"
        code="CH-16570"
        open={finishing}
        onClose={() => setFinishing(false)}
        width={440}
        icon={Flag}
        title={`Finish round ${r.number}?`}
        description={finishWords(
          stillOut(data.lanes, e, r.number).map((l) => `${player(l.playerId)?.name ?? 'A player'} (${l.thru ? `thru ${l.thru}` : 'no score yet'})`),
        )}
        footer={
          <>
            <Button data-ctl="CTL-P016-080" variant="ghost" onClick={() => setFinishing(false)}>
              Keep playing
            </Button>
            <Button data-ctl="CTL-P016-081"
              variant="primary"
              busy={status.pending}
              onClick={() => {
                setFinishing(false);
                haptic('warning');
                void status.run('final');
              }}
            >
              Finish round
            </Button>
          </>
        }
      />
    </TourMain>
  );
}

/** What finishing does, and who it closes the card on. */
function finishWords(out: readonly string[]): string {
  const rest = 'The round counts as final and the next one can start. To correct a score after this, reopen the round.';
  if (!out.length) return rest;
  const who = out.length === 1 ? out[0] : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`;
  return `Still out: ${who}. ${out.length === 1 ? 'Their card stops' : 'Their cards stop'} saving once you finish. ${rest}`;
}

/** The counting line: the team's to par now, and how many counting scores are in. */
function TeamLine({ data }: { data: ChTourLiveSnapshot }) {
  const t = data.team;
  const wash = useChangedWash(t.toPar);
  const need = data.event.format.counting;
  const live = t.kind === 'live';
  // Every counting place can be filled with a player still on the course, whose score may yet replace one of them.
  const out = data.lanes.filter((l) => l.role === 'lineup' && l.status === 'ok' && l.toPar == null).length;
  const can = t.counting.length + out;
  const finished = data.round.status === 'final' || data.round.status === 'official';
  // A finished round takes no more scores: a lineup player with no total has a card missing, not one to come.
  const missing = finished ? stillOut(data.lanes, data.event, data.round.number).filter((l) => l.role === 'lineup').length : 0;
  const valid = t.dropped.length - (t.missing?.length ?? 0);
  // MO-14 (motion 3 Dec 2026, CH-16691): a score that changes who counts lands on "n of m counting in" too, washed with the score.
  const countingWash = useChangedWash(live ? t.counting.length : null);
  return (
    <section className="ch-tour-live-team ch-br-green" aria-label="Team score" data-ch-live-team={t.kind}>
      <div className="ch-tour-live-team__v ch-tour-wash" data-changed={wash ? '' : undefined}>
        {t.toPar != null ? <ToPar value={t.toPar} /> : <span className="ch-num">—</span>}
      </div>
      <div className="ch-tour-live-team__t">
        <b>{t.kind === 'complete' ? 'Team score' : live ? 'Team, so far' : 'Team'}</b>
        <span className="ch-tour-live-muted">
          {t.kind === 'none' && data.round.cancelled && 'The round is cancelled, so it has no team score. Scores already entered stay as a record.'}
          {t.kind === 'none' && !data.round.cancelled && 'No scores yet. The line fills in as scores are entered or a linked round starts.'}
          {live && (
            <>
              <span className="ch-tour-wash" data-changed={countingWash ? '' : undefined} data-ch-live-counting="">
                <span className="ch-num">{t.counting.length}</span> of <span className="ch-num">{need}</span> counting in
              </span>
              {finished && missing ? ` · Finished, ${plural(missing, 'card')} missing` : can < need ? ` · Only ${can} can count, no team score` : t.short ? ` · ${t.short} still to come` : out ? ` · ${plural(out, 'score')} still out` : ''}
            </>
          )}
          {t.kind === 'complete' && <>{t.total} strokes · {need} count</>}
          {t.kind === 'incomplete' && `${finished && missing ? `Finished, ${plural(missing, 'card')} missing. ` : ''}${valid ? `Only ${valid} can count` : 'No score can count'}, no team score. A team score takes ${need}.`}
        </span>
      </div>
      <LiveFacts data={data} />
    </section>
  );
}

/** Beside the score: where it stands in the field, the golf still to play, and who is on the edge of the count. */
function LiveFacts({ data }: { data: ChTourLiveSnapshot }) {
  const playing = data.round.status === 'live' || data.round.status === 'suspended';
  const first = (id: string) => data.players.find((p) => p.id === id)?.first ?? 'Player';
  const scored = (data.field?.teams ?? []).filter((t) => t.toPar != null && t.placeN != null);
  const us = scored.find((t) => t.us);
  const top = scored.find((t) => t.placeN === 1 && !t.us);
  const left = playing && !data.errors.holes ? holesLeft(data.lanes, data.event.format.holes) : null;
  const edge = countEdge(data.lanes);
  if (data.round.cancelled || data.team.kind === 'none') return null;
  const facts = [
    us && scored.length > 1 && { k: 'In the field', v: `${us.place}`, s: us.placeN === 1 ? `of ${scored.length} teams in` : top ? (us.toPar === top.toPar ? `level with ${top.name}` : `${plural(us.toPar! - top.toPar!, 'stroke')} behind ${top.name}`) : `of ${scored.length} teams in` },
    left && left.left > 0 && { k: 'Left to play', v: `${left.left}`, s: `of ${left.of} holes` },
    edge && { k: 'Last score to count', v: formatToPar(edge.last.toPar), s: edge.gap > 0 ? `${first(edge.next.playerId)} is ${plural(edge.gap, 'stroke')} back` : `${first(edge.next.playerId)} is level with it` },
  ].filter((x): x is { k: string; v: string; s: string } => !!x);
  if (!facts.length) return null;
  return (
    <dl className="ch-tour-live-facts">
      {facts.map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd>
            <b className="ch-num">{f.v}</b>
            <span>{f.s}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A player's round so far, a mark a hole from the first to the last: the same colors as the key beside it. Read out as "Thru". */
function HoleStrip({ lane: l, holes }: { lane: ChTourLivePlayer; holes: number }) {
  if (!l.holes.some((h) => h.strokes != null)) return null;
  return (
    <span className="ch-tour-strip" aria-hidden="true">
      {Array.from({ length: holes }, (_, i) => {
        const h = l.holes.find((x) => x.n === i + 1);
        const d = h?.strokes == null ? null : h.strokes - h.par;
        return <i key={i} data-d={d == null ? undefined : d < 0 ? 'under' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'worse'} />;
      })}
    </span>
  );
}

function Lanes({ lanes, nameOf, phone, onEnter, onHoles, editable, holes }: { lanes: ChTourLivePlayer[]; nameOf: (id: string) => string; phone: boolean; onEnter: (l: ChTourLivePlayer) => void; onHoles?: (l: ChTourLivePlayer) => void; editable: boolean; holes: number }) {
  return (
    <ul className="ch-tour-live-lanes">
      {lanes.map((l) => (
        <Lane key={l.playerId} lane={l} name={nameOf(l.playerId)} phone={phone} onEnter={onEnter} onHoles={onHoles} editable={editable} holes={holes} />
      ))}
    </ul>
  );
}

function thruWords(l: ChTourLivePlayer, holes: number): string {
  if (l.status === 'wd') return 'WD';
  if (l.status === 'dq' || l.status === 'dq_pending') return 'DQ';
  if (l.wrongHoles != null) return `${plural(l.wrongHoles, 'hole')}, not counted`;
  if (l.thru == null) return 'Not started';
  return l.thru >= holes ? 'F' : `Thru ${l.thru}`;
}

function Lane({ lane: l, name, phone, onEnter, onHoles, editable, holes }: { lane: ChTourLivePlayer; name: string; phone: boolean; onEnter: (l: ChTourLivePlayer) => void; onHoles?: (l: ChTourLivePlayer) => void; editable: boolean; holes: number }) {
  const wash = useChangedWash(l.toPar);
  // MO-14: when a score changes who counts, every lane whose chip flipped is washed with it, and only those: the cause and
  // its effects together, once (several lanes can wash on one 30 s re-read when several really changed).
  const countWash = useChangedWash(l.count);
  const scored = l.thru != null || l.status !== 'ok';
  const cls = 'ch-tour-live-lane' + (l.count === 'counted' ? ' is-counting' : '');
  // Spans, not divs: on a phone they sit inside the lane's button.
  const body = (
    <>
      <span className="ch-tour-live-lane__who">
        <span className="ch-tour-live-lane__n">
          {l.slot != null && <span className="ch-num ch-tour-live-muted">{l.slot} </span>}
          {name}
        </span>
        <span className="ch-tour-live-muted">
          {thruWords(l, holes)}
          {l.holes.length > 0 ? ' · from GolfHelm' : ''}
        </span>
        <HoleStrip lane={l} holes={holes} />
      </span>
      <span className="ch-tour-live-lane__chips">
        {l.status !== 'ok' && <TourChip tone="warn">{STATUS_WORDS[l.status]}</TourChip>}
        {COUNT_WORDS[l.count] && (
          <span className="ch-tour-wash ch-tour-wash--chip" data-changed={countWash ? '' : undefined} data-ch-lane-count="">
            <TourChip tone={l.count === 'counted' ? 'ok' : undefined}>{COUNT_WORDS[l.count]}</TourChip>
          </span>
        )}
      </span>
      <span className="ch-tour-live-lane__v ch-tour-wash" data-changed={wash ? '' : undefined}>{l.toPar != null ? <ToPar value={l.toPar} /> : <span className="ch-num">—</span>}</span>
    </>
  );
  // G16: a phone's lane is one row that opens its score, as a list row opens its detail; no keys of its own.
  if (phone && editable)
    return (
      <li className={cls + ' is-tap'} data-ch-lane={l.playerId} data-ch-count={l.count}>
        <button data-ctl="CTL-P016-082" type="button" className="ch-tour-live-lane__tap" onClick={() => onEnter(l)}>
          {body}
          <span className="ch-sr-only">, {scored ? 'edit score' : 'enter score'}</span>
          <Icon icon={ChevronRight} size={16} className="ch-tour-live-lane__go" />
        </button>
      </li>
    );
  return (
    <li className={cls} data-ch-lane={l.playerId} data-ch-count={l.count}>
      {!phone && <Avatar name={name} size="sm" />}
      {body}
      {editable && (
        <div className="ch-tour-live-lane__act">
          {onHoles && (
            <Button data-ctl="CTL-P016-083" size="sm" variant="secondary" onClick={() => onHoles(l)} aria={{ label: `Score ${name} by hole` }}>
              Score by hole
            </Button>
          )}
          <Button data-ctl="CTL-P016-084" size="sm" variant="secondary" onClick={() => onEnter(l)} aria={{ label: `${scored ? 'Edit' : 'Enter'} score for ${name}` }}>
            {scored ? 'Edit score' : 'Enter score'}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * How the field stands: every team with a score to show, in place order, our row marked. A team mid-round has a to par
 * and no total yet, so the to par is what admits a row. With a field and no scores in, one line says so.
 * W7 (motion audit 2026-12-03): a re-read that reorders the field slides only the teams that moved, each with a chip saying
 * how far (useRankMovers, useMoverGlide; the qualifier board's rule).
 */
function Field({ data }: { data: ChTourLiveSnapshot }) {
  const f = data.field;
  const rows = (f?.teams ?? []).filter((t) => t.toPar != null).sort((a, b) => (a.placeN ?? 99) - (b.placeN ?? 99) || (a.toPar ?? 0) - (b.toPar ?? 0));
  const order = rows.map((t) => t.id);
  const moved = useRankMovers(order);
  const list = useRef<HTMLOListElement>(null);
  useMoverGlide(list, order, moved);
  if (!f) return null;
  return (
    <TourCard id="ch-tour-live-field" icon={Trophy} title="The field" note={`${f.entered} of ${f.size} teams entered${f.asOf ? ` · as of ${formatClock(f.asOf, data.timezone)}` : ''}`}>
      {rows.length === 0 ? (
        <p className="ch-tour-live-field__none" data-ch-live-field="none">
          No field scores are in yet. Teams show here as their scores are entered.
        </p>
      ) : (
        <ol ref={list} className="ch-tour-live-field" data-ch-live-field="rows">
          {rows.map((t) => (
            <li key={t.id} data-rank-id={t.id} className={'ch-tour-live-field__row' + (t.us ? ' is-us' : '')} aria-current={t.us ? 'true' : undefined}>
              {moved.get(t.id) ? <RankChip by={moved.get(t.id)!} className="ch-tour-rankchip" /> : null}
              <span className="ch-num ch-tour-live-field__p">{t.place ?? '—'}</span>
              <span className="ch-tour-live-field__n">{t.name}</span>
              <span className="ch-tour-live-field__v">
                <ToPar value={t.toPar} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 0 && f.tieNote && (
        <p className="ch-tour-live-field__none" data-ch-live-field="ties">
          {f.tieNote}
        </p>
      )}
    </TourCard>
  );
}

/** Who can come in for a swap: the event's alternates first, then its individuals, then the rest of the roster. */
function swapCandidates(data: ChTourLiveSnapshot) {
  const inLineup = new Set(data.lanes.filter((l) => l.role === 'lineup').map((l) => l.playerId));
  const rank = (id: string) => {
    const role = (data.round.lineup ?? data.event.entries).find((x) => x.playerId === id)?.role;
    return role === 'alternate' ? 0 : role === 'individual' ? 1 : 2;
  };
  return data.players.filter((p) => !inLineup.has(p.id)).sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
}

/** What the score sheet keeps as a draft (KB-3): the fields the coach typed, and the saved score they were typed over. */
interface ScoreDraft {
  form: ScoreForm;
  over: { total: number | null; status: ScoreForm['status']; saved?: ScoreForm };
}

/** What the sheet asks before it saves: a total that may be a slip, another coach's newer save, or a linked GolfHelm round. */
interface ScoreQuestion {
  code: 'score_changed' | 'score_linked';
  now: TourScoreNow;
  clear: boolean;
}

/** The total to look at again before it saves: "Is 27 right?" */
interface UnusualTotal {
  code: 'unusual';
  total: number;
}

const nowWords = (n: TourScoreNow) => (n.status !== 'ok' && n.total == null ? STATUS_WORDS[n.status] : n.total != null ? String(n.total) : 'no score');

const sameForm = (a: ScoreForm, b: ScoreForm) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Enter score: the round total (and the nines, if the card has them), how the round ended, and a note.
 *
 * KB-2: two of the total and its nines fill the third (`fillNines`), drawn in the quiet filled style with the sum it
 * used, and the total shows its to par as it is typed whenever the course's pars are known. KB-3: what the coach types
 * is kept on this device until the score saves, and offered back if the sheet opens again first; a draft typed over a
 * score that has changed since is set aside, and the sheet says so.
 */
function ScoreSheet({ data, open, lane, name, onClose, onHoles }: { data: ChTourLiveSnapshot; open: boolean; lane: ChTourLivePlayer | null; name: string; onClose: () => void; onHoles?: () => void }) {
  const router = useRouter();
  const row = lane ? data.event.playerRounds.find((p) => p.roundNumber === data.round.number && p.playerId === lane.playerId) : null;
  // The sheet is keyed by its opening (useSheet), so what it opened with is fixed for its life.
  const [saved] = useState<ChTourScoreSheet | null>(() => (lane ? (data.scoreSheets[lane.playerId] ?? (row ? { total: row.total, front: null, back: null, status: row.status, wdAfterHole: null, note: null, roundId: row.roundId } : null)) : null));
  const [opening] = useState<ScoreForm>(() => formOf(saved));
  const linked = saved?.roundId != null;
  const [ask, setAsk] = useState<ScoreQuestion | UnusualTotal | null>(null);
  const [form, setForm] = useState<ScoreForm>(opening);
  const [fill, setFill] = useState<{ key: NineKey; from: string } | null>(null);
  const [errors, setErrors] = useState<ScoreErrors>({});
  const [touched, setTouched] = useState(false);
  // The nines fill only on a card that has two; the to par shows only with every hole's par known (as hole-by-hole).
  const holes = data.event.format.holes;
  const nines = holes === 18;
  const coursePars = data.course.holes.filter((h) => h.n <= holes);
  const par = coursePars.length === holes ? coursePars.reduce((sum, h) => sum + h.par, 0) : null;
  const totalNow = /^\d{1,3}$/.test(form.total.trim()) ? Number(form.total.trim()) : null;
  const toPar = par != null && totalNow != null && totalNow >= 20 && totalNow <= 200 ? totalNow - par : null;

  const over: ScoreDraft['over'] = { total: row?.total ?? null, status: row?.status ?? 'ok', saved: opening };
  const { found, keptAt, keep, clear: forget, dismiss } = useLocalDraft<ScoreDraft>('tournaments.score', lane ? `${data.round.roundEventId}:${lane.playerId}` : 'none', open && !!lane);
  // A draft typed over a score that has changed since (another coach saved, a card came in) is never offered over it.
  const stale = !!found && (found.value.over.total !== over.total || found.value.over.status !== over.status || !sameForm(found.value.over.saved ?? emptyForm(), opening));
  const [setAside, setSetAside] = useState(false);
  useEffect(() => {
    if (!found) return;
    if (stale) {
      forget();
      setSetAside(true);
    } else if (sameForm(found.value.form, opening)) forget();
  }, [found, stale, opening, forget]);

  /** Shows a fill and keeps the draft: only what the coach typed, never what the sheet filled. */
  const apply = (out: NinesFill) => {
    setForm(out.form);
    setFill(out.filled && out.from ? { key: out.filled, from: out.from } : null);
    // Another number typed answers "Is 27 right?": the next Save looks at that one.
    if (ask?.code === 'unusual') setAsk(null);
    if (!lane) return;
    // Typing while a draft is offered answers the offer: this sheet's typing is the draft now.
    if (found) dismiss();
    const typed = out.filled ? { ...out.form, [out.filled]: '' } : out.form;
    if (sameForm(typed, opening)) forget();
    else keep({ form: typed, over });
  };
  const type = (key: NineKey, value: string) => apply(fillNines(form, fill?.key ?? null, key, value, nines));
  const set = (patch: Partial<ScoreForm>) => apply(fillNines({ ...form, ...patch }, fill?.key ?? null, 'other', '', nines));
  const restoreDraft = () => {
    if (!found) return;
    // The fills are worked out again from the typed fields, so a restored fill stays the sheet's, not the coach's.
    const out = fillNines(found.value.form, null, 'other', '', nines);
    setForm(out.form);
    setFill(out.filled && out.from ? { key: out.filled, from: out.from } : null);
    dismiss();
    keep({ form: found.value.form, over });
  };

  // A logged round's nines are on its own card, so the two fields wait until the coach types another total.
  const showNines = !linked || form.total.trim() !== opening.total;

  // Only what the coach changed goes up, with the score the sheet opened on: a newer save, or a logged round, comes back
  // as a question instead of being written over. `yes` is the coach's answer to it.
  const toast = useToast();
  // Undo of a clear puts back what the row held: its logged round, or the typed numbers, with how it ended and the note.
  // It is written over an empty row only, so a score someone saved since is refused, never written over.
  const undo = useAction<[string, ChTourScoreSheet], unknown>(
    'tournaments.scoreUndo',
    async (playerId, was) => {
      if (was.roundId) {
        const back = await linkTournamentRound(data.round.roundEventId, playerId, was.roundId);
        // The link alone is the whole score, unless the round ended early or carries a note.
        if (!back.success || (was.status === 'ok' && !was.note)) {
          if (back.success) router.refresh();
          return back;
        }
      }
      const rest = { status: was.status, wdAfterHole: was.wdAfterHole, note: was.note };
      const res = await enterTournamentScore(
        data.round.roundEventId,
        playerId,
        was.roundId ? rest : { total: was.total, front: was.front, back: was.back, ...rest },
        { seen: was.roundId ? { total: was.total, status: 'ok', roundId: was.roundId } : null },
      );
      router.refresh();
      return res;
    },
    (playerId, was) => ({ done: was.roundId ? `${name}’s round is linked again` : `${name}’s score is back`, failed: was.roundId ? `Couldn’t link ${name}’s round again` : `Couldn’t bring ${name}’s score back`, hint: 'Open the score to enter it again.', code: 'CH-16070', about: `score ${data.round.roundEventId} ${playerId}` }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  const write = useAction<[boolean, ScoreQuestion?, boolean?], unknown>(
    'tournaments.score',
    async (clear, yes, sure) => {
      if (!lane) return { success: false as const };
      // Nines the sheet no longer shows (a logged round's total typed back) are not part of the change.
      const shown = showNines ? form : { ...form, front: opening.front, back: opening.back };
      const changes = clear ? {} : changedScore(opening, shown);
      if (!clear) {
        const checked = validateScore(shown);
        // A yes to a newer save puts the coach's nines in with the total they add up to.
        if (yes && checked.ok && changes.total === undefined && (changes.front != null || changes.back != null)) changes.total = checked.input.total;
        // Emptying a logged round's total does nothing on its own: the coach unlinks it, or types another.
        const errs: ScoreErrors = checked.ok ? (linked && changes.total === null ? { total: 'This total comes from a logged round. Choose Unlink round to take it off.' } : {}) : checked.errors;
        if (Object.keys(errs).length) {
          setErrors(errs);
          setTouched(true);
          return { success: false as const, error: 'busy' };
        }
        if (!Object.keys(changes).length) {
          forget();
          onClose();
          return { success: false as const, error: 'busy' };
        }
        if (!yes && !sure && checked.ok && changes.total != null && unusualTotal(checked.input, holes)) {
          setAsk({ code: 'unusual', total: changes.total });
          return { success: false as const, error: 'busy' };
        }
      }
      const seen = yes ? yes.now : saved ? { total: saved.total, status: saved.status, roundId: saved.roundId } : null;
      const res = await enterTournamentScore(data.round.roundEventId, lane.playerId, changes, { seen, ...(clear ? { clear: true } : {}), ...(yes ? { replaceLinked: true } : {}) });
      if (res.success) {
        forget();
        onClose();
        router.refresh();
        // The score as it was last known: what the sheet opened on, or the newer one the coach said yes to clearing.
        const was = yes ? { front: null, back: null, wdAfterHole: null, note: null, ...yes.now } : saved;
        if (clear && was)
          toast({
            title: was.roundId ? `${name}’s round is unlinked` : `${name}’s score is cleared`,
            replace: `tour-score-clear:${lane.playerId}`,
            action: { label: 'Undo', run: () => void undo.run(lane.playerId, was) },
          });
      } else if ('now' in res && (res.code === 'score_changed' || res.code === 'score_linked')) {
        setAsk({ code: res.code, now: res.now, clear });
        return { success: false as const, error: 'busy' };
      }
      return res;
    },
    (clear) => ({ done: clear ? '' : `${name}’s score is saved`, failed: `Couldn’t save ${name}’s score`, hint: 'Nothing was changed. Try again.', code: 'CH-16070', about: `score ${data.round.roundEventId} ${lane?.playerId ?? ''}` }),
    (result, c) => (result.success ? c : result.error === 'busy' ? { ...c, quiet: true } : { ...c, hint: result.error ?? c.hint }),
  );
  const keepSaved = () => {
    if (ask?.code === 'unusual') {
      setAsk(null);
      return;
    }
    if (ask?.code === 'score_changed') {
      forget();
      onClose();
      router.refresh();
      return;
    }
    // The logged round stays: only the typed numbers go back, and anything else the coach changed is still here to save.
    const back = { ...form, total: opening.total, front: opening.front, back: opening.back };
    setAsk(null);
    setFill(null);
    setForm(back);
    if (sameForm(back, opening)) forget();
    else keep({ form: back, over });
  };
  const askWords =
    ask == null
      ? null
      : ask.code === 'unusual'
      ? { body: `Is ${ask.total} right? That’s an unusual total for ${holes} holes.`, keep: 'Change it', use: `Save ${ask.total}` }
      : ask.code === 'score_linked'
      ? { body: `${name} has a logged round for this${ask.now.total != null ? `, ${ask.now.total}` : ''}. A typed total takes its place here. The logged round itself is kept.`, keep: 'Keep the logged round', use: `Use ${form.total.trim() || 'the typed score'}` }
      : { body: `This score changed while you had it open. It now says ${nowWords(ask.now)}.`, keep: 'Keep the saved score', use: ask.clear ? 'Clear it anyway' : form.total.trim() && form.total !== opening.total ? `Save ${form.total.trim()} instead` : 'Save my change' };

  const hasScore = saved != null && (saved.total != null || saved.roundId != null || saved.status !== 'ok');
  return (
    <Modal
      head="large"
      open={open && !!lane}
      onClose={onClose}
      width={460}
      title={lane ? `Score for ${name}` : 'Score'}
      description={`Round ${data.round.number} · ${data.event.format.holes} holes. The team line updates when you save.`}
      footer={
        ask && askWords ? (
          <>
            <Button data-ctl="CTL-P016-158" variant="secondary" disabled={write.pending} onClick={keepSaved}>
              {askWords.keep}
            </Button>
            <Button data-ctl="CTL-P016-159" variant="primary" busy={write.pending} onClick={() => void (ask.code === 'unusual' ? write.run(false, undefined, true) : write.run(ask.clear, ask))}>
              {askWords.use}
            </Button>
          </>
        ) : (
        <>
          {hasScore && (
            <Button data-ctl="CTL-P016-085" variant="ghost" disabled={write.pending} onClick={() => void write.run(true)}>
              {linked ? 'Unlink round' : 'Clear score'}
            </Button>
          )}
          <Button data-ctl="CTL-P016-086" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P016-087" variant="primary" busy={write.pending} onClick={() => void write.run(false)}>
            Save score
          </Button>
        </>
        )
      }
    >
      <form
        className="ch-tour-live-sheet"
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          // Return never answers the question for the coach.
          if (!ask) void write.run(false);
        }}
      >
        {askWords && (
          <p className="ch-tour-live-sheet__ask" role="alert">
            {askWords.body}
          </p>
        )}
        {found && !stale && !sameForm(found.value.form, opening) && (
          <DraftOffer
            title="Pick up where you left off?"
            body={`You typed a score for ${name} on this device at ${formatClock(found.savedAt)}. It isn’t saved yet.`}
            onUse={restoreDraft}
            onFresh={forget}
          />
        )}
        {setAside && (
          <p className="ch-field__help" role="status">
            {`${name}’s score changed since your draft on this device, so the draft was set aside.`}
          </p>
        )}
        {onHoles && (
          <Button data-ctl="CTL-P016-088" variant="ghost" size="sm" className="ch-tour-live-sheet__holes" onClick={onHoles}>
            Score hole by hole instead
          </Button>
        )}
        <label className="ch-field">
          <span className="ch-field__label">Round total</span>
          <NineInput
            filled={fill?.key === 'total'}
            aside={toPar != null ? <><ToPar value={toPar} className="ch-tour-live-sheet__topar" /> par {par}</> : fill?.key === 'total' ? fill.from : null}
            value={form.total}
            invalid={touched && !!errors.total}
            onType={(v) => type('total', v)}
          />
          {touched && errors.total ? (
            <span className="ch-field__help is-error">{errors.total}</span>
          ) : (
            fill?.key === 'total' && <span className="ch-field__help ch-num">{`${fill.from}: the two nines added. Type the total to change it.`}</span>
          )}
        </label>
        {showNines && (
        <div className="ch-tour-live-sheet__nines">
          <label className="ch-field">
            <span className="ch-field__label">
              Front nine <span className="ch-field__opt">Optional</span>
            </span>
            <NineInput filled={fill?.key === 'front'} aside={fill?.key === 'front' ? fill.from : null} value={form.front} invalid={touched && !!errors.front} onType={(v) => type('front', v)} />
            {touched && errors.front && <span className="ch-field__help is-error">{errors.front}</span>}
          </label>
          <label className="ch-field">
            <span className="ch-field__label">
              Back nine <span className="ch-field__opt">Optional</span>
            </span>
            <NineInput filled={fill?.key === 'back'} aside={fill?.key === 'back' ? fill.from : null} value={form.back} invalid={touched && !!errors.back} onType={(v) => type('back', v)} />
            {touched && errors.back && <span className="ch-field__help is-error">{errors.back}</span>}
          </label>
        </div>
        )}
        {(fill?.key === 'front' || fill?.key === 'back') && !(touched && (errors.front || errors.back)) && (
          <p className="ch-field__help ch-tour-live-sheet__fillnote">{`The ${fill.key} nine is what’s left of the total. Type it to change it.`}</p>
        )}
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-tour-live-status">
            How the round ended
          </label>
          <Select id="ch-tour-live-status" value={form.status} onChange={(v) => set({ status: v })} options={STATUS_OPTIONS} />
        </div>
        {form.status === 'wd' && (
          <label className="ch-field">
            <span className="ch-field__label">
              Withdrew after hole <span className="ch-field__opt">Optional</span>
            </span>
            <Input kind="numeric" enterKeyHint="done" className="ch-input" value={form.wdAfterHole} aria-invalid={touched && !!errors.wdAfterHole} onChange={(ev) => set({ wdAfterHole: ev.target.value })} />
            {touched && errors.wdAfterHole && <span className="ch-field__help is-error">{errors.wdAfterHole}</span>}
          </label>
        )}
        <label className="ch-field">
          <span className="ch-field__label">
            Note <span className="ch-field__opt">Optional</span>
          </span>
          <Input kind="text" enterKeyHint="done" className="ch-input" maxLength={280} value={form.note} onChange={(ev) => set({ note: ev.target.value })} />
          {data.errors.notes && <span className="ch-field__help">The saved note didn’t load. It stays as it is unless you type a new one.</span>}
        </label>
        {/* Return in any field saves the score, so every key reads Done. */}
        <button data-ctl="CTL-P016-089" type="submit" hidden />
        <DraftKept at={keptAt} />
      </form>
    </Modal>
  );
}

/**
 * A score field the sheet may fill (KB-2). Filled, it reads as filled, not typed: the inset well, the sum it used at its
 * end ("74 − 36"), and a first keystroke replaces the number rather than adding to it. The total's `aside` is its to par.
 */
function NineInput({ filled, aside, value, invalid, onType, placeholder }: { filled: boolean; aside: ReactNode; value: string; invalid: boolean; onType: (v: string) => void; placeholder?: string }) {
  const asideId = useId();
  return (
    <span className={'ch-tour-live-sheet__num' + (filled ? ' is-filled' : '')}>
      <Input
        kind="numeric"
        enterKeyHint="done"
        className="ch-input ch-num"
        value={value}
        aria-invalid={invalid}
        placeholder={placeholder}
        aria-describedby={aside ? asideId : undefined}
        onFocus={filled ? (ev) => ev.currentTarget.select() : undefined}
        onChange={(ev) => onType(ev.target.value)}
      />
      {aside && (
        <span id={asideId} className="ch-tour-live-sheet__aside ch-num">
          {aside}
        </span>
      )}
    </span>
  );
}
