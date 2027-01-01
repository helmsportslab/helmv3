'use client';

import { ChevronDown, Link2, UserX } from 'lucide-react';
import { useSheet } from './use-sheet';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { useRouter } from 'next/navigation';
import { dismissTournamentLink, enterTournamentScore, linkTournamentRound, restoreTournamentLink, type TourScoreNow } from '@/app/golf/actions/tournaments';
import { useAction } from '../../lib/use-action';
import { plural, pluralWord } from '../../lib/plural';
import { useRefresh } from '../../lib/use-refresh';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ConfirmAction } from '../../ui/ConfirmAction';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { InlineNotice } from '../../ui/Notices';
import { Select } from '../../ui/Select';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { formatToPar, tourDay } from './format';
import { CONFIDENCE_WORDS, dayMismatch, openCandidates, PICK_WORDS, roundOption, startingPick, sureMatches, type ChSureLink } from './link-model';
import { HEAD_LINE, TourCard, TourChip, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, useTourPhone } from './parts';
import { TourBars } from './TourBars';
import { useTourPaths } from './paths';
import '../../styles/tournaments-season.css';
import type { ChTourAsideRound, ChTourLinkCandidate, ChTourLinksData, ChTourPlayer, LinkInboxProps } from './types';
import '../../styles/tournaments-review.css';

const TITLE_ID = 'ch-tour-links-title';
/** How many of the three notches a match fills. */
const SURE = { high: 3, medium: 2, low: 1 } as const;
const NONE = '';

/**
 * The round link inbox (plan 4.33, 5.12): GolfHelm rounds logged as tournament rounds, each with the event round it most
 * likely belongs to and how sure that match is, and the lineup players who have no round for a round that has started.
 * Coach only. Link writes `linkTournamentRound` (the same row the desk reads, so Fairway and Clubhouse agree) and "Not a
 * tournament round" writes `dismissTournamentLink`, undone by its toast or later from the set aside list
 * (`restoreTournamentLink`); none of them changes the player's round itself (D-82). A row leaves the
 * list the moment its write lands: it fades and the rows below close up (ui/ListPresence). "Link 8 sure matches" links every row with the same day and course and only one round it
 * can be, with an Undo (TRN-C67); it never replaces a saved score, and two close matches stay the coach's call.
 */
