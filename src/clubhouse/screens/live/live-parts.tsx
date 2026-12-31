'use client';

import { ArrowDownUp, ChevronRight, Flag, Radio } from 'lucide-react';
import Link from 'next/link';
import { LIVE_COPY, LIVE_ROUTE } from '../../live/copy';
import { plural } from '../../lib/plural';
import { PlayerLane } from '../../live/PlayerLane';
import type { LiveGroups, LiveLane, LiveSort } from '../../live/model';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu, type MenuItem } from '../../ui/Menu';
import { FAILURE_COPY } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { Tile } from '../../ui/Tile';
import type { LiveViewState } from './use-live-view';

/** Pieces the phone and desktop live views share. */

const GROUPS: ReadonlyArray<{ key: keyof LiveGroups; title: (n: number) => string; code: string }> = [
  { key: 'onCourse', title: LIVE_COPY.onCourse, code: 'CH-16612' },
  { key: 'finished', title: LIVE_COPY.finishedTitle, code: 'CH-16613' },
  { key: 'quiet', title: LIVE_COPY.notHeard, code: 'CH-16614' },
];

export function LiveGroupsList({ v, onOpen, density }: { v: LiveViewState; onOpen: (l: LiveLane) => void; density: 'full' | 'compact' }) {
  return (
    <div ref={v.listRef} className="ch-lv-groups" data-ch-lv-list="" {...v.holdProps}>
      {GROUPS.map((g) => {
        const lanes = v.groups[g.key];
        if (!lanes.length) return null;
        return (
          <Tile key={g.key} title={g.title(lanes.length)} flush list code={g.code} className="ch-lv-group">
            <ul className="ch-lv-list" aria-label={g.title(lanes.length)}>
              {lanes.map((l) => (
                <PlayerLane
                  key={l.roundId}
                  lane={l}
                  density={density}
                  now={v.now}
                  hours={v.hours}
                  change={v.live.changes.get(l.roundId)}
                  reduced={v.reduced}
                  selected={v.selectedId === l.roundId}
                  onOpen={onOpen}
                  actions
                />
              ))}
            </ul>
          </Tile>
        );
      })}
    </div>
  );
}

/** The tournaments being played now, each a way to its own live page (CH-16685), as Home's card lists them. */
export function LiveEvents({ v }: { v: LiveViewState }) {
  if (!v.events.length) return null;
  return (
    <ul className="ch-lv-card ch-lv-events" aria-label="Tournaments being played">
      {v.events.map((e) => (
        <li key={e.tournamentId}>
          <Link data-ctl="CTL-P011-227" prefetch={false} href={`/golf/dashboard/tournaments/${e.tournamentId}/live`} className="ch-lv-eventrow" data-ch-code="CH-16685">
            <span className="ch-lv-dot" aria-hidden="true" />
            <span>{LIVE_COPY.tournamentLive(e.name)}</span>
            <Icon icon={ChevronRight} size={16} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What a link narrowed the page to, with the one tap back to everyone (CH-16607). An empty narrowed page says it itself. */
export function LiveNarrowed({ v }: { v: LiveViewState }) {
  if (!v.narrowed || (v.total === 0 && !v.events.length && !v.failed)) return null;
  return (
    <div className="ch-lv-only" data-ch-code="CH-16607">
      <span>{LIVE_COPY.narrowed(v.narrowed.to, v.narrowed.name)}</span>
      <Link data-ctl="CTL-P011-228" href={LIVE_ROUTE} className="ch-lv-only__all">
        {LIVE_COPY.showEveryone}
      </Link>
    </div>
  );
}

/** The filter, shown only while two or more round types have lanes (CH-16611). */
export function LiveFilter({ v }: { v: LiveViewState }) {
  if (v.types.length < 2) return null;
  return (
    <div data-ch-code="CH-16611">
      <Segmented
        label="Round type"
        size="sm"
        block
        value={v.filter}
        onChange={v.setFilter}
        options={[{ value: 'all' as const, label: LIVE_COPY.filter.all }, ...v.types.map((t) => ({ value: t, label: LIVE_COPY.filter[t] }))]}
      />
    </div>
  );
}

const SORT_ORDER: readonly LiveSort[] = ['to_par', 'thru', 'name', 'tee'];

/** The sort menu (CH-16615), with the live region's "Announce updates" switch and Refresh now (6, 7); `keys` names the desk's R beside it. */
export function LiveSortMenu({ v, keys = false }: { v: LiveViewState; keys?: boolean }) {
  const items: MenuItem[] = [
    ...SORT_ORDER.map((s): MenuItem => ({ label: LIVE_COPY.sort[s], checked: v.sort === s, onSelect: () => v.setSort(s) })),
    { kind: 'separator' },
    { label: 'Announce updates', checked: v.announce, onSelect: () => v.setAnnounce(!v.announce) },
    { label: 'Refresh now', shortcut: keys ? 'R' : undefined, onSelect: () => void v.live.refresh() },
  ];
  return (
    <div data-ch-code="CH-16615">
      <Menu
        label="Sort and settings"
        items={items}
        trigger={(p) => (
          <button data-ctl="CTL-P011-010" type="button" className="ch-lv-sort" {...p}>
            <Icon icon={ArrowDownUp} size={14} />
            <span>{LIVE_COPY.sortLabel(v.sort)}</span>
          </button>
        )}
      />
    </div>
  );
}

/** "2 updates" while a held update waits; a tap lets it in (5L.8.3). */
export function UpdatedPill({ v }: { v: LiveViewState }) {
  if (v.live.pending <= 0) return null;
  return (
    <span className="ch-lv-pillwrap" role="status">
      <button data-ctl="CTL-P011-011" type="button" className="ch-lv-pill" onClick={v.live.applyPending}>
        {plural(v.live.pending, 'update')}
      </button>
    </span>
  );
}

/** The live read failed and nothing is held from before (CH-16604, F-0012): the page's failed state, with its own Try again. */
export function LiveFailed() {
  return <EmptyState size="page" tone="danger" code="CH-16604" title={LIVE_COPY.cantRefresh} body={FAILURE_COPY.page} />;
}

/** Nobody on the course (CH-16619), or nobody from what a link narrowed the page to (CH-16608): the shared page empty state. */
export function LiveEmpty({ v }: { v: LiveViewState }) {
  if (v.narrowed)
    return (
      <EmptyState
        size="page"
        kind="filtered"
        code="CH-16608"
        title={LIVE_COPY.narrowedEmpty(v.narrowed.to, v.narrowed.name)}
        body={LIVE_COPY.narrowedEmptyBody}
        action={
          <Button data-ctl="CTL-P011-229" variant="primary" href={LIVE_ROUTE}>
            {LIVE_COPY.showEveryone}
          </Button>
        }
      />
    );
  return (
    <EmptyState
      size="page"
      icon={Radio}
      code="CH-16619"
      title={LIVE_COPY.emptyTitle}
      body={LIVE_COPY.emptyBody}
      action={
        <Button data-ctl="CTL-P011-230" variant="secondary" leftIcon={Flag} href="/golf/dashboard/rounds">
          {LIVE_COPY.emptyAction}
        </Button>
      }
    />
  );
}
