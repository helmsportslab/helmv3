import { briefCountsLine, briefTeamLine, type MondayBrief } from '@/lib/coachhelm/v3/monday-brief/brief';
import { LADDER_RUNG_WORD } from '@/lib/coachhelm/v3/monday-brief/words';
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
  /** The practice block the pattern's members share; reads have none. */
  next: string | null;
  /** "1 round behind" when the read has not seen the newest round yet. */
  behind: string | null;
  href: string;
}

export interface ChMondayBrief {
  /** "9 players · 6 with enough rounds · 14 countable rounds last week". */
  team: string;
  /** "Oct 12 to 18", the Monday to the Sunday it covers. */
  week: string;
  rows: ChBriefRow[];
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

const BOARD = '/golf/dashboard/coachhelm';

export function toChMondayBrief(b: MondayBrief): ChMondayBrief {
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
          next: null,
          behind: it.rounds_behind === 1 ? 'Its newest round is not in it yet' : null,
          // The read it names, not the player's board (CH-C23).
          href: readHref(it.player_id, it.insight_id, BRIEF_FROM),
        },
  );
  const n = b.counts.out_of_date;
  return {
    team: briefTeamLine(b),
    week: weekWords(b.week_start, b.week_end),
    rows,
    counts: briefCountsLine(b.counts),
    cleared: b.cleared.map((c) => `${c.player_name} · ${c.title}`),
    outOfDate: n > 0 ? `Out of date (${n}): ${pluralWord(n, 'a newer round is', 'newer rounds are')} not in ${pluralWord(n, 'this read', 'these reads')} yet. Reads two or more rounds behind are left out of the brief.` : null,
  };
}