export function LinkInbox({ data, load, phone: forced }: LinkInboxProps) {
  const phone = useTourPhone(forced);
  return tourGate(load, {
    loading: () => (
      <TourLoading view="links" phone={phone} title="Link rounds" className="ch-tour-rev">
        <TourBars view="links" phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="links" phone={phone} id={TITLE_ID} eyebrow="Tournaments" title="Link rounds" className="ch-tour-rev" />,
    ready: () => <LinkInboxPage data={data} phone={phone} />,
  });
}

function LinkInboxPage({ data, phone }: { data: ChTourLinksData; phone: boolean }) {
  const paths = useTourPaths();
  const { refresh, refreshing } = useRefresh();
  // Rows that left in this session (linked or dismissed); the server re-read follows each write.
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const leave = (roundId: string) => setGone((g) => new Set(g).add(roundId));
  const rows = useMemo(() => openCandidates(data.candidates, gone), [data.candidates, gone]);
  const [changed, setChanged] = useState<ReadonlySet<string>>(() => new Set());
  const sure = useMemo(() => sureMatches(rows, data.events, changed), [rows, data.events, changed]);
  const all = useSureLinks(setGone);
  // Rounds put back in this session, so a row leaves the set aside list at once; dismissing it again takes it off this list.
  const [back, setBack] = useState<ReadonlySet<string>>(() => new Set());
  const putBack = usePutBack((roundId) => {
    setGone((g) => without(g, roundId));
    setBack((b) => new Set(b).add(roundId));
  });
  const setAside = (c: ChTourLinkCandidate) => {
    leave(c.roundId);
    setBack((b) => without(b, c.roundId));
  };
  const aside = (data.aside ?? []).filter((r) => !back.has(r.roundId));
  // Still set aside, but the round itself no longer reads (its player has left the team): said, never dropped.
  const unseen = data.aside ? Math.max(0, data.dismissed - data.aside.length) : 0;
  const player = (id: string) => data.players.find((p) => p.id === id);
  const eventName = (id: string) => data.events.find((e) => e.id === id)?.name ?? 'an event';

  return (
    <TourMain view="links" phone={phone} labelledBy={TITLE_ID} className={'ch-tour-rev ch-tour-links'}>
      <TourPhoneTop phone={phone} title="Link rounds" back={{ label: 'Tournaments', href: paths.home() }} />
      {/* The phone's back label already says Tournaments, as on New event (F-0054). */}
      <TourHead tightAlways id={TITLE_ID} phone={phone} crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-067" href={paths.home()} />} eyebrow={phone ? undefined : 'Tournaments'} title="Link rounds" line={HEAD_LINE.links} />
      <div className="ch-tour-links-body">
        <TourCard id="ch-tour-links-rounds" icon={Link2} rank="lead" title="Rounds to link" count={data.errors.candidates ? undefined : `${rows.length} ${pluralWord(rows.length, 'round')}`}
          actions={
            sure.length > 1 || all.pending ? (
              <Button data-ctl="CTL-P016-174" variant="secondary" size="sm" busy={all.pending} onClick={() => void all.link(sure)}>
                {`Link ${plural(sure.length, 'sure match', 'sure matches')}`}
              </Button>
            ) : undefined
          }
        >
          {data.errors.candidates ? (
            <InlineNotice code="CH-16238" title="The rounds didn’t load" body="Nothing has changed. Try again." onRetry={refresh} retrying={refreshing} />
          ) : (
            <ul className="ch-tour-links-list">
              <ListPresence>
              {/* The line for an empty list takes the last row's place in the list, so that row fades like the others. */}
              {rows.length === 0 && (
                <PresenceRow key="none">
                  <EmptyState compact kind="first-run" code="CH-16338" title="No rounds to link" body="A GolfHelm round logged as a tournament round shows here with the event it probably belongs to." />
                </PresenceRow>
              )}
              {rows.map((c) => (
                <LinkRow key={c.roundId} candidate={c} player={player(c.playerId)} events={data.events} phone={phone} eventName={eventName} busyAll={all.pending} onChanged={() => setChanged((x) => new Set(x).add(c.roundId))} onDone={() => leave(c.roundId)} onAside={() => setAside(c)} onUndoAside={(name) => void putBack.run(c.roundId, name)} />
              ))}
              </ListPresence>
            </ul>
          )}
        </TourCard>
        {data.missing.length > 0 && (
          <TourCard id="ch-tour-links-missing" icon={UserX} title="Lineup players with no round" note="A round has started and they have no score yet">
            <ul className="ch-tour-links-miss">
              {data.missing.map((m) => (
                <li key={`${m.eventId}:${m.roundNumber}:${m.playerId}`} className="ch-tour-links-miss__row">
                  <span>
                    {player(m.playerId)?.name ?? 'A player'} <span className="ch-tour-links-muted">· {eventName(m.eventId)} · R{m.roundNumber}</span>
                  </span>
                  <Button data-ctl="CTL-P016-068" size="sm" href={paths.live(m.eventId, m.roundNumber)}>
                    Enter a score
                  </Button>
                </li>
              ))}
            </ul>
          </TourCard>
        )}
        {data.errors.aside ? (
          <InlineNotice code="CH-16239" title="The rounds you set aside didn’t load" body="They are still set aside. Try again." onRetry={refresh} retrying={refreshing} />
        ) : (
          <ListPresence>
            {aside.length + unseen > 0 && (
              <PresenceRow as="div" key="aside">
                <AsideRounds rounds={aside} unseen={unseen} player={player} busy={putBack.pending} onPutBack={(r, name) => void putBack.run(r.roundId, name)} />
              </PresenceRow>
            )}
          </ListPresence>
        )}
      </div>
    </TourMain>
  );
}

const without = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set].filter((x) => x !== id));

/** The way back from "Not a tournament round": the toast's Undo and the set aside list's Put back are the same write. */
function usePutBack(onBack: (roundId: string) => void) {
  const router = useRouter();
  return useAction<[string, string], null>(
    'tournaments.restoreLink',
    async (roundId) => {
      const res = await restoreTournamentLink(roundId);
      if (res.success) {
        onBack(roundId);
        router.refresh();
      }
      return res;
    },
    (_, name) => ({ done: `${name}’s round is no longer set aside`, failed: `Couldn’t put ${name}’s round back`, hint: 'It is still set aside. Try again.', code: 'CH-16041' }),
    (result, copy) => (result.success ? copy : { ...copy, hint: result.error ?? copy.hint }),
  );
}

