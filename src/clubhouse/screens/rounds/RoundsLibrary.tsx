'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight, Flag, Plus, ScrollText, Trash2, TriangleAlert } from 'lucide-react';
import { countsTowardAverage, type ChLibraryRound, type ChRoundsLibrary, type ChUnfinishedRound } from '../../data/rounds-shape';
import { formatFixed } from '../../lib/format';
import { normalise, useAction } from '../../lib/use-action';
import { useChSessionState } from '../../lib/session-state';
import { useLastGood } from '../../lib/use-last-good';
import { useChPhone } from '../../lib/use-phone';
import { RovingRows } from '../../ui/RovingRows';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { useRefresh } from '../../lib/use-refresh';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { useContextMenu } from '../../ui/ContextMenu';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { SwipeRow } from '../../ui/SwipeRow';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { SearchField } from '../../ui/SearchField';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { Tooltip } from '../../ui/Tooltip';
import { monthLabel, MonthSpark, RoundRow, SeasonCard, shortDay, UnfinishedCard } from './parts';
import { noteOpenedFromLibrary } from './return-state';
import { COUNTED_ROLL_DELAY_MS, useCountedRise, useNewCounted } from './counted-rise';
import { DigitRoll } from '../../ui/DigitRoll';
import { ShowEarlier, useRoundWindow } from './round-window';
import { LIVE_ROUNDS_WRITES, type ChRoundsWrites } from './writes';
import { pluralWord } from '../../lib/plural';
import { browserSharePorts, type LiveSharePorts } from '../../live/share-ports';
import { useRoundSharing } from './track/LiveShareSheet';
import { LargeTitle } from '../../ui/LargeTitle';
import { courseHref, groupCourseRounds } from '../../data/course-key';
import { ExportRounds, LIVE_READ_ROUND_HOLES, type ChReadRoundHoles } from './ExportRounds';

type Group = 'month' | 'course';

/** Both reads landed: a library worth keeping while a later refresh of it fails (`useLastGood`). A half-read one is shown as it is, with its own notices. */
const libraryLanded = (d: ChRoundsLibrary) => !d.rounds.error && !d.unfinished.error;

/** Where each control goes. A target that isn't rebuilt yet isn't drawn (nav.rebuiltHref), never a dead button. */
export const roundsLinks = {
  newRound: () => rebuiltHref('/golf/dashboard/rounds/new', 'player'),
  continueRound: (id: string) => rebuiltHref(`/golf/dashboard/rounds/continue/${id}`, 'player'),
  review: (id: string) => rebuiltHref(`/golf/dashboard/rounds/${id}`, 'player'),
  course: (key: string) => rebuiltHref(courseHref(key), 'player'),
};

/**
 * Groups in display order: months newest first, or courses by their newest round. By course, rounds group as the course
 * page does (P-7, `groupCourseRounds`: the library id, then the normalized name), so "Finley GC" and "finley gc" are one
 * course and the counts agree with its page; each such group links there (`href`) and reads under its library course's name when
 * a round of it links one (`courseDisplayName`). A round with no course stays apart.
 */
export function groupRounds(list: ChLibraryRound[], by: Group, q: string): Array<{ key: string; rounds: ChLibraryRound[]; href?: string | null }> {
  const needle = q.trim().toLowerCase();
  // A round filed under a library course is found by that course's name too, the name its "By course" group reads under.
  const shown = needle ? list.filter((r) => [r.course, r.courseLibrary].some((n) => n?.toLowerCase().includes(needle))) : list;
  if (by === 'course') {
    const courses = groupCourseRounds(shown.map((r) => ({ id: r.id, course_id: r.courseId ?? null, course_name: r.courseRaw === undefined ? r.course : r.courseRaw, course_library_name: r.courseLibrary ?? null, r })));
    const of = new Map<string, string>();
    for (const [k, g] of courses) for (const x of g.rounds) of.set(x.id, k);
    const out = new Map<string, { key: string; rounds: ChLibraryRound[]; href?: string | null }>();
    for (const r of shown) {
      const k = of.get(r.id);
      const id = k ?? `raw:${r.course}`;
      const g = out.get(id) ?? { key: k ? courses.get(k)!.name || r.course : r.course, rounds: [], ...(k ? { href: roundsLinks.course(k) } : {}) };
      g.rounds.push(r);
      out.set(id, g);
    }
    return [...out.values()];
  }
  const groups = new Map<string, ChLibraryRound[]>();
  for (const r of shown) {
    const k = monthLabel(r.date);
    const xs = groups.get(k) ?? [];
    xs.push(r);
    groups.set(k, xs);
  }
  return [...groups].map(([key, rounds]) => ({ key, rounds }));
}

