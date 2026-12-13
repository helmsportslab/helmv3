/**
 * Team Hub "Next up": the pure rules behind the tabs. Proposal: not compiled. Paths are as they would be under
 * src/clubhouse/lib/ (merge into lib/hub-tabs.ts). No React, no DOM: every rule here gets a unit test first.
 * Spec: docs/clubhouse/team-hub/SPEC.md §2.
 */
import { HUB_TABS, type ChHubTab } from './hub-tabs';
import { overdueTaskCount, unackedPostCount, type ChTeamHub } from '../data/hub';

/** +1 when `to` sits right of `from` in the role's tab order, -1 when left. Same tab or unknown: +1. */
export function hubTabDir(from: ChHubTab, to: ChHubTab, role: ChTeamHub['role']): 1 | -1 {
  const order = HUB_TABS[role].map(([k]) => k);
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  return a < 0 || b < 0 || b >= a ? 1 : -1;
}

export interface HubTabBadge {
  count: number;
  /** Brass: a player's Tasks badge when any open task is overdue. */
  late: boolean;
}

/**
 * A tab's badge, or null for none. None while loading or on first run (`ready` false), and none on a tab whose read
 * failed: never a guessed 0 (SPEC §2).
 */
export function hubTabBadge(tab: ChHubTab, hub: ChTeamHub, ready: boolean): HubTabBadge | null {
  if (!ready) return null;
  if (tab === 'ann') {
    if (hub.announcements.error) return null;
    const n = hub.role === 'coach'
      ? unackedPostCount(hub.announcements.rows)
      : hub.announcements.rows.filter((a) => a.needAck && !a.acked).length;
    return n ? { count: n, late: false } : null;
  }
  if (tab === 'tasks') {
    if (hub.tasks.error) return null;
    if (hub.role === 'coach') {
      const n = overdueTaskCount(hub.tasks.rows);
      return n ? { count: n, late: false } : null;
    }
    const open = hub.tasks.rows.filter((t) => t.status !== 'completed');
    return open.length ? { count: open.length, late: open.some((t) => t.status === 'overdue') } : null;
  }
  return null;
}

export type HubMainAction = 'announce' | 'trip' | 'task' | 'upload' | null;

/** The coach's main button for a tab (SPEC §2.2). Players have none; none on a failed or loading tab. */
export function hubMainAction(tab: ChHubTab, hub: ChTeamHub, opts: { ready: boolean; phone: boolean }): HubMainAction {
  if (hub.role !== 'coach' || !opts.ready) return null;
  const failed: Partial<Record<ChHubTab, boolean>> = {
    ann: hub.announcements.error,
    travel: hub.trips.error,
    docs: hub.documents.error,
    tasks: hub.tasks.error,
  };
  if (failed[tab]) return null;
  switch (tab) {
    case 'home':
    case 'ann':
      return 'announce';
    case 'travel':
      return 'trip';
    case 'tasks':
      return 'task';
    case 'docs':
      return opts.phone ? 'upload' : null;
  }
}

/** The reads that failed, in the order the banner names them (SPEC §8). */
const READ_NAMES: ReadonlyArray<readonly [keyof Pick<ChTeamHub, 'announcements' | 'trips' | 'week' | 'rsvps' | 'documents' | 'tasks' | 'updates'>, string]> = [
  ['announcements', 'announcements'],
  ['trips', 'travel'],
  ['week', 'the next 7 days'],
  ['rsvps', 'replies'],
  ['documents', 'documents'],
  ['tasks', 'tasks'],
  ['updates', 'updates'],
];

export function failedReads(hub: ChTeamHub): string[] {
  return READ_NAMES.filter(([k]) => hub[k].error).map(([, name]) => name);
}

/** "announcements, travel and the next 7 days" */
export function listInWords(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** First run: nothing in any card the page draws. The page empty replaces the cards (SPEC §3.5). */
export function hubIsFirstRun(hub: ChTeamHub): boolean {
  return (
    !hub.announcements.rows.length &&
    !hub.trips.rows.length &&
    !hub.tasks.rows.length &&
    !hub.documents.folders.some((f) => f.files.length) &&
    !hub.week.days.some((d) => d.events.length) &&
    failedReads(hub).length === 0
  );
}