/** The rounds the coach set aside, closed until asked for: each says whose it is and can be put back. */
function AsideRounds({ rounds, unseen, player, busy, onPutBack }: { rounds: readonly ChTourAsideRound[]; unseen: number; player: (id: string) => ChTourPlayer | undefined; busy: boolean; onPutBack: (r: ChTourAsideRound, name: string) => void }) {
  return (
    <details className="ch-tour-links-aside">
      <summary data-ctl="CTL-P016-175">
        {plural(rounds.length + unseen, 'round')} set aside as not a tournament round
        <Icon icon={ChevronDown} size={16} />
      </summary>
      <ul className="ch-tour-links-miss">
        <ListPresence>
        {rounds.map((r) => {
          const p = player(r.playerId);
          return (
            <PresenceRow key={r.roundId} className="ch-tour-links-miss__row">
              <span>
                {p?.name ?? 'A player'}{' '}
                <span className="ch-tour-links-muted">
                  · {tourDay(r.date)}
                  {r.courseName ? ` · ${r.courseName}` : ''} · <span className="ch-num">{r.score}</span> (<span className="ch-num">{formatToPar(r.toPar)}</span>)
                </span>
              </span>
              <Button data-ctl="CTL-P016-176" size="sm" disabled={busy} aria={{ label: `Put back ${p?.name ?? 'the player'}’s round of ${tourDay(r.date)}` }} onClick={() => onPutBack(r, p?.first ?? 'the player')}>
                Put back
              </Button>
            </PresenceRow>
          );
        })}
        </ListPresence>
      </ul>
      {unseen > 0 && (
        <p className="ch-tour-links-muted ch-tour-links-aside__unseen">
          {rounds.length ? `${unseen} more ${unseen === 1 ? 'is' : 'are'}` : unseen === 1 ? 'It is' : 'They are'} still set aside but can’t be shown, because you can no longer see {unseen === 1 ? 'that player’s' : 'those players’'} rounds.
        </p>
      )}
    </details>
  );
}

/** Links every sure row, one after the other, and offers the way back: Undo takes off exactly the links it made. */
function useSureLinks(setGone: Dispatch<SetStateAction<ReadonlySet<string>>>) {
  const router = useRouter();
  const toast = useToast();
  const undo = useAction<[ChSureLink[]], number>(
    'tournaments.unlinkSure',
    async (links) => {
      const back = await eachLink(links, (l) => enterTournamentScore(l.roundEventId, l.playerId, {}, { clear: true, keepNote: true, seen: { total: null, status: 'ok', roundId: l.roundId } }));
      setGone((g) => new Set([...g].filter((id) => !back.some((l) => l.roundId === id))));
      router.refresh();
      return back.length === links.length ? { success: true as const, data: back.length } : { success: false as const, data: links.length - back.length };
    },
    (links) => ({ done: `${plural(links.length, 'round')} unlinked`, failed: 'Couldn’t unlink every round', hint: 'Open the event to take the rest off.', code: 'CH-16040', retry: false }),
    (result, copy) => (result.success || !result.data ? copy : { ...copy, failed: `Couldn’t unlink ${plural(result.data, 'round')}` }),
  );
  const link = useAction<[ChSureLink[]], null>(
    'tournaments.linkSure',
    async (links) => {
      const made = await eachLink(links, (l) => linkTournamentRound(l.roundEventId, l.playerId, l.roundId, false));
      if (!made.length) return { success: false as const };
      setGone((g) => new Set([...g, ...made.map((l) => l.roundId)]));
      router.refresh();
      const left = links.length - made.length;
      toast({
        title: `${plural(made.length, 'round')} linked`,
        body: left ? `${left} couldn’t be linked and ${left === 1 ? 'is' : 'are'} still in the list. Link ${left === 1 ? 'it' : 'them'} one at a time to see why.` : undefined,
        replace: 'tour-link-sure',
        action: { label: 'Undo', run: () => void undo.run(made) },
      });
      return { success: true as const, data: null };
    },
    () => ({ done: '', failed: 'Couldn’t link the sure matches', hint: 'Nothing was changed. Link one round to see why.', code: 'CH-16040' }),
  );
  return { link: link.run, pending: link.pending || undo.pending };
}

