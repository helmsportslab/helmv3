'use client';

import { CalendarDays, ClipboardList, Dumbbell, Megaphone, Target, UserRound, Users, type LucideIcon } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { ASK_RANGES, ASK_STARTERS, type ChAskStarter } from '../../../data/coachhelm-chat-shape';
import { Menu, type MenuItem } from '../../../ui/Menu';

const ICONS: Record<ChAskStarter['id'], LucideIcon> = {
  'add-player': UserRound,
  compare: Users,
  'date-range': CalendarDays,
  practice: Dumbbell,
  focus: Target,
  task: ClipboardList,
  update: Megaphone,
};

/**
 * Ask's `+`: words to start or narrow a question, in two groups (what to ask about, and what to ask CoachHelm for). A row only ever
 * types; nothing is sent or made from here. "Choose dates" opens the dates in the same place, and the pick is typed into the
 * question, so what the answer will read is on screen before it is sent. A player's Ask has the dates alone: the rest is a coach's.
 */
export function AskPlusMenu({
  onSeed,
  onPlayer,
  datesOnly = false,
  trigger,
}: {
  onSeed: (seed: string) => void;
  /** Opens the roster. Left out where there is none to open, and the row goes with it. */
  onPlayer?: () => void;
  datesOnly?: boolean;
  trigger: ComponentProps<typeof Menu>['trigger'];
}) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState(false);
  const showDates = datesOnly || dates;
  const row = (s: ChAskStarter): MenuItem => ({
    label: s.label,
    icon: ICONS[s.id],
    onSelect: () => {
      if (s.id === 'add-player') onPlayer?.();
      // The menu closes after a pick, so the dates open once that close is done.
      else if (s.id === 'date-range')
        setTimeout(() => {
          setDates(true);
          setOpen(true);
        }, 0);
      else onSeed(s.seed);
    },
  });
  const rows = ASK_STARTERS.filter((s) => s.id !== 'add-player' || onPlayer);
  const items: MenuItem[] = showDates
    ? ASK_RANGES.map((r) => ({ label: r.label, onSelect: () => onSeed(r.seed) }))
    : [...rows.filter((s) => s.group === 'about').map(row), { kind: 'separator' }, ...rows.filter((s) => s.group === 'for').map(row)];
  return (
    <Menu
      label={showDates ? 'Dates for your question' : 'Add to your question'}
      align="start"
      keepFocus
      items={items}
      open={open}
      onOpenChange={(next) => {
        if (next) setDates(false);
        setOpen(next);
      }}
      trigger={trigger}
    />
  );
}
