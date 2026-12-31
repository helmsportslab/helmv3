'use client';

import { MessageSquare } from 'lucide-react';
import { useRef } from 'react';
import { useBackTo } from '../../lib/back-to';
import { useChPhone } from '../../lib/use-phone';
import { firstName } from '../../lib/names';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { messagesPrefillHref } from '../messages/prefill';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';

const BACK = '/golf/dashboard/rounds';

/**
 * CH-11421: the course history didn't load. The page keeps its masthead and its way back (I-19), with the names that are known
 * without the rounds: the coach's player and the way to them, and the course. The block's own Try again asks the server
 * again, and offline it says so.
 */
export function CourseLoadFailed({ coach = false, playerId = null, playerName = null, courseName = null }: { coach?: boolean; playerId?: string | null; playerName?: string | null; courseName?: string | null }) {
  const onBack = useBackTo(BACK);
  const phone = useChPhone();
  const head = useRef<HTMLElement>(null);
  const who = coach ? playerName : null;
  const title = who ?? courseName ?? 'Course history';
  const message = who && playerId ? messagesPrefillHref({ players: [playerId], draft: '' }) : null;
  return (
    <main className="ch-ch" data-canopy="" aria-labelledby="ch-ch-title">
      <PhoneTop heading={false} title={<RoundsBarTitle rest="Course" title={title} head={head} />} back={{ label: 'Rounds', onBack }} />
      <RoundsHead
        titleId="ch-ch-title"
        headRef={head}
        layout="wide"
        title={title}
        sub={who ? (courseName ?? 'Course history') : undefined}
        back={{ label: 'Rounds', href: BACK, onBack }}
        actions={
          message ? (
            <Button data-ctl="CTL-P011-020" variant="secondary" leftIcon={MessageSquare} href={message} aria={phone ? { label: `Message ${who}` } : undefined}>
              {phone ? 'Message' : `Message ${who}`}
            </Button>
          ) : undefined
        }
      />
      <EmptyState size="page" tone="danger" code="CH-11421" title={who ? `${firstName(who)}’s history here didn’t load` : coach ? 'The history here didn’t load' : 'Your history here didn’t load'} body="Nothing you saved is lost. Try again." />
    </main>
  );
}
