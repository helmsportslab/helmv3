import {
  Ban,
  Bell,
  BellRing,
  BookOpen,
  CalendarRange,
  CircleGauge,
  ClipboardCheck,
  Flag,
  IdCard,
  KeyRound,
  LifeBuoy,
  ListFilter,
  Mail,
  MapPin,
  MonitorSmartphone,
  Radio,
  School,
  ShieldCheck,
  SlidersVertical,
  Smartphone,
  Sparkle,
  UserRound,
  UserRoundCheck,
  UserRoundCog,
  UserRoundPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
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

/** The mark in the brass seat at each card's head, by its title, so a card in waiting has the one it loads with. The cards
 *  in Preferences have none: each setting there has its own. Nor do the
 *  help links or a danger zone. */
export const CARD_ICON: Readonly<Record<string, LucideIcon | undefined>> = {
  Profile: IdCard,
  Email: Mail,
  Password: KeyRound,
  Privacy: ShieldCheck,
  'Blocked people': Ban,
  Session: MonitorSmartphone,
  'Email and push': Mail,
  'CoachHelm updates': Sparkle,
  'During class': BookOpen,
  'Your phones': Smartphone,
  'Team set-up': ClipboardCheck,
  'Team details': School,
  'Team defaults': Flag,
  'Event reminders': BellRing,
  'School calendar': CalendarRange,
  'Course location': MapPin,
  'Coaching staff': UserRoundCog,
  'Staff invitations': UserRoundPlus,
  'How sure CoachHelm must be': CircleGauge,
  CoachHelm: Sparkle,
  'Analysis windows': ListFilter,
  Display: SlidersVertical,
  'Golf details': Flag,
  'Live rounds': Radio,
  Team: Users,
  'Assistant coach requests': UserRoundCheck,
  // The green leads, for their loading faces.
  'Your account': SECTION_ICON.account,
  'What reached you': SECTION_ICON.notifications,
  'Invite players': SECTION_ICON.team,
  'Ready for patterns': SECTION_ICON.coachhelm,
  'How it reads on this device': SECTION_ICON.preferences,
  'How your team sees you': Users,
};

const GROUP_ICON: typeof CARD_ICON = {
  ...CARD_ICON,
  'Sign in': KeyRound,
  'This device': Smartphone,
  'On and off': Sparkle,
  'All CoachHelm updates': BellRing,
  'Help and legal': LifeBuoy,
};
/** The iPhone's groups: the same marks, and those of the groups only it has. A count after the title is not part of it. */
export const groupIcon = (title: string): LucideIcon | undefined => GROUP_ICON[title.split(' · ')[0] ?? title];
