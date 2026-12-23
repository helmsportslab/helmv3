'use client';

import { MessageSquare, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '../../ui/Button';
import { chTrail } from '../../lib/track';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { useNewEvent, useNewEventLink } from './NewEventHost';

const HOME_KEYS: readonly ChPageKey[] = [{ label: 'New event', keys: ['N'] }];

/**
 * Home's two actions: the team chat, and a new calendar event (N from anywhere on Home), whose form opens over Home (EAR-C88). `phone`: the player's two keys
 * under Up next (PlayerHomePhone `.ch-ph-acts`), large and side by side, as coach Home now draws them too (lay-01).
 */
export function HomeActions({ teamChatId, phone = false }: { teamChatId: string | null; phone?: boolean }) {
  const router = useRouter();
  const here = useNewEvent();
  const link = useNewEventLink();
  // B11, #2874: N through the shell's one guard for page letters (a field, a dialog or menu, any modal open, one-key
  // shortcuts off on this device) and its desk gate.
  usePageKeys('Home', HOME_KEYS, {
    n: () => {
      chTrail('home new event (keyboard)');
      if (here) here.open();
      else router.push(link.href);
    },
  });
  const chat = teamChatId ? `/golf/dashboard/messages?conversation=${teamChatId}` : '/golf/dashboard/messages';
  if (phone)
    return (
      <div className="ch-ph-acts">
        {/* No haptic: Message team is a link, not a primary key (P002 21703: only primary buttons tap). */}
        <Button data-ctl="CTL-P002-019" size="lg" href={chat} leftIcon={MessageSquare}>
          Message team
        </Button>
        <Button data-ctl="CTL-P002-020" size="lg" {...link} variant="primary" leftIcon={Plus}>
          New event
        </Button>
      </div>
    );
  return (
    <div className="ch-h-head__actions">
      <Button data-ctl="CTL-P002-021" href={chat} leftIcon={MessageSquare}>
        Message team
      </Button>
      <Button data-ctl="CTL-P002-022" {...link} variant="primary" leftIcon={Plus} kbd="N">
        New event
      </Button>
    </div>
  );
}
