import { Bell, Flag, SlidersVertical, Sparkle, UserRound, Users, type LucideIcon } from 'lucide-react';
import type { ChSettingsSection } from './model';

/** One mark for each section, on the desktop rail, the phone's list and both loading pages. */
export const SECTION_ICON: Record<ChSettingsSection, LucideIcon> = {
  account: UserRound,
  notifications: Bell,
  team: Users,
  golf: Flag,
  coachhelm: Sparkle,
  preferences: SlidersVertical,
};

/** What each row on the phone's list says about its section (the design's short summaries). */
export const SECTION_SUMMARY: Record<'coach' | 'player', Partial<Record<ChSettingsSection, string>>> = {
  coach: { account: 'Profile, email', notifications: 'Email, push', team: 'Tees, invites', coachhelm: 'On or off, confidence', preferences: 'Motion, units' },
  player: { account: 'Profile, email', golf: 'Handicap, team', notifications: 'Push, CoachHelm', preferences: 'Motion, units' },
};
