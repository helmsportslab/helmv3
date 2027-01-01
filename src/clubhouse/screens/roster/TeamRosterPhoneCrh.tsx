'use client';

import { MessageSquare, Users } from 'lucide-react';
import { useCallback, useMemo, useRef } from 'react';
import type { ChPlayerRoster, ChTeammate } from '../../data/roster-player';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { EmptyState } from '../../ui/States';
import { LargeTitle, LargeTitleContext } from '../../ui/LargeTitle';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { Surface } from '../../ui/Surface';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { useChClock } from '../../lib/use-clock';
import { messageCoachHref } from '../home/player-links';
import { formatHcp } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { useChSessionState } from '../../lib/session-state';
import { useFlipRows } from '../../lib/use-flip-rows';
import { RosterTeamCard } from './RosterTeamCard';
import { CLASS_NOT_SET, updatedAtLabel, yearKeyOf, yearLineOf, type RosterClock } from './format';
import { classmatesOf, handicapPlace, SORT_HCP, sortTeammates, type TeamSort } from './team';

/**
 * The player's phone Roster behind the lane's flag (06 10): the team card with active and class mix only, a sticky sort, then Coaches and
 * Players. Teammates' rows are plain text; a coach's row has Message (ROS-9), the one way a player starts a conversation with a
 * coach from here. The player's loader selects no score, average, strokes gained, form, availability or request, so none of those
 * can reach this tree (SHARED-11).
 */
export function TeamRosterPhoneCrh({ data, onRetry }: { data: ChPlayerRoster; onRetry: () => void }) {
  const clock = data.clock;
  const updated = updatedAtLabel(data.renderedAt, clock?.tz, useChClock());
  const [sort, setSort] = useChSessionState<TeamSort>('sort', 'name');
  const rows = useMemo(() => sortTeammates(data.players, sort, clock), [data.players, sort, clock]);
  const solo = data.players.length === 1 && data.players[0]!.isYou;
  const listRef = useRef<HTMLDivElement>(null);
  const capture = useFlipRows(listRef, sort);
  const choose = useCallback(
    (v: TeamSort) => {
      capture();
      setSort(v);
    },
    [capture, setSort],
  );
  return (
    <main className="ch-rsm ch-rsx" data-ch-crh="on" aria-label="Roster">
      <PhoneTop title="Roster" start />
      <div className="ch-rsm-page">
        <header className="ch-rsm-head">
          <LargeTitle as="p" hidden>
            Roster
          </LargeTitle>
          {/* ROS-7: when this read was taken; a pull to refresh (the shell's, CH-1909) moves it. Finding 22 (audit 10 Dec 2026): it rides the team's
              line ("Demo University Golf · Updated 4:52 PM"), one line under the title, not two. */}
          {!data.teamError ? (
            <LargeTitleContext>
              {data.teamName}
              {/* A no-break space before the dot keeps it on the team's line when the stamp wraps (iPhone pass, 12 Dec 2026). */}
              {updated && <span className="ch-rsx-updated-inline ch-num">{`\u00a0· ${updated}`}</span>}
            </LargeTitleContext>
          ) : (
            updated && <p className="ch-rsx-updated ch-num">{updated}</p>
          )}
        </header>

        {data.playersError ? (
          <Surface variant="card" level={2} title="Teammates">
            <InlineNotice code="CH-3210" title="The roster didn’t load" body={FAILURE_COPY.page} onRetry={onRetry} />
          </Surface>
        ) : data.players.length === 0 ? (
          <Surface variant="card" level={2} padded={false} title="Teammates">
            {/* ROS-10 (CH-3307): players join themselves with the team's code; the coach shares it, and adds no one. */}
            <EmptyState kind="first-run" code="CH-3307" icon={Users} title="No teammates yet" body={TEAMMATES_ARRIVE} />
          </Surface>
        ) : (
          <>
            <RosterTeamCard viewer="player" season={data.season} players={data.players} classmates={classmatesOf(data.players)} place={handicapPlace(data.players)} clock={clock} />
            {/* Directly above the players it sorts, not riding over the coaches (CRH-30). */}
            {!solo && (
              <div className="ch-stickybar ch-rsx-sort">
                <Segmented<TeamSort>
                  block
                  label="Sort by"
                  value={sort}
                  onChange={choose}
                  options={[
                    { value: 'name', label: 'Name' },
                    { value: 'class', label: 'Class' },
                    { value: SORT_HCP, label: TERMS.handicap.short, aria: `${TERMS.handicap.short}, ${TERMS.handicap.long.toLowerCase()}` },
                  ]}
                />
              </div>
            )}
            <SectionBoundary surface="roster.team" label="The roster" code="CH-3211">
              <div ref={listRef} className="ch-rsx-sec is-tight">
                <Surface
                  variant="card"
                  level={2}
                  padded={false}
                  title="Players"
                  footerNote={solo ? <span data-ch-code="CH-3309">You’re the first one here. Teammates show up as they join.</span> : undefined}
                >
                  <GroupList>
                    {rows.map((p) => (
                      <TeammateRowCrh key={p.id} p={p} clock={clock} />
                    ))}
                  </GroupList>
                </Surface>
              </div>
            </SectionBoundary>
          </>
        )}
        <CoachesCard coaches={data.coaches} onRetry={onRetry} />
      </div>
    </main>
  );
}

