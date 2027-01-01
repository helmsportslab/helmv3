import { briefCountsLine, briefTeamLine, type MondayBrief } from '@/lib/coachhelm/v3/monday-brief/brief';
import { LADDER_RUNG_WORD } from '@/lib/coachhelm/v3/monday-brief/words';
import type { StrokesBasis } from '@/lib/coachhelm/v3/support/strokes-basis';
import { formatFixed } from '../lib/format';
import { pluralWord } from '../lib/plural';
import { BRIEF_FROM, readHref } from './coachhelm-views-shape';

/**
 * The coach Monday brief as the Clubhouse view draws it (P013 `?view=monday-brief`; CoachHelm
 * task chs-28, supercharge 04 §4 and Layout 1). Pure: the engine's brief in, the view's words out. Words and raw strokes, never a
 * percent or a priority word.
 */

export interface ChBriefRow {
  id: string;
  kind: 'team_pattern' | 'read';
  /** Whose read it is, for matching: two players can share a name. Null on the team pattern. */
  playerId: string | null;
  /** The player's name, or "Team pattern". For display only. */
  who: string;
  title: string;
  /** The ladder word on a read; the members line on the team pattern. */
  tag: string;
  /** "0.8 strokes a round"; null when the pattern's sum is under 0.1. */
  strokes: string | null;
  /** The same figure on its own ("0.8"), and its bar: 0 to 100 of the list's largest, 0 when all are level. Null on the pattern, which is the team's sum. */
  amount: string | null;
  /** What the figure is measured against, in words ("against teammates"); null when the read names nothing. */
  against: string | null;
  pct: number;
  /** How sure the read is, 1 to 3, as its word says: Likely, Observed, Seen repeatedly. Null on the pattern. */
  level: 1 | 2 | 3 | null;
  /** The pattern's players, by name; empty on a read. */
  members: string[];
  /** The practice block the pattern's members share; reads have none. */
  next: string | null;
  /** "1 round behind" when the read has not seen the newest round yet. */
  behind: string | null;
  href: string;
}

export interface ChMondayBrief {
  /** "9 players · 6 with enough rounds · 14 countable rounds last week". */
  team: string;
  /** The same line without its rounds, for under the week's own figure of them. */
  squad: string;
  /** "Oct 12 to 18", the Monday to the Sunday it covers. */
  week: string;
  rows: ChBriefRow[];
  /** Rounds by day, Monday to Sunday, and their sum; empty when the brief carries none. */
  days: { day: string; short: string; rounds: number; pct: number }[];
  rounds: number;
  /** The week's four counts, as figures. */
  tally: { id: 'new' | 'cleared' | 'contradicted' | 'out_of_date'; n: number; label: string }[];
  /** "2 new · 1 cleared · 0 contradicted · 1 out of date". */
  counts: string;
  /** "Cleared this week": "Priya Shah · Three-putts". */
  cleared: string[];
  /** The out-of-date line under the fold; null when none is behind. */
  outOfDate: string | null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDay(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(t)) return day;
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Dec 14 to 20", or "Nov 30 to Dec 6" across a month's end. */
function weekWords(start: string, end: string): string {
  const last = shortDay(end);
  const first = shortDay(start);
  return `${first} to ${first.slice(0, 4) === last.slice(0, 4) ? last.slice(4) : last}`;
}

const strokesWords = (n: number) => `${n.toFixed(1)} ${n === 1 ? 'stroke' : 'strokes'} a round`;

const WEEK: ReadonlyArray<readonly [string, string]> = [['Monday', 'Mon'], ['Tuesday', 'Tue'], ['Wednesday', 'Wed'], ['Thursday', 'Thu'], ['Friday', 'Fri'], ['Saturday', 'Sat'], ['Sunday', 'Sun']];
/** Each read is sized on its own comparison, so the figure says which. */
const AGAINST: Record<StrokesBasis, string> = { tour: 'against the Tour', lpga: 'against the LPGA Tour', teammates: 'against teammates', own: 'against their own game', target: 'against a set target' };

const LEVEL: Record<string, 1 | 2 | 3> = { likely: 1, observed: 2, seen_repeatedly: 3 };

const BOARD = '/golf/dashboard/coachhelm';

export function toChMondayBrief(b: MondayBrief): ChMondayBrief {
  const most = Math.max(0, ...b.items.map((it) => (it.kind === 'read' ? it.strokes : 0)));
  // Players level on strokes have nothing to compare: the bars are drawn only where the figures differ.
  const differ = new Set(b.items.flatMap((it) => (it.kind === 'read' ? [formatFixed(it.strokes)] : []))).size > 1;
  const byDay = b.rounds_by_day ?? [];
  const busiest = Math.max(0, ...byDay);
  const rows: ChBriefRow[] = b.items.map((it) =>
    it.kind === 'team_pattern'
      ? {
          id: `tp:${it.id}`,
          kind: 'team_pattern',
          playerId: null,
          who: 'Team pattern',
          title: it.title,
          tag: it.members,
          strokes: it.strokes !== null ? `about ${strokesWords(it.strokes)} across the team` : null,
          amount: null,
          against: null,
          pct: 0,
          level: null,
          members: it.member_names ?? [],
          next: it.next,
          behind: null,
          href: BOARD,
        }
      : {
          id: it.insight_id,
          kind: 'read',
          playerId: it.player_id,
          who: it.player_name,
          title: it.title,
          tag: LADDER_RUNG_WORD[it.ladder],
          strokes: strokesWords(it.strokes),
          amount: formatFixed(it.strokes),
          against: it.basis ? AGAINST[it.basis] : null,
          pct: differ ? (it.strokes / most) * 100 : 0,
          level: LEVEL[it.ladder] ?? 1,
          members: [],
          next: null,
          behind: it.rounds_behind === 1 ? 'Its newest round is not in it yet' : null,
          // The read it names, not the player's board (CH-C23).
          href: readHref(it.player_id, it.insight_id, BRIEF_FROM),
        },
  );
  const n = b.counts.out_of_date;
  return {
    team: briefTeamLine(b),
    squad: briefTeamLine(b).split(' · ').slice(0, 2).join(' · '),
    week: weekWords(b.week_start, b.week_end),
    rows,
    days: byDay.map((rounds, i) => ({ day: WEEK[i]![0], short: WEEK[i]![1], rounds, pct: busiest > 0 ? (rounds / busiest) * 100 : 0 })),
    rounds: b.rounds_last_week ?? 0,
    tally: [
      { id: 'new', n: b.counts.new, label: 'New' },
      { id: 'cleared', n: b.counts.cleared, label: 'Cleared' },
      { id: 'contradicted', n: b.counts.contradicted, label: 'Contradicted' },
      { id: 'out_of_date', n: b.counts.out_of_date, label: 'Out of date' },
    ],
    counts: briefCountsLine(b.counts),
    cleared: b.cleared.map((c) => `${c.player_name} · ${c.title}`),
    outOfDate: n > 0 ? `Out of date (${n}): ${pluralWord(n, 'a newer round is', 'newer rounds are')} not in ${pluralWord(n, 'this read', 'these reads')} yet. Reads two or more rounds behind are left out of the brief.` : null,
  };
}
