import { Bus, CalendarDays, GraduationCap, Medal, Target, Trophy, Users, type LucideIcon } from 'lucide-react';
import { formatFixed } from '../lib/format';
import { plural } from '../lib/plural';
import { Icon } from '../ui/Icon';
import type { MenuDay, MenuScore, MenuUpNext } from './menu-data';

/**
 * The marks the phone's section menu and the search draw from their own reads (More detail, 1 Jan 2027): the week on the Up
 * next card, how many have accepted around its icon, and the scoring line behind an average. Brass is the one that counts
 * now: today, who is coming, the newest round. Styles: section-menu.css.
 */

const KIND_ICON: Record<string, LucideIcon> = {
  Practice: Target,
  Qualifier: Trophy,
  'Tournament round': Medal,
  'Team meeting': Users,
  Travel: Bus,
  Class: GraduationCap,
};

/** What the next event is, without "Up next", and the icon that stands for it. */
export const kindOf = (next: Pick<MenuUpNext, 'kind'>): string => next.kind.replace(/^Up next · /, '');
export const kindIcon = (next: Pick<MenuUpNext, 'kind'>): LucideIcon => KIND_ICON[kindOf(next)] ?? CalendarDays;

const MARK = { tournament: Medal, qualifier: Trophy, trip: Bus } as const;
const MARK_WORD = { tournament: 'tournament', qualifier: 'qualifier', trip: 'trip' } as const;

/** "Wed 14, today, 2 events, qualifier". */
const daySays = (d: MenuDay): string => [`${d.weekday} ${d.day}`, d.today && 'today', d.unread ? null : d.events ? plural(d.events, 'event') : 'nothing on', d.mark && MARK_WORD[d.mark]].filter(Boolean).join(', ');

export function WeekStrip({ days }: { days: readonly MenuDay[] }) {
  const today = days.find((d) => d.today)?.date;
  return (
    <span className="ch-mweek" role="img" aria-label={`This week: ${days.filter((d) => d.events || d.mark || d.today).map(daySays).join('; ')}`}>
      {days.map((d) => (
        <span key={d.date} className="ch-mweek__d" data-today={d.today || undefined} data-past={(today && d.date < today) || undefined} aria-hidden="true">
          <small>{d.weekday.slice(0, 1)}</small>
          <b className="ch-num">{d.day}</b>
          <span className="ch-mweek__m">{d.mark ? <Icon icon={MARK[d.mark]} size={12} /> : Array.from({ length: Math.min(d.events, 3) }, (_, i) => <i key={i} />)}</span>
        </span>
      ))}
    </span>
  );
}

const R = 21.5;
const ROUND = 2 * Math.PI * R;

/** The share who have accepted, drawn around the event's icon. The words under it say the same. */
export function RepliesRing({ going, invited }: { going: number; invited: number }) {
  const share = Math.min(1, going / invited);
  return (
    <svg className="ch-mring" viewBox="0 0 46 46" aria-hidden="true">
      <circle cx="23" cy="23" r={R} />
      {share > 0 && <circle cx="23" cy="23" r={R} data-on="" strokeDasharray={`${formatFixed(share * ROUND, 1)} ${formatFixed(ROUND, 1)}`} transform="rotate(-90 23 23)" />}
    </svg>
  );
}

const W = 64;
const H = 28;
const PAD = 4;

/** Scores over the newest round days, oldest to newest: lower is better, so a line that falls is the good one. */
export function FigureLine({ points }: { points: readonly MenuScore[] }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const at = values.map((v, i) => [PAD + (i / (values.length - 1)) * (W - 2 * PAD), PAD + (1 - (v - low) / range) * (H - 2 * PAD)] as const);
  const [x, y] = at[at.length - 1]!;
  return (
    <svg className="ch-mline" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
      <polyline points={at.map(([a, b]) => `${formatFixed(a, 1)},${formatFixed(b, 1)}`).join(' ')} />
      <circle cx={x} cy={y} r={3.5} />
    </svg>
  );
}
