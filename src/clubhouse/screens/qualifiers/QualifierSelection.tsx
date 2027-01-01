'use client';

import { Check, Flag, ListChecks, Lock, Pencil, RotateCcw, SlidersHorizontal, UserMinus, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ChQCandidate, ChQSelectionData } from '../../data/qualifiers';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Modal } from '../../ui/Modal';
import { BackLink } from '../../ui/Section';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { useToast } from '../../ui/Toast';
import { normalise, useAction, type ServerResult } from '../../lib/use-action';
import { formatWith } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { chTrail } from '../../lib/track';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { ClosingMoves } from './ClosingMoves';
import { STAGES, formText, placesSplit, plural, stageNoteText, STATE_LABEL } from './model';
import { ToPar } from './parts';
import { useStepBack } from './return-state';
import { LIVE_SELECTION_WRITES, startSelecting, type ChQSelectionWrites } from './writes';
import { AdjustSheet } from './AdjustSheet';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { formShort } from './brief';
import { SquadBoard, SquadSeats, type SeatTaken } from './QualifierWidgets';
import '../../styles/qualifiers.css';
import '../../styles/qualifier-widgets.css';
import { LargeTitle } from '../../ui/LargeTitle';
import { Textarea } from '../../ui/Input';

const LIST = '/golf/dashboard/qualifiers';

/** Where the selection stands, as the coach reads it. */
const STAGE: Record<ChQSelectionData['selectionState'], 0 | 1 | 2> = { open: 0, scoring: 0, closed: 1, selected: 2 };

/**
 * Manage selections (the v2 detail's "Manage selections", coach only): who
 * makes the trip. The places decided on score come from the standings when
 * the squad is confirmed; the coach fills the discretionary picks, each with
 * a reason, then confirms, and the players are told. On the live selection
 * actions (EXISTING); the order is one way: start selecting, pick, confirm.
 */