/** The links whose write landed. One that is refused is passed over; a lost connection ends the run there. */
async function eachLink(links: readonly ChSureLink[], write: (l: ChSureLink) => Promise<{ success: boolean }>): Promise<ChSureLink[]> {
  const landed: ChSureLink[] = [];
  for (const l of links) {
    try {
      if ((await write(l)).success) landed.push(l);
    } catch {
      break;
    }
  }
  return landed;
}

function LinkRow({
  candidate: c,
  player,
  events,
  phone,
  eventName,
  busyAll,
  onChanged,
  onDone,
  onAside,
  onUndoAside,
}: {
  candidate: ChTourLinkCandidate;
  player: ChTourPlayer | undefined;
  events: ChTourLinksData['events'];
  phone: boolean;
  eventName: (id: string) => string;
  /** The sure matches are being linked: this row waits. */
  busyAll: boolean;
  /** The coach has picked for this row, so it is no longer one of the sure matches. */
  onChanged: () => void;
  onDone: () => void;
  /** Set aside as not a tournament round. */
  onAside: () => void;
  /** Undo of that, by the player's name. */
  onUndoAside: (name: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const start = startingPick(c, events);
  const [eventId, setEventId] = useState(start?.eventId ?? c.suggestion?.eventId ?? NONE);
  const [roundEventId, setRoundEventId] = useState(start?.roundEventId ?? NONE);
  const event = events.find((e) => e.id === eventId);
  const name = player?.first ?? 'the player';
  const conf = c.suggestion ? CONFIDENCE_WORDS[c.suggestion.confidence] : null;
  const pickedRound = event?.rounds.find((r) => r.roundEventId === roundEventId);

  const wrongDay = dayMismatch(c, pickedRound, (d) => tourDay(d));
  // What the player already has for the picked round: the link never takes its place until the coach says so.
  const taken = useSheet<TourScoreNow>();

  const link = useAction<[boolean], null>(
    'tournaments.link',
    async (replace) => {
      const res = await linkTournamentRound(roundEventId, c.playerId, c.roundId, replace);
      if (res.success) {
        taken.hide();
        onDone();
        router.refresh();
      } else if ('now' in res) {
        taken.show(res.now);
        return { success: false as const, error: 'ask' };
      } else taken.hide();
      return res;
    },
    () => ({ done: `Linked ${name}’s round to ${eventName(eventId)}`, failed: `Couldn’t link ${name}’s round`, hint: 'Nothing was changed. Try again.', code: 'CH-16038', about: `round link ${c.roundId}` }),
    (result, copy) => (result.success ? copy : result.error === 'ask' ? { ...copy, quiet: true } : { ...copy, hint: result.error ?? copy.hint }),
  );
  const dismiss = useAction<[], null>(
    'tournaments.dismissLink',
    async () => {
      const res = await dismissTournamentLink(c.roundId);
      if (res.success) {
        onAside();
        router.refresh();
        toast({ title: `${name}’s round won’t be suggested again`, replace: 'tour-link-aside', action: { label: 'Undo', run: () => onUndoAside(name) } });
      }
      return res;
    },
    () => ({ done: '', failed: `Couldn’t dismiss ${name}’s round`, hint: 'Nothing was changed. Try again.', code: 'CH-16039', about: `round link ${c.roundId}` }),
    (result, copy) => (result.success ? copy : { ...copy, hint: result.error ?? copy.hint }),
  );
  const busy = link.pending || dismiss.pending || busyAll;
  // L-033: a row that starts on a suggestion says it in one line, and the pickers wait behind Change, so 79 rounds are not 79
  // stacks of four controls. A row with no suggestion keeps the pickers and Link round behind one "Link to an event…". Closed, they stay in the page.
  const pickers = (
    <div className="ch-tour-links-row__sel">
      <Select
        label={`Event for ${name}’s round`}
        value={eventId}
        disabled={busy}
        onChange={(v) => {
          setEventId(v);
          setRoundEventId(NONE);
          onChanged();
        }}
        options={[{ value: NONE, label: 'Pick an event' }, ...events.map((e) => ({ value: e.id, label: e.name }))]}
      />
      <Select
        label={`Round for ${name}’s round`}
        value={roundEventId}
        disabled={busy || !event}
        onChange={(v) => {
          setRoundEventId(v);
          onChanged();
        }}
        options={[{ value: NONE, label: event ? 'Pick a round' : 'Pick an event first' }, ...(event?.rounds ?? []).map((r) => ({ value: r.roundEventId, label: roundOption(r, (d) => tourDay(d)) }))]}
      />
    </div>
  );

  const linkButton = (
    <Button data-ctl="CTL-P016-069" variant="secondary" size="sm" busy={link.pending} disabled={!roundEventId || dismiss.pending || busyAll} onClick={() => void link.run(false)}>
      Link round
    </Button>
  );

  return (
    <PresenceRow className={'ch-tour-links-row' + (phone ? ' is-phone' : '')} data-ch-link-round={c.roundId}>
      <div className="ch-tour-links-row__who">
        {!phone && <Avatar name={player?.name ?? 'Player'} size="sm" />}
        <div>
          <div className="ch-tour-links-row__n">{player?.name ?? 'A player'}</div>
          <div className="ch-tour-links-muted">
            {tourDay(c.date)}
            {c.courseName ? ` · ${c.courseName}` : ''} · <span className="ch-num">{c.score}</span> (<span className="ch-num">{formatToPar(c.toPar)}</span>)
            {c.holes != null ? ` · ${plural(c.holes, 'hole')}` : ''}
          </div>
        </div>
      </div>
      <div className="ch-tour-links-row__pick">
        {conf && c.suggestion && (
          <div className="ch-tour-links-row__sug">
            {c.suggestion.ambiguous ? (
              <TourChip>{PICK_WORDS}</TourChip>
            ) : (
              <>
                <TourChip tone={c.suggestion.confidence === 'high' ? 'ok' : undefined}>
                  <span className="ch-tour-sure" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <i key={i} className={i < SURE[c.suggestion!.confidence] ? 'is-in' : undefined} />
                    ))}
                  </span>
                  {conf.label} match
                </TourChip>
                <span className="ch-tour-links-muted">{conf.why}</span>
              </>
            )}
          </div>
        )}
        {start ? (
          <details className="ch-tour-links-row__more">
            <summary data-ctl="CTL-P016-070" className="ch-tour-links-row__to">
              <span className="ch-tour-links-muted">
                Links to <b>{eventName(eventId)}</b>
                {pickedRound ? <span className="ch-tour-links-muted"> · {roundOption(pickedRound, (d) => tourDay(d))}</span> : null}
              </span>
              <span className="ch-tour-links-row__n ch-tour-links-row__chg">Change</span>
            </summary>
            {pickers}
          </details>
        ) : (
          <details className="ch-tour-links-row__more">
            <summary data-ctl="CTL-P016-071" className="ch-tour-links-row__to">
              <span className="ch-tour-links-row__n ch-tour-links-row__chg">Link to an event…</span>
            </summary>
            {pickers}
            <div className="ch-tour-links-row__act">{linkButton}</div>
          </details>
        )}
        {wrongDay && (
          <p className="ch-field__help" role="status">
            {wrongDay}
          </p>
        )}
      </div>
      <ConfirmAction
        open={taken.open}
        onClose={taken.hide}
        title={`Replace ${name}’s score?`}
        body={`${name} already has ${taken.value?.total != null ? taken.value.total : 'a round'}${taken.value?.roundId ? ' from another logged round' : ''} for ${pickedRound ? `round ${pickedRound.number}` : 'that round'}. Linking puts ${c.score} in its place.`}
        confirm={`Use ${c.score}`}
        destructive={false}
        busy={link.pending}
        onConfirm={() => void link.run(true)}
      />
      <div className="ch-tour-links-row__act">
        {start && linkButton}
        <Button data-ctl="CTL-P016-072" variant="ghost" size="sm" busy={dismiss.pending} disabled={link.pending || busyAll} onClick={() => void dismiss.run()}>
          Not a tournament round
        </Button>
      </div>
    </PresenceRow>
  );
}