/**
 * The coaches, after the players: the sort sits directly over what it sorts, and nothing rides between them. A card of its
 * own (REC-C47): players who didn't load, or a team with none yet, take nothing from it, and coaches who didn't load say so.
 */
function CoachesCard({ coaches, onRetry }: { coaches: ChPlayerRoster['coaches']; onRetry: () => void }) {
  if (coaches === null) {
    return (
      <div className="ch-rsx-sec is-tight">
        <Surface variant="card" level={2} title="Coaches">
          <InlineNotice title="Coaches didn’t load" body={FAILURE_COPY.shown} onRetry={onRetry} />
        </Surface>
      </div>
    );
  }
  if (!coaches?.length) return null;
  return (
    <div className="ch-rsx-sec is-tight">
      <Surface variant="card" level={2} padded={false} title="Coaches" actions={<span className="ch-rsx-meta ch-num">{coaches.length}</span>}>
        <GroupList>
          {coaches.map((c) => {
            const href = coachMessageHref(c.userId);
            return (
              <GroupRow key={c.id} className="ch-rsx-prow">
                <Avatar name={c.name} size="md" />
                <span className="ch-rsx-row__b">
                  <b>{c.name}</b>
                  <span>{c.role}</span>
                </span>
                {href && (
                  <Button data-ctl="CTL-P003-064" size="sm" variant="ghost" leftIcon={MessageSquare} href={href} aria={{ label: `Message ${c.name}` }}>
                    Message
                  </Button>
                )}
              </GroupRow>
            );
          })}
        </GroupList>
      </Surface>
    </div>
  );
}

/** ROS-10 (CH-3307): how teammates arrive, on the player's empty roster (phone and desk). */
export const TEAMMATES_ARRIVE = 'Teammates show here once they join with your team’s code. Your coach can share it with them.';

/**
 * ROS-9: where a coach's Message goes for a player: a conversation with that coach (`?user=`, as Home's Message your coach).
 * Null without the coach's account id, or where Messages isn't rebuilt for players: then the row has no Message.
 */
export function coachMessageHref(userId: string | null | undefined): string | null {
  return userId ? rebuiltHref(messageCoachHref(userId), 'player') : null;
}

/** Where a player sets their handicap. */
const ADD_HANDICAP = rebuiltHref('/golf/dashboard/settings?section=golf', 'player');

/** One teammate: year coin, name, year line, a You chip on the viewer's own row, handicap. Text, not a button (06 CP-6.10), but for your own missing handicap. */
function TeammateRowCrh({ p, clock }: { p: ChTeammate; clock: RosterClock }) {
  const line = yearLineOf(p.gradYear, clock);
  return (
    <GroupRow twoLine className="ch-rsx-prow">
      <span data-flip={p.id} className="ch-rsx-prow__in">
        <Avatar name={p.name} id={p.id} size="md" year={yearKeyOf(p.gradYear, clock)} />
        <span className="ch-rsx-row__b">
          <b>{p.name}</b>
          <span>
            {p.isYou && <span className="ch-rsx-chip is-you">You</span>}
            {line ?? CLASS_NOT_SET}
          </span>
        </span>
        <span className="ch-rsm-row__v ch-rsx-row__v">
          {/* A handicap that isn't known says so in words, never "— HCP" (coach audit 13 Nov 2026, §8); on your own row it is
              yours to add, in Settings, Golf (REC-C32). */}
          {p.handicap != null ? (
            <>
              <b className="ch-num">{formatHcp(p.handicap)}</b>
              <span>{TERMS.handicap.short}</span>
            </>
          ) : p.isYou && ADD_HANDICAP ? (
            <Button data-ctl="CTL-P003-067" size="sm" variant="ghost" href={ADD_HANDICAP}>
              Add your handicap
            </Button>
          ) : (
            <span>No handicap</span>
          )}
        </span>
      </span>
    </GroupRow>
  );
}
