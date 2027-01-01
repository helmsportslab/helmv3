/** The seats a row leads with: what kind of thing it is (the shared BrassSeat, plain once settled), or the day it falls on. */
import type { LucideIcon } from 'lucide-react';
import { BookOpen, ClipboardList, Dumbbell, Flag, HeartPulse, Plane } from 'lucide-react';
import { BrassSeat } from '../../../ui/Brass';
import { Icon } from '../../../ui/Icon';
import { monthDay } from '../board/board-model';

export function IconSeat({ icon, quiet = false }: { icon: LucideIcon; /** Settled: nothing here waits, so it is not brass. */ quiet?: boolean }) {
  if (!quiet) return <BrassSeat icon={icon} />;
  return (
    <span className="ch-hd-seat" aria-hidden="true">
      <Icon icon={icon} size={16} />
    </span>
  );
}

/** A month over its day, from a `YYYY-MM-DD`. Decoration: the row says the date in words. */
export function DateSeat({ iso, top, today = false }: { iso: string; /** In place of the month, such as a weekday. */ top?: string; today?: boolean }) {
  const [month, day] = monthDay(iso).split(' ');
  return (
    <span className={'ch-hd-date' + (today ? ' ch-br-chosen' : '')} aria-hidden="true">
      <small>{top ?? month}</small>
      <b className="ch-num">{day}</b>
    </span>
  );
}

const CATEGORY_ICON: Record<string, LucideIcon> = {
  travel: Plane,
  medical: HeartPulse,
  academic: BookOpen,
  practice: Flag,
  fitness: Dumbbell,
};

export const categoryIcon = (category: string | null): LucideIcon => CATEGORY_ICON[category?.trim().toLowerCase() ?? ''] ?? ClipboardList;

/** A saved category as a word to read: "travel" is "Travel". "Other" says nothing, so it is left out. */
export function categoryWord(category: string | null): string | null {
  const word = category?.trim().replace(/_/g, ' ');
  if (!word || word.toLowerCase() === 'other') return null;
  return word.charAt(0).toUpperCase() + word.slice(1);
}