/** A "By course" group's header: a link row to the course page when the group is a course (P-7 E3), else plain. */
function GroupHead({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <div className="ch-rd-grp__h">{children}</div>;
  return (
    <Link data-ctl="CTL-P011-049" prefetch={false} className="ch-rd-grp__h is-link" href={href}>
      {children}
      {/* The words come after the figures: a label in place of them left the count and average unread (EAR-C58). */}
      <span className="ch-sr-only">Your history here</span>
      <Icon icon={ChevronRight} size={16} className="ch-rd-grp__go" />
    </Link>
  );
}

const ROW_KEYS: readonly ChPageKey[] = [{ label: 'Move between rounds', keys: ['Up', 'Down'] }];

/**
 * Rounds (P011) library, for the player (design/handoff/Player - Rounds.html,
 * rounds-flow.jsx `Library`; spec docs/clubhouse/phone/rounds.md). The round
 * in progress, the season's scoring, then every posted round by month or by
 * course.
 */
export function RoundsLibrary({
  data: fresh,
  playerId,
  writes = LIVE_ROUNDS_WRITES,
  sharePorts = browserSharePorts,
  readHoles = LIVE_READ_ROUND_HOLES,
}: {
  data: ChRoundsLibrary;
  playerId: string;
  writes?: ChRoundsWrites;
  sharePorts?: LiveSharePorts;
  /** Export's one read (F-02): the holes of the rounds it holds. */
  readHoles?: ChReadRoundHoles;
}) {
  const phone = useChPhone();
  const { refresh, refreshing } = useRefresh();
  usePageKeys('Rounds', phone ? null : ROW_KEYS);
  // Rule 2: a refresh that fails does not replace what the player was looking at with an error. The last library that landed in full
  // stays (`stale`) and says it may be out of date; a first load that fails, or another player's, is the error as it came.
  const { value: data, stale } = useLastGood(playerId, fresh, libraryLanded);
  // Rule 8: the search and the grouping come back with the page when the player returns from a round (the shell's session state, per
  // route and team), and so does the place in the list (RouteFrame restores the scroll on Back). A review opened from here notes it, so its
  // Back is a real Back (screens/rounds/return-state.ts).
  const [q, setQ] = useChSessionState('q', '');
  const [group, setGroup] = useChSessionState<Group>('group', 'month');
  // The cards come from the page's data, never copied into state once: a Try again that lands must show what it read. Only a discard
  // is local (the card leaves at once), and it is a list of ids to leave out, so a refreshed page is never overwritten.
  const [discarded, setDiscarded] = useState<ReadonlySet<string>>(() => new Set());
  const [asking, setAsking] = useState<ChUnfinishedRound | null>(null);
  // MO-4: the last unfinished round, once the server has discarded it: it leaves the card as the idle state rises.
  const [left, setLeft] = useState<ChUnfinishedRound | null>(null);

  const list = data.rounds.list;
  const unfinished = useMemo(() => data.unfinished.list.filter((r) => !discarded.has(r.id)), [data.unfinished.list, discarded]);
  const groups = useMemo(() => groupRounds(list, group, q), [list, group, q]);
  // Export takes the rounds the search leaves, newest first whatever the grouping (F-02).
  const shown = useMemo(() => {
    const ids = new Set(groups.flatMap((g) => g.rounds.map((r) => r.id)));
    return list.filter((r) => ids.has(r.id));
  }, [groups, list]);
  // The newest two months draw at first; older ones wait for "Show earlier rounds" (PMAC-02).
  const win = useRoundWindow<ChLibraryRound, (typeof groups)[number]>(groups, group === 'month');
  const newHref = roundsLinks.newRound();
  const counted = data.season.rounds;
  // MO-3: a counted round new since this device's last view rises into its month, then the season's figures roll. The
  // counted rounds are the season card's (18 holes, counted, not practice); a list that didn't load is not compared.
  const countedIds = useMemo(() => (data.rounds.error ? null : list.filter((r) => r.holes === 18 && r.countable !== false && countsTowardAverage(r)).map((r) => r.id)), [data.rounds.error, list]);
  const risen = useNewCounted(playerId, countedIds);
  const rootRef = useRef<HTMLElement>(null);
  useCountedRise(rootRef, risen);
  const seenKey = `rounds-season:${playerId}`;
  const rollDelay = risen.size > 0 ? COUNTED_ROLL_DELAY_MS : 0;

  // The card leaves on success wherever the call came from, the toast's Retry included.
  const discardRound = async (r: ChUnfinishedRound) => {
    const res = await writes.discard(r.id, playerId);
    if (normalise(res).success) {
      if (unfinished.length === 1 && unfinished[0]!.id === r.id) setLeft(r);
      setDiscarded((ids) => new Set(ids).add(r.id));
      setAsking((a) => (a?.id === r.id ? null : a));
    }
    return res;
  };
  const discard = useAction('rounds.discard', discardRound, (r: ChUnfinishedRound) => ({
    done: 'Round discarded',
    failed: `Couldn’t discard the round at ${r.course}`,
    hint: 'It is still saved. Try again, or continue it instead.',
    code: 'CH-11001',
    destructive: true,
  }));
  // CH-11701: the question opens silent; the confirmed discard plays the warning as it lands (Article XX).
  const askDiscard = (r: ChUnfinishedRound) => setAsking(r);
  const confirmDiscard = async () => {
    const r = asking;
    if (!r) return;
    await discard.run(r);
  };
  // Right-click (desktop) on an unfinished round: what its row offers, Continue or Post and Discard, the same handlers.
  // A posted round opens its review or goes straight to its scorecard (#ch-rcard, P011); Shift+right-click keeps the browser's own menu (open in a new tab).
  // NA-1 (owner pick, 3 Dec 2026): on the phone a hold opens the same menu under the row (useContextMenu's touchHold: the
  // shared long press, the press tick as it opens, a scroll or a 10 px move cancels it, the tap it ends in is swallowed).
  // A posted round's menu stays Open round and Scorecard only: never Discard or Edit, it is the record the coach reads.
  const ctx = useContextMenu<ChUnfinishedRound>({
    touchHold: phone,
    label: (r) => `Actions for the round at ${r.course}`,
    items: (r) => {
      const href = roundsLinks.continueRound(r.id);
      return [
        ...(href ? [{ label: r.readyToSubmit ? 'Post round' : 'Continue', icon: ArrowRight, href }, { kind: 'separator' as const }] : []),
        { label: 'Discard round', icon: Trash2, danger: true, onSelect: () => askDiscard(r) },
      ];
    },
  });
  const postedCtx = useContextMenu<ChLibraryRound>({
    touchHold: phone,
    label: (r) => `Actions for the round at ${r.course}`,
    items: (r) => {
      const href = roundsLinks.review(r.id);
      if (!href) return [];
      const note = () => noteOpenedFromLibrary(r.id);
      return [
        { label: 'Open round', icon: ArrowRight, href, onSelect: note },
        { label: 'Scorecard', icon: ScrollText, href: `${href}#ch-rcard`, onSelect: note },
      ];
    },
  });

  // Empty copy only on a verified empty: both reads landed and nothing is held back (an unscored round is a round, just not a row).
  const unscored = data.rounds.error ? 0 : (data.rounds.unscored ?? 0);
  const nothing = !data.rounds.error && list.length === 0 && unscored === 0 && unfinished.length === 0 && !data.unfinished.error;
  const [current, ...more] = unfinished;
  // The share chip (CH-16631) reads the round's level in the browser after the page is up, so it adds nothing to the page's reads.
  const sharing = useRoundSharing(current && current.type !== 'tournament' ? { roundId: current.id, type: current.type ?? 'practice', ports: sharePorts } : undefined);

  return (
    <main ref={rootRef} className={'ch-rd' + (phone ? ' is-phone' : '')} aria-labelledby="ch-rd-title" aria-busy={refreshing || undefined} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop start heading={false} title="Rounds" />}
      <header className="ch-rd-h" data-canopy-head={phone ? undefined : 'tight'}>
        <div>
          <span className="ch-rd-k ch-num">
            {counted ? (
              <>
                Since August 1 · <DigitRoll value={counted} persistKey={`${seenKey}:counted`} delay={rollDelay} countIn="rounds" /> counted {pluralWord(counted, 'round')}
              </>
            ) : (
              'Since August 1'
            )}
          </span>
          {/* CH-11410: a refresh with the page on screen keeps it and says it is updating (a Try again is the usual cause). */}
          <span className="ch-rd-upd" role="status" data-ch-code={refreshing ? 'CH-11410' : undefined}>
            {refreshing ? 'Updating…' : ''}
          </span>
          {/* D11: one h1 per screen; the phone bar's "Rounds" is plain text (heading={false}). */}
          <LargeTitle id="ch-rd-title">Rounds</LargeTitle>
        </div>
        {/* One primary for one action: the idle card carries Start a round, so the head's New round is for when a round is
            in progress, or the check for one failed (that card is a notice with no Start). */}
        {newHref && !nothing && (current || data.unfinished.error) && (
          <Button data-ctl="CTL-P011-050" variant="primary" leftIcon={Plus} href={newHref}>
            New round
          </Button>
        )}
      </header>

      {stale && (
        <InlineNotice code="CH-11213" title="Your rounds may be out of date" body="We couldn’t refresh them just now. This is what loaded last time." onRetry={refresh} retrying={refreshing} />
      )}

      {nothing ? (
        <EmptyState
          size="page"
          code="CH-11301"
          icon={Flag}
          title="No rounds yet"
          body="Track your first round shot by shot. Your scores, stats and every round you post show up here."
          action={
            newHref ? (
              <Button data-ctl="CTL-P011-051" variant="primary" leftIcon={Plus} href={newHref}>
                New round
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="ch-rd-hero">
            <SectionBoundary surface="rounds.unfinished" label="Your round in progress" code="CH-11203">
              <UnfinishedCard
                round={current ?? null}
                error={data.unfinished.error}
                todayIso={data.todayIso}
                last={list[0] ?? null}
                listFailed={data.rounds.error}
                continueHref={current ? roundsLinks.continueRound(current.id) : left ? roundsLinks.continueRound(left.id) : null}
                startHref={newHref}
                onRetry={refresh}
                retrying={refreshing}
                onDiscard={askDiscard}
                menu={current ? ctx.bind(current) : undefined}
                sharing={sharing.row}
                left={left}
              />
            </SectionBoundary>
            {data.rounds.error ? (
              <InlineNotice code="CH-11201" title="Your rounds didn’t load" body="Nothing is lost. Your posted rounds are still saved; try again." onRetry={refresh} retrying={refreshing} />
            ) : (
              <SectionBoundary surface="rounds.season" label="Season scoring" code="CH-11203">
                <SeasonCard season={data.season} phone={phone} seenKey={seenKey} rollDelay={rollDelay} />
              </SectionBoundary>
            )}
          </div>

          {more.length > 0 && (
            <section className="ch-rd-more" aria-labelledby="ch-rd-more-h">
              <h2 id="ch-rd-more-h">
                {more.length} more unfinished {pluralWord(more.length, 'round')}
              </h2>
              <ul>
                {/* A discarded round leaves in place (ui/ListPresence, Lane 4's remove): it fades and shrinks to .96 over the quick beat
                    on ease-out, and the rounds below close the gap over the base beat on the iOS curve (motion audit 2026-12-03). */}
                <ListPresence>
                  {more.map((r) => {
                    const href = roundsLinks.continueRound(r.id);
                    const body = (
                      <>
                        <span>
                          <b>{r.course}</b>
                          <em className="ch-num">
                            {shortDay(r.date)} · {r.played.length ? `through ${r.played.length}` : r.holesError ? 'scores didn’t load' : 'not started'}
                            {r.submitUnchecked ? ' · couldn’t check if posted' : ''}
                          </em>
                        </span>
                        {/* The desk keeps its trash key; the phone's is the swipe (NA-2). */}
                        {!phone && (
                          <Tooltip>
                            <button data-ctl="CTL-P011-052" type="button" className="ch-rd-more__discard" onClick={() => askDiscard(r)} aria-label={`Discard the round at ${r.course}`}>
                              <Icon icon={Trash2} size={14} />
                            </button>
                          </Tooltip>
                        )}
                        {href && (
                          <Link data-ctl="CTL-P011-053" prefetch={false} href={href} className="ch-rd-more__go">
                            {r.readyToSubmit ? 'Post' : 'Continue'}
                          </Link>
                        )}
                      </>
                    );
                    if (!phone) {
                      return (
                        <PresenceRow as="li" key={r.id} {...ctx.bind(r)}>
                          {body}
                        </PresenceRow>
                      );
                    }
                    // NA-2 (owner pick, 3 Dec 2026): on the phone an unfinished round swipes left to Discard instead of
                    // carrying a trash key beside Continue. The swipe never deletes: a full swipe or a tap on the red
                    // action asks the same "Discard this round?" (the release and the question are silent; the confirmed
                    // discard plays the warning as it lands, haptics v2). A posted round never swipes. The same Discard is in the hold
                    // menu (NA-1), and VoiceOver and a keyboard reach it through the row's Actions button (shown when
                    // focused), because a swipe is never the only way.
                    return (
                      <SwipeRow
                        as="li"
                        key={r.id}
                        className="ch-rd-more__swipe"
                        onClaim={ctx.cancelHold}
                        trailing={{ label: 'Discard', icon: Trash2, tone: 'danger', run: () => setAsking(r) }}
                      >
                        <div className="ch-rd-more__row" {...ctx.bind(r)}>
                          {body}
                          <span className="ch-sr-only ch-sr-only--focusable">
                            <button data-ctl="CTL-P011-177" type="button" onClick={() => ctx.openSheet(r)}>
                              Actions for the round at {r.course}
                            </button>
                          </span>
                        </div>
                      </SwipeRow>
                    );
                  })}
                </ListPresence>
              </ul>
            </section>
          )}

          {!data.rounds.error && list.length > 0 && (
            <SectionBoundary surface="rounds.book" label="Your rounds" code="CH-11203">
              {/* B11: on desktop, Up and Down walk the rounds that open (their links), Home and End go to the ends; one Tab stop. */}
              {!phone && <RovingRows selector=".ch-rd-book a.ch-rd-sc" within=".ch-rd" />}
              <div className="ch-rd-tools">
                <SearchField value={q} onChange={setQ} placeholder={phone ? 'Search…' : 'Search course…'} label="Search rounds by course" />
                <Segmented redraws
                  label="Group rounds"
                  size="sm"
                  value={group}
                  onChange={setGroup}
                  options={[
                    { value: 'month', label: 'By month' },
                    { value: 'course', label: 'By course' },
                  ]}
                />
                {shown.length > 0 && <ExportRounds rounds={shown} team={false} name={['rounds']} read={readHoles} icon={phone} />}
              </div>
              {groups.length === 0 ? (
                <EmptyState code="CH-11303" kind="filtered" compact title={`No rounds at “${q.trim()}”`} body="Check the spelling, or search part of the course name." />
              ) : (
                win.shown.map(({ group: g, rows }) => {
                  // The rounds the season card reads, 18 holes, counted and not practice: a round marked "Not counted" became a group's low.
                  const full = g.rounds.filter((r) => r.holes === 18 && r.countable !== false && countsTowardAverage(r));
                  return (
                    <section key={g.href ?? g.key} className="ch-rd-grp" aria-label={g.key}>
                      <GroupHead data-ctl="CTL-P011-054" href={g.href ?? null}>
                        <h2>{g.key}</h2>
                        <span className="ch-rd-grp__rule" />
                        <MonthSpark rounds={g.rounds} />
                        <span className="ch-num">
                          {g.rounds.length} {pluralWord(g.rounds.length, 'round')}
                        </span>
                        {full.length > 0 && (
                          <span className="ch-num">
                            avg <b>{formatFixed(full.reduce((a, r) => a + r.score, 0) / full.length, 1)}</b>
                          </span>
                        )}
                        {/* D2: like the average, the low is an 18-hole figure; a nine-hole 38 is not a month's low. */}
                        {full.length > 0 && (
                          <span className="ch-num">
                            low <b>{Math.min(...full.map((r) => r.score))}</b>
                          </span>
                        )}
                      </GroupHead>
                      <div className="ch-rd-book">
                        {rows.map((r) => (
                          <RoundRow data-ctl="CTL-P011-055" key={r.id} r={r} href={roundsLinks.review(r.id)} onOpen={() => noteOpenedFromLibrary(r.id)} bind={postedCtx.bind(r)} />
                        ))}
                      </div>
                    </section>
                  );
                })
              )}
              {groups.length > 0 && <ShowEarlier className="ch-rd-earlier-more" hidden={win.hidden} onMore={win.more} />}
            </SectionBoundary>
          )}

          {/* CH-11315: a posted round with no score at all can't be a row; it is said, not left out silently. */}
          {unscored > 0 && (
            <p className="ch-rd-unscored" data-ch-code="CH-11315">
              {unscored === 1 ? '1 posted round has no score recorded, so it isn’t listed here.' : `${unscored} posted rounds have no score recorded, so they aren’t listed here.`}
            </p>
          )}
        </>
      )}

      {ctx.menu}
      {postedCtx.menu}
      <Modal
        open={!!asking}
        onClose={() => setAsking(null)}
        icon={TriangleAlert}
        code="CH-11501"
        title="Discard this round?"
        description={asking ? `Every shot from ${asking.course} on ${shortDay(asking.date)} is deleted. This can’t be undone.` : undefined}
        footer={
          <>
            <Button data-ctl="CTL-P011-056" variant="ghost" onClick={() => setAsking(null)}>
              Keep it
            </Button>
            {/* The warning plays as the destructive write lands (useAction destructive): the yes is silent, the failure answers. */}
            <Button data-ctl="CTL-P011-057" variant="danger" busy={discard.pending} feel={null} onClick={() => void confirmDiscard()}>
              {discard.pending ? 'Discarding…' : 'Discard round'}
            </Button>
          </>
        }
      />
      {sharing.sheet}
    </main>
  );
}
