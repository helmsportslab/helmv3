import type { Coach } from '../../crm-config';

const DAY = 86_400_000;

/** "Today", "Yesterday", "19 days ago", "4 months ago". */
export function daysAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Never';
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 60) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months < 24 ? `${months} months ago` : `${Math.floor(days / 365)} years ago`;
}

const ROLE: Record<string, string> = {
  head_coach: 'Head coach',
  associate_head_coach: 'Associate head coach',
  assistant_coach: 'Assistant coach',
  director: 'Director of golf',
  volunteer: 'Volunteer',
};
const PROGRAM: Record<string, string> = { mens: 'Men’s', womens: 'Women’s', both: 'Men’s and women’s' };

export const programWords = (program: string | null | undefined) => PROGRAM[program ?? ''] ?? null;
export const divisionWords = (division: string | null | undefined) => (division ? division.replace('_', ' ') : null);

/** Their title as written, or the role it was filed as. */
export const roleWords = (coach: Pick<Coach, 'title' | 'role_level'>) => coach.title || ROLE[coach.role_level ?? ''] || null;
