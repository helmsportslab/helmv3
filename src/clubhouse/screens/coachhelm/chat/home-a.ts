import type { ChAskData, ChAskFinding } from '../../../data/coachhelm-chat-shape';
import { plural } from '../../../lib/plural';

/**
 * CoachHelm Ask option A's home (docs/clubhouse/coachhelm-ask, BUILD step 2): what the screen draws, worked out from the loader's data
 * with no rendering, so each rule has a test of its own.
 */

/** The colour a Since Monday line's figure and dot take: good news in green, what needs attention in the loss colour, the rest sky. */
export type ChAskATone = 'gain' | 'loss' | 'info';

const TONE: Record<ChAskFinding['tone'], ChAskATone> = { positive: 'gain', attention: 'loss', neutral: 'info' };

export function findingTone(tone: ChAskFinding['tone']): ChAskATone {
  return TONE[tone] ?? 'info';
}

/**
 * The figure a Since Monday line leads with ("71%", "3"): the number its headline is about, kept as it is written. A percentage wins
 * ("dropped to 58%"); otherwise the first count that is not a date's day ("Qualifier on Oct 6, 2 players" is 2, not 6). The pulse has no
 * figure field of its own (DATA-CONTRACT NEW, "the figure per line may need a field"), so a headline with no number has no figure, and
 * its row leads with its dot instead of a made-up one.
 */
const MONTH = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*$/i;
export function findingFigure(headline: string): string | null {
  const numbers = [...headline.matchAll(/(\d+(?:\.\d+)?%?)(?![\w])/g)].filter((m) => !/[\w.]/.test(headline[m.index - 1] ?? ''));
  const percent = numbers.find((m) => m[1]!.endsWith('%'));
  if (percent) return percent[1]!;
  const count = numbers.find((m) => !MONTH.test(headline.slice(0, m.index)));
  return count ? count[1]! : null;
}

/** "3 things moved since Monday", "1 thing moved since Monday". */
export function movedLabel(count: number): string {
  return `${plural(count, 'thing')} moved since Monday`;
}

export interface ChAskASetupRow {
  id: 'roster' | 'round' | 'schedule';
  title: string;
  sub: string;
  done: boolean;
  /** Where the row's button goes while it is not done. */
  href: string | null;
  action: string | null;
}

/**
 * The first-time card's rows (STATES `first`). Roster: done with players on it. First round: never done here, since the card only
 * shows while no player has a round. Schedule: done when the team has an event in the next seven days; left out when the events read
 * failed, because an unread calendar is not an empty one.
 */
export function setupRows(setup: ChAskData['setup']): ChAskASetupRow[] {
  const rosterCount = setup?.rosterCount ?? 0;
  const rows: ChAskASetupRow[] = [
    {
      id: 'roster',
      title: 'Add your roster',
      sub: plural(rosterCount, 'player'),
      done: rosterCount > 0,
      href: rosterCount > 0 ? null : '/golf/dashboard/roster',
      action: rosterCount > 0 ? null : 'Add',
    },
    { id: 'round', title: 'Log the first round', sub: 'Any qualifier or practice round', done: false, href: '/golf/dashboard/rounds/new', action: 'Log' },
  ];
  if (setup && setup.scheduledThisWeek !== null) {
    rows.push({
      id: 'schedule',
      title: 'Add this week’s schedule',
      sub: setup.scheduledThisWeek ? 'On the calendar' : 'So I can plan around it',
      done: setup.scheduledThisWeek,
      href: setup.scheduledThisWeek ? null : '/golf/dashboard/calendar?new=1',
      action: setup.scheduledThisWeek ? null : 'Add',
    });
  }
  return rows;
}

/** The starters a team with no rounds can use: none of them needs a stat (STATES `first`). */
export const FIRST_TIME_STARTERS: ReadonlyArray<{ id: string; text: string; tag: string }> = [
  { id: 'can', text: 'What can you do?', tag: 'Start here' },
  { id: 'practice', text: 'Plan a first practice', tag: 'No stats needed' },
  { id: 'log', text: 'How do players log a round?', tag: 'Setup' },
];
