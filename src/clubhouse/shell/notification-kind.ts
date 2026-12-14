import { BrainCircuit, CalendarDays, ClipboardCheck, Eye, Megaphone, MessageSquare, Users, type LucideIcon } from 'lucide-react';
import type { NotificationCategoryId } from '@/app/golf/actions/unified-notifications-model';

/** Each kind's glyph and name: the settings panel's notification categories. */
export const CH_NOTIFICATION_KIND: Record<NotificationCategoryId, { icon: LucideIcon; label: string }> = {
  messages: { icon: MessageSquare, label: 'Messages' },
  events: { icon: CalendarDays, label: 'Events' },
  announcements: { icon: Megaphone, label: 'Announcements' },
  tasks: { icon: ClipboardCheck, label: 'Tasks' },
  coachhelm: { icon: BrainCircuit, label: 'CoachHelm' },
  pipeline: { icon: Users, label: 'Team' },
  profile_views: { icon: Eye, label: 'Profile' },
};