export function QualifierSelection({ data, writes = LIVE_SELECTION_WRITES }: { data: ChQSelectionData; writes?: ChQSelectionWrites }) {
  const router = useRouter();
  const toast = useToast();
  const phone = useChPhone();
  const detailHref = `${LIST}/${data.id}`;
  // Back is a step back in history when the qualifier's Manage selections link opened this page (the qualifier returns where it was
  // left), and the qualifier's address otherwise (return-state.ts).
  const back = useStepBack('detail', data.id, detailHref);
  const [state, setState] = useState(data.selectionState);
  useEffect(() => setState(data.selectionState), [data.selectionState]);
  // What the coach changed here lands on top of the server's read until that read shows it, so a refresh that was started before the
  // write settled (and so has not seen it) cannot undo it on screen. Once the server's candidate matches, or a second read has come in
  // since (the first may be that late one; the write's own re-read is the second), the edit is dropped and the page follows the server
  // again. Nothing is drawn for a write before it lands (91301).
  const [edits, setEdits] = useState<Record<string, { patch: CandEdit; reads: number }>>({});
  const served = useRef(data.candidates);
  useEffect(() => {
    served.current = data.candidates;
  }, [data.candidates]);
  const edit = (playerId: string, patch: CandEdit) => {
    // A re-read that already carries the write (it can land before the write's own answer does) leaves nothing to lay over it.
    const server = served.current.find((c) => c.playerId === playerId);
    if (server && agrees(server, patch)) {
      // ...and an older edit of the same fields (the opposite change, which the server never showed) must not keep masking it.
      setEdits((cur) => {
        const older = cur[playerId];
        if (!older) return cur;
        const rest: CandEdit = { ...older.patch };
        for (const field of Object.keys(patch) as Array<keyof CandEdit>) delete rest[field];
        const next = { ...cur };
        if (Object.keys(rest).length) next[playerId] = { patch: rest, reads: older.reads };
        else delete next[playerId];
        return next;
      });
      return;
    }
    setEdits((cur) => ({ ...cur, [playerId]: { patch: { ...cur[playerId]?.patch, ...patch }, reads: 0 } }));
  };
  useEffect(() => {
    setEdits((cur) => {
      const ids = Object.keys(cur);
      if (!ids.length) return cur;
      const next: typeof cur = {};
      for (const id of ids) {
        const server = data.candidates.find((c) => c.playerId === id);
        const e = cur[id]!;
        if (server && !agrees(server, e.patch) && e.reads + 1 < 2) next[id] = { patch: e.patch, reads: e.reads + 1 };
      }
      return next;
    });
  }, [data.candidates]);
  const cands = useMemo(() => data.candidates.map((c) => (edits[c.playerId] ? { ...c, ...edits[c.playerId]!.patch } : c)), [data.candidates, edits]);
  // Players whose place is being given, written but not answered: they count against the places left, so a second tap on another
  // level player cannot overshoot while the first is in flight.
  const [giving, setGiving] = useState<ReadonlySet<string>>(new Set());

  const [asking, setAsking] = useState<'start' | 'confirm' | null>(null);
  // `playerId` is a pick whose reason changes; `seed` is a player chosen from the field, preselected in the list.
  const [choosing, setChoosing] = useState<{ playerId: string | null; seed?: string } | null>(null);
  const [removing, setRemoving] = useState<ChQCandidate | null>(null);
  // Adjust a player (audit 2026-12-02): the sheet's player, or '' for "choose one"; null when closed.
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  // Q7: rounds the field still owes; the confirm question says so and its yes is "Confirm anyway".
  const owed = data.owed ?? 0;

  const topN = Math.max(0, data.squad - data.picks);
  const stage = STAGE[state];
  // Once confirmed, the squad is what was committed; before, the places on score are the standings' top places.
  // A pick is never also counted on score. The candidates come in the server's order (ranking.ts rankStandings), so
  // every list here keeps it as given: nothing is re-sorted on this side.
  const onScore = cands.filter((c) => !c.pick && (stage === 2 ? c.selected : c.onScore));
  const picks = cands.filter((c) => c.pick);
  const picksShown = useRef(picks.length);
  useEffect(() => {
    picksShown.current = picks.length;
  });
  // Q-114: players level at the last place on score. The coach gives the places left; name order never does.
  const tied = stage < 2 ? cands.filter((c) => c.tiedAtCut && !c.pick) : [];
  const tiePlaces = data.tie?.places ?? 0;
  const tieChosen = tied.filter((c) => c.onScore).length;
  const tieFull = tieChosen + giving.size >= tiePlaces;
  const tieReady = tied.length === 0 || tieChosen === tiePlaces;
  // A player level at the cut waits for the tie places; once they are given, those left over are in the field like
  // anyone else, as the server counts them (pickableCount). Excluding them for good left a squad that needed a pick
  // with nobody to pick (audit 2026-10-31).
  const eligible = cands.filter((c) => c.rank != null && !c.onScore && !c.pick && !(stage < 2 && c.tiedAtCut && !tieReady));
  const unranked = cands.filter((c) => c.rank == null && !c.pick);
  // F-06: an exempt player takes a pick without a round, so one who has no place yet can be chosen like anyone eligible.
  const exempt = unranked.filter((c) => c.exempt && !c.out);
  // A field smaller than the squad has fewer players to pick than pick places; the server needs only those
  // (canConfirmSelection), so the empty places don't hold up the confirmation.
  const picksNeeded = Math.min(data.picks, eligible.length + picks.length);
  const picksReady = picks.length === picksNeeded && picks.every((p) => (p.pick?.reasoning ?? '').trim().length > 0);
  // The note counts down: the picks still to make, and a pick made without a reason still to finish (wave-6 #11).
  const picksLeft = Math.max(0, picksNeeded - picks.length);
  const reasonsLeft = picks.filter((p) => !(p.pick?.reasoning ?? '').trim()).length;
  // A player in the rest of the field can be picked from their row while a pick is open (wave-6 #10).
  const canPick = stage === 1 && picks.length < data.picks;
  const nobody = onScore.length + picks.length === 0;
  const canConfirm = state === 'closed' && picksReady && tieReady && !nobody;

  // What follows a landed write is part of the action, not of the button that started it, so the toast's Retry
  // (which runs the action again) finishes the job too: the step moves on, the question closes, the page re-reads.
  const start = useAction(
    'qualifiers.startSelecting',
    async () => {
      const res = await startSelecting(data.id, state, writes.advance);
      const landed = normalise(res);
      if (landed.success) {
        // F-06: closing gives each exempt player a pick. When there were fewer picks than exempt players, or it couldn't be
        // checked, the coach hears it here, while the picks can still be changed.
        const left = landed.data?.exemptNotPlaced;
        if (left === null) {
          toast({ title: 'Check your exempt players', tone: 'error', body: 'We couldn’t give them their picks. Choose them under Coach’s picks.', code: 'CH-09015' });
        } else if (left) {
          toast({ title: `${plural(left, 'exempt player has', 'exempt players have')} no place yet`, tone: 'error', body: 'Every pick was taken. Change one under Coach’s picks.', code: 'CH-09015' });
        }
        setState('closed');
        setAsking(null);
        router.refresh();
      }
      return res;
    },
    {
      done: 'Selecting is open · choose your picks',
      failed: 'Couldn’t start selecting',
      hint: 'Nothing changed. Try again.',
      code: 'CH-09005',
    },
  );
  const confirm = useAction(
    'qualifiers.confirmSquad',
    async () => {
      const res = await writes.confirm(data.id, [...onScore, ...picks].map((c) => c.playerId), owed > 0);
      const landed = normalise(res);
      if (landed.success) {
        // Q-116: telling the players is best effort; say so when it failed rather than claiming they were told.
        if (landed.data?.notified === false) {
          toast({ title: 'The players weren’t all told', tone: 'error', body: 'The squad is confirmed. Let the entrants know yourself.', code: 'CH-09009' });
        }
        setState('selected');
        setAsking(null);
        router.push(detailHref);
        router.refresh();
      }
      return res;
    },
    {
      done: `Squad confirmed · ${plural(onScore.length + picks.length, 'player')}`,
      failed: 'Couldn’t confirm the squad',
      hint: 'Nothing was confirmed and nobody was told. Try again.',
      code: 'CH-09008',
    },
  );
  // One row's write at a time is the row's own (TieRow has its own action): giving a place to one player does not freeze the others.
  const chooseTie = async (c: ChQCandidate, give: boolean, reason?: string): Promise<ServerResult> => {
    // A reason added to a place already given takes no other place.
    if (give && !c.onScore) setGiving((cur) => new Set(cur).add(c.playerId));
    try {
      const res = await (reason === undefined ? writes.chooseTie(data.id, c.playerId, give) : writes.chooseTie(data.id, c.playerId, give, reason));
      // A place taken back takes its reason with it.
      if (normalise(res).success) edit(c.playerId, { onScore: give, ...(give ? (reason === undefined ? {} : { tieReason: reason }) : { tieReason: null }) });
      return res;
    } finally {
      setGiving((cur) => {
        const next = new Set(cur);
        next.delete(c.playerId);
        return next;
      });
    }
  };
  const remove = useAction(
    'qualifiers.removePick',
    async (c: ChQCandidate) => {
      const res = await writes.removePick(data.id, c.playerId);
      if (normalise(res).success) {
        edit(c.playerId, { pick: null });
        setRemoving(null);
        router.refresh();
      }
      return res;
    },
    (c: ChQCandidate) => ({
      done: `${c.name} removed as a pick`,
      failed: `Couldn’t remove ${c.name} as a pick`,
      hint: 'They are still a pick. Try again.',
      code: 'CH-09007',
      about: `pick ${data.id} ${c.playerId}`,
      destructive: true,
    }),
  );

  // Reopen squad: the confirmed squad goes back to the picks step, and the players on it are told it is being reviewed.
  const reopen = useAction(
    'qualifiers.reopenSquad',
    async () => {
      if (!writes.reopen) return { success: false };
      const res = await writes.reopen(data.id);
      const landed = normalise(res);
      if (landed.success) {
        if (landed.data?.notified === false) {
          toast({ title: 'The squad wasn’t all told', tone: 'error', body: 'The squad is reopened. Let its players know yourself.', code: 'CH-09012' });
        }
        setState('closed');
        setReopening(false);
        router.refresh();
      }
      return res;
    },
    { done: 'Squad reopened · change it, then confirm again', failed: 'Couldn’t reopen the squad', hint: 'The squad is still confirmed. Try again.', code: 'CH-09011' },
  );
  const out = cands.filter((c) => c.out);
  const canAdjust = stage < 2 && !!writes.correct && !!writes.setEntryStatus && data.adjustable !== false;

  const next = stage === 0 ? 'start' : stage === 1 ? 'confirm' : null;
  // The page's one action: in the head on a desktop, at the foot on a phone, where the head's own are hidden.
  const primary =
    next === 'start' ? (
      <Button data-ctl="CTL-P009-039" variant="primary" leftIcon={ListChecks} onClick={() => ask('start')}>
        Start selecting
      </Button>
    ) : next === 'confirm' ? (
      <Button data-ctl="CTL-P009-040" variant="primary" leftIcon={Check} disabled={!canConfirm} onClick={() => ask('confirm')}>
        Confirm squad
      </Button>
    ) : stage === 2 && writes.reopen ? (
      <Button data-ctl="CTL-P009-069" variant="secondary" leftIcon={RotateCcw} onClick={() => setReopening(true)}>
        Reopen squad
      </Button>
    ) : null;

  function ask(what: 'start' | 'confirm') {
    chTrail(`qualifiers ${what} ask`);
    setAsking(what);
  }

  return (
    <main className="ch-qf ch-qfs" data-canopy="">
      {phone && <PhoneTop heading={false} title="Selections" back={{ label: 'Qualifier', onBack: back.onBack }} />}
      <div className="ch-qf-back" onClickCapture={back.onClickCapture}>
        <BackLink data-ctl="CTL-P009-041" href={detailHref}>Qualifier</BackLink>
      </div>
      <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
        <div>
          <span className="ch-qf-eyebrow">Manage selections</span>
          <LargeTitle>{data.name}</LargeTitle>
          <p className="ch-num">
            {data.squad}-player squad · {placesSplit(topN, data.picks)}
          </p>
        </div>
        {primary && <div className="ch-qf-head__act">{primary}</div>}
      </header>

      <ol className="ch-qfs-steps" aria-label="Selection steps">
        {STAGES.map((label, i) => (
          <li key={label} className={i < stage ? 'is-done' : i === stage ? 'is-now' : undefined} aria-current={i === stage ? 'step' : undefined}>
            <span className="ch-qfs-steps__n ch-num">{i < stage || stage === 2 ? <Icon icon={Check} size={13} /> : i + 1}</span>
            <span className="ch-qfs-steps__l">{label}</span>
          </li>
        ))}
      </ol>

      <StageNote
        stage={stage}
        topN={topN}
        picks={stage === 1 ? picksLeft : picksNeeded}
        made={stage === 1 ? picks.length : 0}
        reasons={stage === 1 ? reasonsLeft : 0}
        picksReady={picksReady}
        nobody={nobody}
        tie={tied.length && !tieReady ? tiePlaces - tieChosen : 0}
      />

      <SectionBoundary surface="qualifiers.squad-board" label="The squad" code="CH-09219">
        <SquadBoard onScore={onScore.map(seatOf)} picks={picks.map(seatOf)} scoreSeats={topN} pickSeats={data.picks} confirmed={stage === 2} />
      </SectionBoundary>

      <SectionBoundary surface="qualifiers.selection" label="Selections" code="CH-09219">
        <div className="ch-qf-body">
          <div className="ch-qf-col">
            <section className="ch-qf-panel" aria-labelledby="ch-qfs-score">
              <div className="ch-qf-panel__head">
                <div>
                  <h2 id="ch-qfs-score">{stage === 2 ? 'On score' : 'On score now'}</h2>
                  <p className="ch-num">
                    {stage === 2 ? plural(onScore.length, 'player') : topN ? `Top ${topN} in the standings · set when you confirm` : 'No places on score'}
                  </p>
                </div>
              </div>
              {onScore.length ? (
                <ol className="ch-qf-list">
                  <ListPresence>
                    {onScore.map((c) => (
                      <Row key={c.playerId} c={c} why={!tied.includes(c)} />
                    ))}
                  </ListPresence>
                </ol>
              ) : (
                <EmptyState
                  compact
                  code="CH-09316"
                  icon={Flag}
                  title={topN ? 'Nobody has a score in yet' : 'Every place is a coach’s pick'}
                  body={topN ? 'Places on score fill from the standings as rounds are signed.' : 'This squad has no places decided on score.'}
                />
              )}
            </section>

            {tied.length > 0 && (
              <section className="ch-qf-panel" aria-labelledby="ch-qfs-tie" data-ch-code="CH-09318">
                <div className="ch-qf-panel__head">
                  <div>
                    <h2 id="ch-qfs-tie">Tie at the cut</h2>
                    <p className="ch-num">
                      {plural(tied.length, 'player')} level for {plural(tiePlaces, 'place')} · {tieChosen} given
                    </p>
                  </div>
                </div>
                <ol className="ch-qf-list">
                  {tied.map((c) => (
                    <TieRow key={c.playerId} qualifierId={data.id} c={c} stage={stage} full={tieFull} choose={chooseTie} />
                  ))}
                </ol>
              </section>
            )}

            {stage < 2 && (eligible.length > 0 || unranked.length > 0) && (
              <section className="ch-qf-panel" aria-labelledby="ch-qfs-rest">
                <div className="ch-qf-panel__head">
                  <div>
                    <h2 id="ch-qfs-rest">Rest of the field</h2>
                    <p>{data.picks ? 'Players you can pick' : 'Outside the squad on score'}</p>
                  </div>
                </div>
                <ol className="ch-qf-list">
                  <ListPresence>
                    {eligible.map((c) => (
                      <Row key={c.playerId} c={c} onPick={canPick ? () => setChoosing({ playerId: null, seed: c.playerId }) : undefined} />
                    ))}
                    {unranked.map((c) => (
                      <PresenceRow key={c.playerId} className="is-open">
                        <span className="ch-qf-list__n">—</span>
                        <Avatar name={c.name} id={c.playerId} size={26} />
                        <b>{c.name}</b>
                        {/* Out of the field (Q10, Q11): why, never "no round yet". */}
                        <span className="ch-qf-list__m">{c.out ? ENTRY_OUT_LABEL[c.out].label : c.exempt ? 'Exempt' : 'No round yet'}</span>
                        {canPick && c.exempt && !c.out && <PickPlayer name={c.name} onPick={() => setChoosing({ playerId: null, seed: c.playerId })} />}
                      </PresenceRow>
                    ))}
                  </ListPresence>
                </ol>
              </section>
            )}
          </div>

          <div className="ch-qf-col">
            <section className="ch-qf-side" aria-labelledby="ch-qfs-adjust">
              <div className="ch-qf-panel__head">
                <div>
                  <h2 id="ch-qfs-adjust">Corrections and withdrawals</h2>
                  <p>
                    {stage === 2
                      ? 'Reopen the squad to correct a score or withdraw a player.'
                      : data.adjustable === false
                        ? 'Correcting a score arrives with the next update.'
                        : 'Fix a wrong card, or take a player out of the field.'}
                  </p>
                </div>
              </div>
              {(out.length > 0 || (data.corrections?.length ?? 0) > 0) && (
                <ul className="ch-qfs-adjust__log">
                  {out.map((c) => (
                    <li key={`out-${c.playerId}`}>
                      <span>
                        <b>{c.name}</b> · {c.out ? ENTRY_OUT_LABEL[c.out].label : ''}
                      </span>
                      {data.reasons?.[c.playerId]?.reason ? <span className="ch-qf-why">{data.reasons[c.playerId]!.reason}</span> : null}
                    </li>
                  ))}
                  {(data.corrections ?? []).slice(0, 5).map((r) => (
                    <li key={`fix-${r.player_id}-${r.round_number}-${r.corrected_at}`}>
                      <span>
                        <b>{cands.find((c) => c.playerId === r.player_id)?.name ?? 'A player'}</b> · R{r.round_number}{' '}
                        <span className="ch-num">
                          {r.previous_total ?? '—'} to {r.total_score}
                        </span>
                      </span>
                      <span className="ch-qf-why">
                        {r.note}
                        {r.by ? ` · ${r.by}` : ''} · {formatWith(new Date(r.corrected_at), { month: 'short', day: 'numeric' })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {canAdjust && (
                <div className="ch-qfs-pick__act">
                  <Button data-ctl="CTL-P009-070" size="sm" leftIcon={SlidersHorizontal} onClick={() => setAdjusting('')}>
                    Adjust a player
                  </Button>
                </div>
              )}
            </section>
            {data.picks > 0 && (
              <section className="ch-qf-side" aria-labelledby="ch-qfs-picks">
                <div className="ch-qf-panel__head">
                  <div>
                    <h2 id="ch-qfs-picks">Coach’s picks</h2>
                    <p className="ch-num">
                      {picks.length} of {data.picks} chosen
                    </p>
                  </div>
                </div>
                <ol className="ch-qfs-picks">
                  {/* A pick rises into the open place it fills; one taken away gives its place back at once, so the two never stack. */}
                  <ListPresence cut={picks.length < picksShown.current}>
                    {picks.map((c) => (
                      <PresenceRow key={c.playerId} className="ch-qfs-pick">
                        <div className="ch-qfs-pick__who">
                          <Avatar name={c.name} id={c.playerId} size={30} />
                          <span>
                            <b>{c.name}</b>
                            <small className="ch-num">
                              {c.rank != null ? `${c.place ?? c.rank} in the standings · ` : ''}
                              <ToPar value={c.toPar} />
                            </small>
                          </span>
                          <Badge tone="accent">Pick</Badge>
                        </div>
                        {c.pick?.reasoning ? <p className="ch-qf-why">{c.pick.reasoning}</p> : <p className="ch-qf-why is-missing">No reason given yet. Add one to confirm the squad.</p>}
                        {stage === 1 && (
                          <div className="ch-qfs-pick__act">
                            <Button data-ctl="CTL-P009-042" size="sm" variant="ghost" leftIcon={Pencil} onClick={() => setChoosing({ playerId: c.playerId })}>
                              {c.pick?.reasoning ? 'Change reason' : 'Add a reason'}{' '}
                              <span className="ch-sr-only">for {c.name}</span>
                            </Button>
                            <Button data-ctl="CTL-P009-043" size="sm" variant="ghost" leftIcon={UserMinus} onClick={() => setRemoving(c)}>
                              Remove{' '}
                              <span className="ch-sr-only">{c.name}</span>
                            </Button>
                          </div>
                        )}
                      </PresenceRow>
                    ))}
                  </ListPresence>
                  {Array.from({ length: Math.max(0, data.picks - picks.length) }, (_, i) => (
                    <li key={`open-${i}`} className="ch-qfs-pick is-open">
                      <div className="ch-qfs-pick__who">
                        <span className="ch-qf-list__slot">
                          <Icon icon={UserPlus} size={13} />
                        </span>
                        <span>
                          <b>Open pick</b>
                          <small>{stage === 0 ? 'Opens when you start selecting' : stage === 2 ? 'Left open' : 'Choose a player and say why'}</small>
                        </span>
                      </div>
                      {stage === 1 && (
                        <div className="ch-qfs-pick__act">
                          <Button data-ctl="CTL-P009-044" size="sm" leftIcon={UserPlus} onClick={() => setChoosing({ playerId: null })}>
                            Choose a player
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        </div>
      </SectionBoundary>

      {/* The phone keeps the page's one action at the foot of the page, where the thumb is. */}
      {phone && primary && <div className="ch-qfs-foot">{primary}</div>}

      <Modal
        head="large"
        code="CH-09503"
        open={asking === 'start'}
        onClose={() => setAsking(null)}
        width={460}
        icon={ListChecks}
        title="Start selecting?"
        description="Coach’s picks open. This step can’t be undone. The standings keep updating, and the places on score are set when you confirm the squad."
        footer={
          <>
            <Button data-ctl="CTL-P009-045" variant="ghost" onClick={() => setAsking(null)}>
              Not yet
            </Button>
            <Button data-ctl="CTL-P009-046"
              variant="primary"
              feel={null}
              busy={start.pending}
              onClick={() => void start.run()}
            >
              {start.pending ? <span data-ch-code="CH-09408">Starting…</span> : 'Start selecting'}
            </Button>
          </>
        }
      >
        <ClosingMoves moves={data.atClose} />
      </Modal>
      <Modal
        head="large"
        code="CH-09505"
        open={asking === 'confirm'}
        onClose={() => setAsking(null)}
        width={480}
        icon={Lock}
        title="Confirm the squad?"
        description={`${plural(onScore.length + picks.length, 'player')} make the trip. Every entrant is told whether they made it. To change the squad afterwards, reopen it.${owed > 0 ? ` ${plural(owed, 'round is', 'rounds are')} still to be played: confirm anyway, or wait for them.` : ''}`}
        footer={
          <>
            <Button data-ctl="CTL-P009-047" variant="ghost" onClick={() => setAsking(null)}>
              Keep editing
            </Button>
            <Button data-ctl="CTL-P009-048"
              variant="primary"
              feel={null}
              busy={confirm.pending}
              onClick={() => void confirm.run()}
            >
              {confirm.pending ? <span data-ch-code="CH-09408">Confirming…</span> : owed > 0 ? 'Confirm anyway' : 'Confirm squad'}
            </Button>
          </>
        }
      >
        <SquadSeats onScore={onScore.map(seatOf)} picks={picks.map(seatOf)} scoreSeats={onScore.length} pickSeats={picks.length} />
      </Modal>
      <Modal
        head="large"
        code="CH-09504"
        open={!!removing}
        onClose={() => setRemoving(null)}
        width={440}
        icon={UserMinus}
        title={removing ? `Remove ${removing.name} as a pick?` : 'Remove this pick?'}
        description="Their reason is removed with them. You can pick them again."
        footer={
          <>
            <Button data-ctl="CTL-P009-049" variant="ghost" onClick={() => setRemoving(null)}>
              Keep them
            </Button>
            <Button data-ctl="CTL-P009-050"
              variant="danger"
              // The warning came with the question (D-70): the yes is silent, and the result answers.
              feel={null}
              busy={remove.pending}
              onClick={() => {
                if (removing) void remove.run(removing);
              }}
            >
              {remove.pending ? <span data-ch-code="CH-09408">Removing…</span> : 'Remove'}
            </Button>
          </>
        }
      />
      <Modal
        head="large"
        open={reopening}
        onClose={() => setReopening(false)}
        width={460}
        code="CH-09506"
        icon={RotateCcw}
        title="Reopen the squad?"
        description="The players on it are told the squad is being reviewed. Change the picks, then confirm again: every entrant is told the outcome then."
        footer={
          <>
            <Button data-ctl="CTL-P009-071" variant="ghost" onClick={() => setReopening(false)}>
              Keep it confirmed
            </Button>
            <Button data-ctl="CTL-P009-072" variant="primary" feel={null} busy={reopen.pending} onClick={() => void reopen.run()}>
              {reopen.pending ? 'Reopening…' : 'Reopen squad'}
            </Button>
          </>
        }
      />
      {writes.correct && writes.setEntryStatus && (
        <AdjustSheet
          open={adjusting !== null}
          qualifierId={data.id}
          numRounds={data.numRounds ?? 1}
          candidates={cands}
          pars={data.roundPars}
          initial={adjusting || null}
          writes={writes}
          onClose={() => setAdjusting(null)}
          onDone={() => router.refresh()}
        />
      )}
      <PickDialog
        qualifierId={data.id}
        open={!!choosing}
        fixed={choosing?.playerId ? (cands.find((c) => c.playerId === choosing.playerId) ?? null) : null}
        seed={choosing?.seed ?? null}
        eligible={exempt.length ? [...eligible, ...exempt] : eligible}
        formError={data.formError}
        onClose={() => setChoosing(null)}
        save={(c, reasoning) => writes.setPick(data.id, c.playerId, reasoning)}
        onSaved={(c, reasoning) => {
          edit(c.playerId, { pick: { reasoning } });
          setChoosing(null);
          router.refresh();
        }}
      />
    </main>
  );
}

/** What a landed write changed on one candidate, laid over the server's read until the read shows it. */
type CandEdit = Partial<Pick<ChQCandidate, 'onScore' | 'pick' | 'tieReason'>>;
const agrees = (c: ChQCandidate, e: CandEdit) =>
  (e.onScore === undefined || c.onScore === e.onScore) &&
  (e.tieReason === undefined || (c.tieReason ?? null) === e.tieReason) &&
  (e.pick === undefined || (e.pick === null ? c.pick === null : c.pick !== null && c.pick.reasoning === e.pick.reasoning));

/** A player level at the cut, with the one button that gives or takes back their place. The row owns its write, so only it waits. */
function TieRow({ qualifierId, c, stage, full, choose }: { qualifierId: string; c: ChQCandidate; stage: 0 | 1 | 2; full: boolean; choose: (c: ChQCandidate, give: boolean, reason?: string) => Promise<ServerResult> }) {
  const [explaining, setExplaining] = useState(false);
  const act = useAction(
    'qualifiers.chooseTie',
    (give: boolean) => choose(c, give),
    (give: boolean) => ({
      done: give ? `${c.name} takes the place at the cut` : `${c.name} is level at the cut again`,
      failed: give ? `Couldn’t give ${c.name} the place` : `Couldn’t take the place back from ${c.name}`,
      hint: 'Nothing changed. Try again.',
      code: 'CH-09010',
      about: `tie ${qualifierId} ${c.playerId}`,
    }),
  );
  return (
    <li aria-busy={act.pending || undefined} className={'ch-qfs-tie' + (c.onScore && stage > 0 ? ' has-why' : '')}>
      <span className="ch-qf-list__n ch-num">{c.place ?? c.rank ?? '—'}</span>
      <Avatar name={c.name} id={c.playerId} size={26} />
      <b>{c.name}</b>
      <ToPar value={c.toPar} />
      {/* On a desk the row's own items (display: contents); on a phone its second line, which wraps. */}
      <span className="ch-qfs-tie__more">
        <Badge tone={c.onScore ? 'positive' : 'warning'}>{c.onScore ? 'Given the place' : STATE_LABEL.tie.label}</Badge>
        <span className="ch-qf-list__m ch-num">{plural(c.rounds, 'round')}</span>
        {stage === 1 && (
          <Button data-ctl="CTL-P009-051" size="sm" variant="ghost" busy={act.pending} disabled={(!c.onScore && full)} onClick={() => void act.run(!c.onScore)}>
            {act.pending ? <span data-ch-code="CH-09408">Saving…</span> : c.onScore ? 'Take it back' : 'Give the place'} <span className="ch-sr-only">{c.name}</span>
          </Button>
        )}
      </span>
      {c.onScore && stage > 0 && (c.tieReason || stage === 1) && (
        <div className="ch-qfs-tiewhy">
          {c.tieReason && <p className="ch-qf-why">{c.tieReason}</p>}
          {stage === 1 && (
            <Button data-ctl="CTL-P009-081" size="sm" variant="ghost" leftIcon={Pencil} onClick={() => setExplaining(true)}>
              {c.tieReason ? 'Change reason' : 'Add a reason'} <span className="ch-sr-only">for {c.name}</span>
            </Button>
          )}
        </div>
      )}
      <TieReasonDialog qualifierId={qualifierId} c={c} open={explaining} onClose={() => setExplaining(false)} choose={choose} />
    </li>
  );
}

/** Why a level player got the place at the cut. Optional: the players are level, so the place stands without one. */
function TieReasonDialog({ qualifierId, c, open, onClose, choose }: { qualifierId: string; c: ChQCandidate; open: boolean; onClose: () => void; choose: (c: ChQCandidate, give: boolean, reason?: string) => Promise<ServerResult> }) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason(c.tieReason ?? '');
  }, [open, c.tieReason]);
  const act = useAction(
    'qualifiers.chooseTie',
    async (why: string) => {
      const res = await choose(c, true, why);
      if (normalise(res).success) onClose();
      return res;
    },
    { done: `Reason saved for ${c.name}`, failed: 'Couldn’t save the reason', hint: 'Nothing changed. Try again.', code: 'CH-09010', about: `tie ${qualifierId} ${c.playerId}` },
  );
  return (
    <Modal
      head="large"
      code="CH-09507"
      open={open}
      onClose={onClose}
      width={460}
      icon={Pencil}
      title={`Why ${c.name}`}
      description="Kept with the place for the coaches. Players see that they qualified, not the reason."
      footer={
        <>
          <Button data-ctl="CTL-P009-082" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P009-083" variant="primary" leftIcon={Check} busy={act.pending} disabled={!reason.trim()} onClick={() => void act.run(reason.trim())}>
            {act.pending ? <span data-ch-code="CH-09408">Saving…</span> : 'Save reason'}
          </Button>
        </>
      }
    >
      <label className="ch-field">
        <span className="ch-field__label">Reason</span>
        <Textarea kind="notes" className="ch-textarea" rows={3} maxLength={280} placeholder="What settled the tie" value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
    </Modal>
  );
}

const seatOf = (c: ChQCandidate): SeatTaken => ({ playerId: c.playerId, name: c.name, place: c.place ?? (c.rank != null ? String(c.rank) : null), toPar: c.toPar });

/** What a coach weighs a player on, under their row: each round here, then their recent form (both already read for the page). */
function CandidateForm({ c }: { c: ChQCandidate }) {
  const rounds = (c.slots ?? []).flatMap((t, i) => (t == null ? [] : [{ n: i + 1, t }]));
  const form = formShort(c.form, rounds.map((r) => r.t))?.split(' · ');
  if (!rounds.length && !form) return null;
  return (
    <p className="ch-qfs-form ch-num">
      {rounds.length > 0 && (
        <span className="ch-qfs-form__r">
          {rounds.map((r) => (
            <span key={r.n}>
              <small>R{r.n}</small> {r.t}
            </span>
          ))}
        </span>
      )}
      {form?.map((f) => (
        <span key={f} data-avg={f.startsWith('season') || undefined}>
          {f[0]!.toUpperCase() + f.slice(1)}
        </span>
      ))}
    </p>
  );
}

/** `why`: the reason a place at the cut was given is said here, when no tie row above says it. */
function Row({ c, onPick, why = false }: { c: ChQCandidate; onPick?: () => void; why?: boolean }) {
  return (
    <PresenceRow className="has-why">
      <span className="ch-qf-list__n ch-num">{c.place ?? c.rank ?? '—'}</span>
      <Avatar name={c.name} id={c.playerId} size={26} />
      <b>{c.name}</b>
      {c.pick && <Badge tone="accent">Pick</Badge>}
      <span className="ch-qf-list__m ch-num">{plural(c.rounds, 'round')}</span>
      <ToPar value={c.toPar} />
      {onPick && <PickPlayer name={c.name} onPick={onPick} />}
      {why && c.tieReason && (
        <div className="ch-qfs-tiewhy">
          <p className="ch-qf-why">{c.tieReason}</p>
        </div>
      )}
      <CandidateForm c={c} />
    </PresenceRow>
  );
}

/** Choose this player for a pick, from their row. */
function PickPlayer({ name, onPick }: { name: string; onPick: () => void }) {
  return (
    <Button data-ctl="CTL-P009-052" size="sm" variant="ghost" leftIcon={UserPlus} onClick={onPick}>
      Pick <span className="ch-sr-only">{name}</span>
    </Button>
  );
}

function StageNote({
  stage,
  topN,
  picks,
  made = 0,
  reasons = 0,
  picksReady,
  nobody,
  tie = 0,
}: {
  stage: 0 | 1 | 2;
  topN: number;
  picks: number;
  made?: number;
  reasons?: number;
  picksReady: boolean;
  nobody: boolean;
  tie?: number;
}) {
  const text = stageNoteText(stage, { topN, picks, made, reasons, picksReady, nobody, tie });
  return (
    <div className="ch-qf-note" data-ch-code={stage === 2 ? 'CH-09903' : undefined}>
      <Icon icon={stage === 2 ? Lock : Users} size={16} />
      <p>{text}</p>
    </div>
  );
}

/** Choose a player for a pick, or change a pick's reason. Nothing is sent until both are there. */
function PickDialog({
  qualifierId,
  open,
  fixed,
  seed,
  eligible,
  formError,
  onClose,
  save,
  onSaved,
}: {
  qualifierId: string;
  open: boolean;
  fixed: ChQCandidate | null;
  /** A player chosen from their row, already selected in the list. */
  seed: string | null;
  eligible: ChQCandidate[];
  /** The players' recent rounds didn't load: said once, so a missing line never reads as "no rounds". */
  formError?: boolean;
  onClose: () => void;
  save: (c: ChQCandidate, reasoning: string) => ReturnType<ChQSelectionWrites['setPick']>;
  onSaved: (c: ChQCandidate, reasoning: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPicked(fixed?.playerId ?? seed);
    setReason(fixed?.pick?.reasoning ?? '');
    setTried(false);
  }, [open, fixed, seed]);
  const who = fixed ?? eligible.find((c) => c.playerId === picked) ?? null;
  // The pick is recorded by the action, so the toast's Retry records it too.
  const act = useAction(
    'qualifiers.setPick',
    async (c: ChQCandidate, r: string) => {
      const res = await save(c, r);
      if (normalise(res).success) onSaved(c, r);
      return res;
    },
    (c: ChQCandidate) => ({
      done: `${c.name} picked`,
      failed: `Couldn’t pick ${c.name}`,
      hint: 'Nothing changed. Try again.',
      code: 'CH-09006',
      about: `pick ${qualifierId} ${c.playerId}`,
    }),
  );
  const noWho = tried && !who;
  const noReason = tried && !reason.trim();
  const options = useMemo(() => eligible, [eligible]);

  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      width={520}
      icon={UserPlus}
      title={fixed ? `Why ${fixed.name}` : 'Choose a coach’s pick'}
      description={fixed ? 'Players see that they were picked; the reason is for the coaches.' : 'Players outside the places on score, in standings order, then exempt players.'}
      footer={
        <>
          <Button data-ctl="CTL-P009-053" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P009-054"
            variant="primary"
            leftIcon={Check}
            busy={act.pending}
            onClick={() => {
              setTried(true);
              if (!who || !reason.trim()) return;
              void act.run(who, reason.trim());
            }}
          >
            {act.pending ? <span data-ch-code="CH-09408">Saving…</span> : 'Save pick'}
          </Button>
        </>
      }
    >
      {!fixed && formError && options.length > 0 && (
        <p className="ch-qf-why is-missing">Recent rounds and averages didn’t load. You can still pick.</p>
      )}
      {!fixed &&
        (options.length ? (
          <fieldset className="ch-qfs-choose" aria-invalid={noWho || undefined} aria-describedby={noWho ? 'qfs-who-h' : undefined}>
            <legend className="ch-field__label">Player</legend>
            {options.map((c) => (
              <label key={c.playerId} className={'ch-qfs-opt' + (picked === c.playerId ? ' is-on' : '')}>
                <input data-ctl="CTL-P009-055"
                  type="radio"
                  name="qfs-who"
                  value={c.playerId}
                  checked={picked === c.playerId}
                  onChange={() => {
                    haptic('select');
                    setPicked(c.playerId);
                  }}
                />
                <span className="ch-qf-list__n ch-num">{c.place ?? c.rank ?? '—'}</span>
                <Avatar name={c.name} id={c.playerId} size={26} />
                <b>{c.name}</b>
                <span className="ch-qf-list__m ch-num">{c.exempt && c.rank == null ? 'Exempt' : plural(c.rounds, 'round')}</span>
                <ToPar value={c.toPar} />
                {c.form && <small className="ch-qfs-opt__form ch-num">{formText(c.form)}</small>}
              </label>
            ))}
            {noWho && (
              <span id="qfs-who-h" className="ch-field__help is-error" role="alert" data-ch-code="CH-09112">
                Choose a player.
              </span>
            )}
          </fieldset>
        ) : (
          <EmptyState
            compact
            code="CH-09315"
            icon={Users}
            title="Nobody else can be picked yet"
            body="A coach’s pick needs a round in, outside the places on score, or to be exempt."
          />
        ))}
      {(fixed || options.length > 0) && (
        <label className="ch-field">
          <span className="ch-field__label">Reason</span>
          <Textarea
            kind="notes"
            className="ch-textarea"
            rows={3}
            maxLength={1000}
            placeholder="What earned the spot: form, a course fit, experience"
            value={reason}
            aria-invalid={noReason || undefined}
            aria-describedby={noReason ? 'qfs-why-h' : undefined}
            onChange={(e) => setReason(e.target.value)}
          />
          {noReason && (
            <span id="qfs-why-h" className="ch-field__help is-error" role="alert" data-ch-code="CH-09111">
              {who ? `Say why you picked ${who.name}.` : 'Say why you picked this player.'}
            </span>
          )}
        </label>
      )}
    </Modal>
  );
}
