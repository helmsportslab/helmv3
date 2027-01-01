'use client';

import { ChartColumn, Contact, Lock, UserPlus, Users, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { lockTournamentLineup, publishTournamentLineup, setTournamentEntries, type LineupTold } from '@/app/golf/actions/tournaments';
import { haptic } from '../../lib/haptics';
import { plural, pluralWord } from '../../lib/plural';
import { useAction } from '../../lib/use-action';
import { useRefresh } from '../../lib/use-refresh';
import { Avatar } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { InlineNotice } from '../../ui/Notices';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { andList, formatToPar, tourDayTime, tourRange } from './format';
import {
  addPicks,
  bCount,
  CHANCE_WORDS,
  draftOf,
  entriesOf,
  isEditable,
  nextOpen,
  notesOf,
  place,
  placedIds,
  publishBlock,
  roundSwaps,
  shortHanded,
  sameDraft,
  setCount,
  whereIs,
  whereWords,
  type LineupDraft,
  type LineupTarget,
} from './lineup-model';
import { TourCard, TourChip, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, useTourPhone } from './parts';
import { TourBars } from './TourBars';
import { useTourPaths } from './paths';
import { useLeaveGuard } from '../../ui/use-leave-guard';
import { LeadFigure, ParChart } from './ParChart';
import { lineupForm } from './season-model';
import { perRound } from './SeasonWidgets';
import type { ChTourCandidate, ChTourLineupData, ChTourPlayer, LineupBuilderProps } from './types';
import '../../styles/tournaments-lineup.css';
import { TourWash } from './TourWash';

const TITLE_ID = 'ch-tour-lineup-title';
const EMPTY = '';
/** What the publish did, and who heard. */
const PUBLISHED: Record<LineupTold, string> = {
  team: 'Lineup published. The team is told',
  changed: 'Lineup published. Players whose place changed are told',
  unchanged: 'Lineup published. No place changed, so nobody is told',
  later: 'Lineup published',
};

/**
 * The lineup builder (plan 4.33, 5.3): who plays each spot, the alternate and the individuals, with every player's form,
 * how often they have counted (a word, never a percentage, and only from six rounds, D-93) and a warning for anyone who
 * is injured or out. Coach only. A spot is set from its own list or by Add on the roster (a select and a button work the
 * same on a phone and a keyboard; drag is not drawn). Save draft writes `setTournamentEntries` at the event's version;
 * Publish saves what is on screen and publishes it (`publishTournamentLineup`): the team is told the first time, then only
 * the players whose place changed, and players see that version until the coach publishes again (a later Save draft
 * reaches nobody). A short-handed lineup publishes
 * with a warning once the players who count are set. Lock freezes it, after which only a substitution changes a round. The projected range needs the projection
 * engine and is not drawn.
 */
export function LineupBuilder({ data, load, phone: forced }: LineupBuilderProps) {
  const phone = useTourPhone(forced);
  return tourGate(load, {
    loading: () => (
      <TourLoading view="lineup" phone={phone} title="Lineup" className="ch-tour-lu">
        <TourBars view="lineup" phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="lineup" phone={phone} id={TITLE_ID} eyebrow={data.event.name} title="Lineup" className="ch-tour-lu" />,
    ready: () => <LineupPage data={data} phone={phone} />,
  });
}

/** The refusal when the event changed under the open lineup; the page offers the way on (CH-16383). */
const STALE = { success: false as const, error: 'This event changed while you were picking. Your picks are still on this page.', code: 'stale' };

const STATUS_WORDS: Record<ChTourLineupData['lineup']['status'], string> = { none: 'Not started', draft: 'Draft', published: 'Published', scheduled: 'Scheduled', locked: 'Locked' };

function LineupPage({ data, phone }: { data: ChTourLineupData; phone: boolean }) {
  const paths = useTourPaths();
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  const e = data.event;
  const editable = isEditable(data.lineup.status);
  const [draft, setDraft] = useState<LineupDraft>(() => draftOf(data));
  const [saved, setSaved] = useState<LineupDraft>(() => draftOf(data));
  const [asking, setAsking] = useState(false);
  // F-05: which team the spots below show. The B team is offered only once the event can hold one (data.bTeam).
  const [squad, setSquad] = useState<'A' | 'B'>('A');
  const version = useRef<number | null>(data.version);
  // The event changed under the open lineup (a save was refused as stale): `ask` offers both ways on, `reading` waits for
  // the newer lineup the coach asked for.
  const [clash, setClash] = useState<null | 'ask' | 'reading'>(null);
  const readFrom = useRef(data);
  const said = useRef('');
  const [announce, setAnnounce] = useState('');

  const roster = useMemo(() => data.players.filter((p) => !p.alumni), [data.players]);
  const stats = useMemo(() => new Map(data.candidates.map((c) => [c.playerId, c])), [data.candidates]);
  const availability = useMemo(() => new Map(data.candidates.map((c) => [c.playerId, c.availability])), [data.candidates]);
  const player = (id: string) => data.players.find((p) => p.id === id);
  const dirty = !sameDraft(draft, saved);
  const { question } = useLeaveGuard(dirty, paths.desk(e.id));
  const notes = notesOf(draft, data.players, availability);
  // An individual event has no team spots: its players are the individuals (and any spot an older save filled).
  const individual = e.format.kind === 'individual';
  const block = publishBlock(draft, notes, individual ? 'individual' : e.format.counting);
  const short = individual ? null : shortHanded(draft);
  const spots = setCount(draft);
  // An individual event has no squads, so it offers no B team. One an older save filled still shows and counts, so it can be emptied.
  const bHeld = draft.b ? draft.b.slots.filter(Boolean).length + (draft.b.alternate ? 1 : 0) : 0;
  const offerB = !!draft.b && (!individual || bHeld > 0);
  const showB = squad === 'B' && offerB;
  const set = individual ? spots.set + draft.individuals.length + bHeld : spots.set;
  const of = individual ? set : spots.of;
  // A substitution moves a team spot, and an individual event has none to move.
  const headLine = editable
    ? individual ? 'Everyone plays for themselves. Add each player, then publish.' : `${e.format.players} play, ${e.format.counting} count each round. Set each spot, then publish.`
    : individual ? 'The lineup is locked. Players can’t be added or swapped now.' : 'The lineup is locked. From here a change is a substitution, made round by round on the event.';
  const setWords = individual ? (
    <>
      <span className="ch-num">{set}</span> {pluralWord(set, 'player')}
    </>
  ) : (
    <>
      <span className="ch-num">{set}</span> of <span className="ch-num">{of}</span> set
    </>
  );

  const move = (playerId: string, to: LineupTarget) => {
    const next = place(draft, playerId, to);
    if (next === draft) return;
    wantsNewer.current = false;
    setDraft(next);
    haptic('select');
    const p = player(playerId);
    const w = to.kind === 'bench' ? 'the bench' : whereWords(to);
    said.current = `${p?.first ?? 'Player'} moved to ${w === 'the bench' ? w : w.replace(/^Spot|^Alternate|^Individual/, (x) => x.toLowerCase())}.`;
    setAnnounce(said.current);
  };

  // A confirmed qualifier's team, offered while someone on it isn't in the lineup. Players who have left the team stay out.
  const from = editable && data.qualifier ? addPicks(draft, data.qualifier.picks.filter((id) => roster.some((p) => p.id === id)), individual) : null;
  const usePicks = () => {
    if (!from) return;
    setDraft(from.draft);
    haptic('select');
    said.current = `${andList(from.placed.map((x) => player(x.playerId)?.first ?? 'Player'))} added from the qualifier.`;
    setAnnounce(said.current);
  };

  // The newer lineup arrived: it takes the place of the picks the coach chose to leave.
  const wantsNewer = useRef(false);
  useEffect(() => {
    if (!wantsNewer.current || data === readFrom.current) return;
    wantsNewer.current = false;
    version.current = data.version;
    setDraft(draftOf(data));
    setSaved(draftOf(data));
    setClash(null);
  }, [data]);
  // The read came back without it (KeepGood kept this page): ask again, so neither key is left waiting. A later read that
  // brings it is still taken, unless the coach has gone back to their own picks since.
  const wasRefreshing = useRef(false);
  useEffect(() => {
    if (wasRefreshing.current && !refreshing && clash === 'reading' && data === readFrom.current) setClash('ask');
    wasRefreshing.current = refreshing;
  }, [refreshing, clash, data]);
  const readNewer = () => {
    wantsNewer.current = true;
    readFrom.current = data;
    setClash('reading');
    refresh();
  };

  /** `over`: save whatever the event's version is now, once the coach has said their picks win. */
  const saveDraft = async (over = false) => {
    wantsNewer.current = false;
    if (version.current == null && !over) {
      setClash('ask');
      return STALE;
    }
    const res = await setTournamentEntries(e.id, entriesOf(draft), over ? null : version.current);
    if (res.success) {
      version.current = res.data.version;
      setSaved(draft);
      setClash(null);
      router.refresh();
    } else if (res.code === 'stale') {
      setClash('ask');
      return STALE;
    }
    return res;
  };

  const save = useAction<[over?: boolean], unknown>(
    'tournaments.lineup.save',
    saveDraft,
    () => ({ done: 'Lineup saved', failed: 'Couldn’t save the lineup', hint: 'Your changes are still on this page. Try again.', code: 'CH-16062', about: `lineup ${e.id}` }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  const publish = useAction<[], { told?: LineupTold }>(
    'tournaments.lineup.publish',
    async () => {
      if (dirty) {
        const s = await saveDraft();
        if (!s.success) return s;
      }
      const res = await publishTournamentLineup(e.id);
      if (res.success) {
        // Only when nobody else changed the event in between: their change must still be asked about on the next save.
        const v = res.data?.version;
        if (v && v.was === version.current && v.now - v.was <= 1) version.current = v.now;
        router.refresh();
      }
      return res;
    },
    () => ({ done: 'Lineup published', failed: 'Couldn’t publish the lineup', hint: 'Nothing was published. Try again.', code: 'CH-16063', about: `lineup ${e.id}` }),
    (result, c) => (result.success ? { ...c, done: PUBLISHED[result.data?.told ?? 'later'] } : { ...c, hint: result.error ?? c.hint }),
  );
  const lock = useAction<[], unknown>(
    'tournaments.lineup.lock',
    async () => {
      if (dirty) {
        const s = await saveDraft();
        if (!s.success) return s;
      }
      const res = await lockTournamentLineup(e.id);
      if (res.success) router.refresh();
      return res;
    },
    () => ({ done: 'Lineup locked', failed: 'Couldn’t lock the lineup', hint: 'Nothing was locked. Try again.', code: 'CH-16064', about: `lineup ${e.id}` }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  const busy = save.pending || publish.pending || lock.pending;
  // Nothing locks the lineup at its lock time (it locks itself when round 1 starts): past it, say so.
  const overdue = editable && !!data.lineup.locksAt && Date.parse(data.now) > Date.parse(data.lineup.locksAt);
  const bSet = bCount(draft);
  const published = data.lineup.status === 'published' || data.lineup.status === 'scheduled';
  // Locked before it was ever published: players see no lineup, so the page still offers the publish.
  const lockedUnsent = !editable && !e.cancelled && e.status !== 'complete' && !data.lineup.publishedAt && !data.lineup.publishAt && set > 0;
  // The spots below are the lineup as it was locked; a swap changes one round.
  const swaps = editable ? [] : roundSwaps(e);
  // Saved since the last publish (or changed on screen): players still see the published lineup until this goes out.
  const pending = dirty || !!data.lineup.unpublished;

  const meta = (
    <div className="ch-tour-lu-meta">
      {/* L6 (motion audit 2026-12-03): a publish (or lock) lands on the status chip with the changed-wash. */}
      <TourWash on={data.lineup.status} className="ch-tour-wash--chip">
        <TourChip tone={data.lineup.status === 'published' ? 'ok' : undefined}>{STATUS_WORDS[data.lineup.status]}</TourChip>
      </TourWash>
      {/* MO-10 (motion 3 Dec 2026, CH-16690): a player placed or taken out lands on the count with the changed-wash. */}
      <TourWash on={`${set}/${of}`} className="ch-tour-wash--chip">
        <TourChip>{setWords}</TourChip>
      </TourWash>
      {data.lineup.locksAt && data.lineup.status !== 'locked' && <TourChip tone={overdue ? 'warn' : undefined}>Lock by {tourDayTime(data.lineup.locksAt, data.timezone)}</TourChip>}
      {editable && published && data.lineup.unpublished && !dirty && <TourChip tone="warn">Saved changes aren’t published yet</TourChip>}
      {lockedUnsent && <TourChip tone="warn">Players can’t see it yet</TourChip>}
      {bSet && bSet.set > 0 && (
        <TourWash on={`${bSet.set}/${bSet.of}`} className="ch-tour-wash--chip">
          <TourChip>
            B team <span className="ch-num">{bSet.set}</span> of <span className="ch-num">{bSet.of}</span>
          </TourChip>
        </TourWash>
      )}
      {data.rosterLimit && (
        <span data-ch-code={data.rosterLimit.over > 0 ? 'CH-16981' : undefined}>
          <TourChip tone={data.rosterLimit.over > 0 ? 'warn' : undefined}>
            <span className="ch-num">{data.rosterLimit.chip}</span>
          </TourChip>
        </span>
      )}
      {data.lineup.seen && (
        <TourChip>
          Seen by <span className="ch-num">{data.lineup.seen.by}</span> of <span className="ch-num">{data.lineup.seen.of}</span>
        </TourChip>
      )}
    </div>
  );

  const publishKey = (size?: 'lg') => (
    <Button data-ctl="CTL-P016-054" variant="primary" size={size} busy={publish.pending} disabled={(editable && !!block) || (busy && !publish.pending) || (published && !pending)} onClick={() => void publish.run()}>
      {published && !pending ? 'Published' : published ? 'Publish changes' : 'Publish lineup'}
    </Button>
  );
  const actions = editable ? (
    <>
      {dirty && (
        <Button data-ctl="CTL-P016-055" variant="secondary" busy={save.pending} disabled={busy && !save.pending} onClick={() => void save.run()}>
          Save draft
        </Button>
      )}
      <Button data-ctl="CTL-P016-056" variant="ghost" leftIcon={Lock} disabled={busy || set === 0} onClick={() => setAsking(true)}>
        Lock lineup
      </Button>
      {publishKey()}
    </>
  ) : lockedUnsent ? publishKey() : undefined;
  // The phone's keys are one bar at the foot, in reach of a thumb: where the lineup stands (or Save draft once it has
  // changed), Lock beside it, and Publish at the end.
  const bar = editable ? (
    <div className="ch-tour-lu-bar" role="group" aria-label="Lineup actions" data-ch-lineup-bar="">
      {dirty ? (
        <Button data-ctl="CTL-P016-057" variant="secondary" size="lg" busy={save.pending} disabled={busy && !save.pending} onClick={() => void save.run()}>
          Save draft
        </Button>
      ) : (
        <TourWash on={`${set}/${of}`} className="ch-tour-lu-bar__s">
          {setWords}
        </TourWash>
      )}
      <Button data-ctl="CTL-P016-058" variant="secondary" size="lg" leftIcon={Lock} disabled={busy || set === 0} onClick={() => setAsking(true)} aria={{ label: 'Lock lineup' }}>
        Lock
      </Button>
      {publishKey('lg')}
    </div>
  ) : lockedUnsent ? (
    <div className="ch-tour-lu-bar" role="group" aria-label="Lineup actions" data-ch-lineup-bar="">
      <span className="ch-tour-lu-bar__s">{setWords}</span>
      {publishKey('lg')}
    </div>
  ) : null;

  return (
    <TourMain view="lineup" phone={phone} labelledBy={TITLE_ID} className="ch-tour-lu">
      <TourPhoneTop phone={phone} title="Lineup" back={{ label: e.short, href: paths.desk(e.id) }} />
      <TourHead
        tightAlways
        id={TITLE_ID}
        phone={phone}
        crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-059" href={paths.desk(e.id)}>{e.name}</TourCrumb>}
        eyebrow={`${tourRange(e.startDate, e.endDate)} · ${e.name}`}
        title="Lineup"
        line={headLine}
        meta={meta}
        actions={phone ? undefined : actions}
      />
      <p className="ch-sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      {question}
      {overdue && data.lineup.locksAt && (
        <p className="ch-tour-lu-hint" data-ch-code="CH-16382">
          The lock time, {tourDayTime(data.lineup.locksAt, data.timezone)}, has passed. Lock the lineup now; it locks itself when round 1 starts.
        </p>
      )}
      {editable && clash && (
        <section className="ch-tour-lu-clash" role="alert" data-ch-code="CH-16383">
          <div>
            <b>This event changed while you were picking</b>
            <p className="ch-tour-lu-hint">Your picks are still here. Save them over the newer lineup, or open the newer one and leave yours.</p>
          </div>
          <div className="ch-tour-lu-clash__a">
            <Button data-ctl="CTL-P016-160" variant="secondary" busy={save.pending} disabled={clash === 'reading' || (busy && !save.pending)} onClick={() => void save.run(true)}>
              Save my picks
            </Button>
            <Button data-ctl="CTL-P016-161" variant="ghost" busy={clash === 'reading'} disabled={busy} onClick={readNewer}>
              Open the newer lineup
            </Button>
          </div>
        </section>
      )}
      {from && data.qualifier && from.placed.length > 0 && (
        <section className="ch-tour-lu-from" aria-labelledby="ch-tour-lu-from" data-ch-code="CH-16384">
          <div>
            <b id="ch-tour-lu-from">{data.qualifier.name}: the team is confirmed</b>
            <p className="ch-tour-lu-hint">
              {individual
                ? `Adds ${andList(from.placed.map((x) => player(x.playerId)?.first ?? 'a player'))}.`
                : `${andList(from.placed.map((x) => `${player(x.playerId)?.first ?? 'A player'} to ${whereWords(x.to as Parameters<typeof whereWords>[0]).toLowerCase()}`))}.`}
              {from.left.length > 0 && ` No open spot for ${andList(from.left.map((id) => player(id)?.first ?? 'a player'))}.`}
            </p>
          </div>
          <Button data-ctl="CTL-P016-165" variant="secondary" disabled={busy} onClick={usePicks}>
            Use the qualifier’s team
          </Button>
        </section>
      )}
      {swaps.length > 0 && (
        <p className="ch-tour-lu-hint" data-ch-lineup-swaps="">
          {`Swapped since it was locked: ${andList(swaps.map((x) => `${player(x.in)?.first ?? 'a player'} for ${player(x.out)?.first ?? 'a player'} in ${pluralWord(x.rounds.length, 'round')} ${andList(x.rounds.map(String))}`))}.`}
        </p>
      )}
      {editable && data.errors.qualifier && (
        <InlineNotice code="CH-16385" title="The qualifier’s team didn’t load" body="You can still set the lineup by hand." onRetry={refresh} retrying={refreshing} />
      )}
      <ListPresence>
        {editable && block && (individual ? set === bHeld : set < of) && roster.length > 0 ? (
          <PresenceRow as="div" key="hint">
            <p className="ch-tour-lu-hint" data-ch-lineup-hint="">
              {block}
              {individual && bHeld > 0 && ' An individual event doesn’t count the B team.'}
            </p>
          </PresenceRow>
        ) : editable && short && !block ? (
          <PresenceRow as="div" key="hint">
            <p className="ch-tour-lu-hint">{short}</p>
          </PresenceRow>
        ) : null}
      {data.errors.roster || roster.length === 0 ? (
        <PresenceRow as="div" key="none">
        {data.errors.roster ? (
          <InlineNotice code="CH-16262" title="The roster didn’t load" body="Nothing has changed. Try again." onRetry={refresh} retrying={refreshing} />
        ) : (
          <div className="ch-br-empty"><EmptyState size="page" kind="first-run" code="CH-16362" title="No players on the roster" body="Add players to your roster, then build the lineup from them." action={<Button data-ctl="CTL-P016-060" href="/golf/dashboard/roster">Open the roster</Button>} /></div>
        )}
        </PresenceRow>
      ) : (
        <PresenceRow as="div" key="body" className="ch-tour-lu-body">
          {/* A warning that comes with a pick rises in, and one the next pick settles fades. */}
          <ListPresence>
          {notes.length > 0 && (
            <PresenceRow as="div" key="notes">
              <ul className="ch-tour-lu-notes" aria-label="Lineup warnings">
                <ListPresence>
                  {notes.map((n) => (
                    <PresenceRow key={`${n.playerId}:${n.tone}`} className={'ch-tour-lu-note is-' + n.tone} data-ch-code="CH-16363">
                      {n.text}
                    </PresenceRow>
                  ))}
                </ListPresence>
              </ul>
            </PresenceRow>
          )}
          {offerB && (
            <PresenceRow as="div" key="team">
            <Segmented<'A' | 'B'>
              label="Team"
              value={squad}
              onChange={setSquad}
              options={[
                { value: 'A', label: 'A team' },
                { value: 'B', label: 'B team' },
              ]}
            />
            </PresenceRow>
          )}
          <PresenceRow as="div" key="cols" className="ch-tour-lu-cols">
            <div className="ch-tour-lu-col">
              {showB && draft.b ? (
                <BTeam
                  b={draft.b}
                  roster={roster}
                  draft={draft}
                  availability={availability}
                  stats={stats}
                  editable={editable}
                  busy={busy}
                  move={move}
                  name={(id) => player(id)?.first ?? 'player'}
                />
              ) : (
              <>
              {(!individual || spots.set > 0) && (
              <TourCard id="ch-tour-lu-slots" icon={Users} rank="lead" title="Playing" count={`${spots.set} of ${spots.of} spots set`}>
                <SectionBoundary surface="tournaments.lineup.slots" label="Playing" code="CH-16294">
                  <ol className="ch-tour-lu-slots">
                    {/* MO-10: each spot owns its wash (TourWash), so the spot a player took is the one washed; a swap washes both. */}
                    {draft.slots.map((id, i) => (
                      <TourWash key={i} as="li" on={id} className="ch-tour-lu-slot">
                        <span className="ch-tour-lu-slot__n ch-num" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div className="ch-tour-lu-slot__who">
                          <Select
                            label={`Spot ${i + 1}`}
                            value={id ?? EMPTY}
                            disabled={!editable || busy}
                            onChange={(v) => (v ? move(v, { kind: 'slot', slot: i + 1 }) : id && move(id, { kind: 'bench' }))}
                            options={[{ value: EMPTY, label: 'Empty' }, ...roster.map((p) => ({ value: p.id, label: optionLabel(p, draft, availability.get(p.id) ?? p.availability) }))]}
                          />
                          {id && <Form candidate={stats.get(id)} />}
                        </div>
                        {editable && id && <IconButton data-ctl="CTL-P016-061" icon={X} label={`Take ${player(id)?.first ?? 'player'} out of spot ${i + 1}`} onClick={() => move(id, { kind: 'bench' })} />}
                      </TourWash>
                    ))}
                  </ol>
                </SectionBoundary>
              </TourCard>
              )}
              <TourCard id="ch-tour-lu-extra" icon={UserPlus} title={individual ? 'Players' : 'Alternate and individuals'} note={individual ? 'Everyone plays for themselves; there is no team score' : 'The alternate is next in; individuals play for themselves and never count toward the team'}>
                <SectionBoundary surface="tournaments.lineup.extra" label="Alternate and individuals" code="CH-16294">
                  <div className="ch-tour-lu-extra">
                    {(!individual || draft.alternate) && (
                    <TourWash as="div" on={draft.alternate} className="ch-tour-lu-extra__row">
                      <span className="ch-tour-lu-lbl">Alternate</span>
                      <Select
                        label="Alternate"
                        value={draft.alternate ?? EMPTY}
                        disabled={!editable || busy}
                        onChange={(v) => (v ? move(v, { kind: 'alternate' }) : draft.alternate && move(draft.alternate, { kind: 'bench' }))}
                        options={[{ value: EMPTY, label: 'None' }, ...roster.map((p) => ({ value: p.id, label: optionLabel(p, draft, availability.get(p.id) ?? p.availability) }))]}
                      />
                    </TourWash>
                    )}
                    <div className="ch-tour-lu-extra__row">
                      <span className="ch-tour-lu-lbl">{individual ? 'Playing' : 'Individuals'}</span>
                      <div className="ch-tour-lu-extra__ind">
                        {draft.individuals.length === 0 && <span className="ch-tour-lu-muted">None</span>}
                        {/* A player added or taken out arrives and leaves in place, and the names beside them close up. */}
                        <ListPresence>
                        {draft.individuals.map((id) => (
                          <PresenceRow as="div" key={id} className="ch-tour-lu-pill">
                            {player(id)?.name ?? 'Player'}
                            {editable && <IconButton data-ctl="CTL-P016-062" icon={X} label={`Take ${player(id)?.first ?? 'player'} out of the individuals`} onClick={() => move(id, { kind: 'bench' })} />}
                          </PresenceRow>
                        ))}
                        </ListPresence>
                        {editable && (
                          <Select
                            label="Add an individual"
                            value={EMPTY}
                            disabled={busy}
                            onChange={(v) => v && move(v, { kind: 'individual' })}
                            options={[{ value: EMPTY, label: 'Add an individual' }, ...roster.filter((p) => !whereIs(draft, p.id)).map((p) => ({ value: p.id, label: p.name }))]}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </SectionBoundary>
              </TourCard>
              </>
              )}
            </div>
            <div className="ch-tour-lu-col ch-tour-lu-side">
              {!showB && <PickedForm ids={individual ? draft.individuals : draft.slots.filter((x): x is string => !!x)} stats={stats} first={(id) => player(id)?.first ?? 'Player'} course={null} phone={phone} />}
              <TourCard id="ch-tour-lu-roster" icon={Contact} title="Roster" note="Form is the last five team rounds; counts is how often a score counted">
                <SectionBoundary surface="tournaments.lineup.roster" label="Roster" code="CH-16294">
                  <ul className="ch-tour-lu-roster">
                    {roster.map((p) => {
                      const c = stats.get(p.id);
                      const w = whereIs(draft, p.id);
                      const target: LineupTarget | null = individual && !showB ? { kind: 'individual' } : nextOpen(draft, showB ? 'B' : 'A');
                      return (
                        <li key={p.id} className="ch-tour-lu-r">
                          <Avatar name={p.name} size="sm" />
                          <div className="ch-tour-lu-r__who">
                            <div className="ch-tour-lu-r__n">
                              <span>
                                {p.name} <span className="ch-tour-lu-muted">· {p.year}</span>
                              </span>
                              {(availability.get(p.id) ?? p.availability) !== 'available' && <TourChip tone="warn">{availabilityLabel(availability.get(p.id) ?? p.availability)}</TourChip>}
                            </div>
                            <Form candidate={c} showCourse />
                          </div>
                          {/* MO-10: washed on where the player is (not the key's label), so a full lineup's "Full" keys stay still. */}
                          <TourWash as="div" on={w ? whereWords(w) : null} className="ch-tour-lu-r__act">
                            {w ? (
                              <TourChip tone="ok">{whereWords(w)}</TourChip>
                            ) : (
                              editable && (
                                <Button data-ctl="CTL-P016-063" size="sm" leftIcon={UserPlus} disabled={busy || !target} onClick={() => target && move(p.id, target)}>
                                  {target ? 'Add' : 'Full'}
                                </Button>
                              )
                            )}
                          </TourWash>
                        </li>
                      );
                    })}
                  </ul>
                </SectionBoundary>
              </TourCard>
            </div>
          </PresenceRow>
          </ListPresence>
        </PresenceRow>
      )}
      </ListPresence>
      {phone && bar}
      <Modal
        head="large"
        code="CH-16560"
        open={asking}
        onClose={() => setAsking(false)}
        width={440}
        icon={Lock}
        title="Lock the lineup?"
        description={`${placedIds(draft).length ? individual ? `${plural(set, 'player is', 'players are')} entered. ` : `${set} of ${of} spots are set. ` : ''}Once it is locked, ${individual ? 'players can’t be added or swapped' : 'a change is a substitution made round by round'}. This can’t be undone from here.`}
        footer={
          <>
            <Button data-ctl="CTL-P016-064" variant="ghost" onClick={() => setAsking(false)}>
              Keep editing
            </Button>
            <Button data-ctl="CTL-P016-065"
              variant="primary"
              busy={lock.pending}
              onClick={() => {
                setAsking(false);
                haptic('warning');
                void lock.run();
              }}
            >
              Lock lineup
            </Button>
          </>
        }
      />
    </TourMain>
  );
}

/** The lineup as it is picked, in figures: each player's average over their last team rounds, and the rounds they have at this course. */
function PickedForm({ ids, stats, first, course, phone }: { ids: readonly string[]; stats: ReadonlyMap<string, ChTourCandidate>; first: (id: string) => string; course: string | null; phone: boolean }) {
  const f = lineupForm(ids, stats);
  if (f.rows.length < 2 || f.average == null) return null;
  const low = f.rows.reduce((a, r) => (r.average < a.average ? r : a));
  return (
    <TourCard id="ch-tour-lu-form" icon={ChartColumn} title="This lineup" count={`${f.rows.length} with scores`}>
      <LeadFigure value={perRound(f.average)} unit="To par, average of their last five">
        {f.course.rounds > 0 ? `${f.course.players} of ${ids.length} have played ${course ?? 'this course'}${f.course.average != null ? `, averaging ${perRound(f.course.average)}` : ''}` : course ? `Nobody picked has a round at ${course} yet` : null}
      </LeadFigure>
      <ParChart
        label="Each picked player’s average to par over their last five team rounds"
        height={phone ? 110 : 118}
        groups={f.rows.map((r) => ({ key: r.playerId, name: first(r.playerId), label: `${first(r.playerId)}: ${perRound(r.average)} over ${plural(r.rounds, 'round')}`, bars: [{ key: r.playerId, value: r.average, text: perRound(r.average), mark: r === low }] }))}
      />
    </TourCard>
  );
}

/**
 * F-05: the B team's spots and alternate. A B player plays as an individual (stored as one, squad B), so the B team's
 * scores never count in the team's record or its stats (D-92); the spots keep the order the coach set.
 */
function BTeam({
  b,
  roster,
  draft,
  availability,
  stats,
  editable,
  busy,
  move,
  name,
}: {
  b: NonNullable<LineupDraft['b']>;
  roster: ChTourPlayer[];
  draft: LineupDraft;
  availability: ReadonlyMap<string, ChTourCandidate['availability']>;
  stats: ReadonlyMap<string, ChTourCandidate>;
  editable: boolean;
  busy: boolean;
  move: (playerId: string, to: LineupTarget) => void;
  name: (id: string) => string;
}) {
  const set = b.slots.filter(Boolean).length;
  const options = (empty: string) => [{ value: EMPTY, label: empty }, ...roster.map((p) => ({ value: p.id, label: optionLabel(p, draft, availability.get(p.id) ?? p.availability) }))];
  return (
    <TourCard id="ch-tour-lu-b" icon={Users} title="B team" note={`${set} of ${b.slots.length} spots set. The B team plays as individuals: its scores never count in the team’s record.`}>
      <ol className="ch-tour-lu-slots" data-ch-squad="B">
        {b.slots.map((id, i) => (
          <TourWash key={i} as="li" on={id} className="ch-tour-lu-slot">
            <span className="ch-tour-lu-slot__n ch-num" aria-hidden="true">
              {i + 1}
            </span>
            <div className="ch-tour-lu-slot__who">
              <Select
                label={`B spot ${i + 1}`}
                value={id ?? EMPTY}
                disabled={!editable || busy}
                onChange={(v) => (v ? move(v, { kind: 'bslot', slot: i + 1 }) : id && move(id, { kind: 'bench' }))}
                options={options('Empty')}
              />
              {id && <Form candidate={stats.get(id)} />}
            </div>
            {editable && id && <IconButton data-ctl="CTL-P016-066" icon={X} label={`Take ${name(id)} out of B spot ${i + 1}`} onClick={() => move(id, { kind: 'bench' })} />}
          </TourWash>
        ))}
      </ol>
      <div className="ch-tour-lu-extra">
        <TourWash as="div" on={b.alternate} className="ch-tour-lu-extra__row">
          <span className="ch-tour-lu-lbl">B alternate</span>
          <Select
            label="B alternate"
            value={b.alternate ?? EMPTY}
            disabled={!editable || busy}
            onChange={(v) => (v ? move(v, { kind: 'balternate' }) : b.alternate && move(b.alternate, { kind: 'bench' }))}
            options={options('None')}
          />
        </TourWash>
      </div>
    </TourCard>
  );
}

const optionLabel = (p: ChTourPlayer, d: LineupDraft, a: ChTourCandidate['availability']) => {
  const w = whereWords(whereIs(d, p.id));
  const bits = [p.name, w, a === 'available' ? '' : availabilityLabel(a).toLowerCase()].filter(Boolean);
  return bits.join(' · ');
};

function availabilityLabel(a: ChTourCandidate['availability']): string {
  return a === 'injured' ? 'Injured' : a === 'academic' ? 'Out for academics' : a === 'not_travelling' ? 'Not travelling' : 'Available';
}

/** A player's last five team rounds (signed to par, with whether each counted), how often they count, and their course record. */
function Form({ candidate: c, showCourse = false }: { candidate: ChTourCandidate | undefined; showCourse?: boolean }) {
  if (!c) return null;
  const spoken = c.form.map((f) => `${formatToPar(f.toPar)} ${f.counted == null ? '' : f.counted ? 'counted' : 'did not count'}`.trim()).join(', ');
  return (
    <div className="ch-tour-lu-form-line">
      {c.form.length > 0 ? (
        <span className="ch-tour-lu-strip" role="img" aria-label={`Last ${c.form.length} rounds: ${spoken}`}>
          {c.form.map((f) => (
            <span key={f.roundId} className={'ch-num' + (f.counted === false ? ' is-out' : '') + (f.toPar != null && f.toPar < 0 ? ' ch-tour-under' : '')}>
              {formatToPar(f.toPar)}
            </span>
          ))}
        </span>
      ) : (
        <span className="ch-tour-lu-muted">No team rounds yet</span>
      )}
      <span className="ch-tour-lu-muted">{c.chance ? CHANCE_WORDS[c.chance] : c.countRounds > 0 ? 'Counts: not enough rounds yet' : ''}</span>
      {showCourse && c.course.rounds > 0 && (
        <span className="ch-tour-lu-muted">
          {plural(c.course.rounds, 'round')} here{c.course.avgToPar != null ? `, ${formatToPar(c.course.avgToPar)} avg` : ''}
        </span>
      )}
    </div>
  );
}
