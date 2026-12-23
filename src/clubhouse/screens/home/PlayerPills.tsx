'use client';

import { MessageSquare, Plus } from 'lucide-react';
import { Button } from '../../ui/Button';
import { messageCoachHref, postRoundHref } from './player-links';

/** A player's two actions on Home: Message coach and New round. The desk head's pills, or the phone's keys under the greeting. */
export function PlayerPills({ phone, coachUserId }: { phone: boolean; coachUserId: string | null }) {
  const post = postRoundHref();
  return (
    <div className={phone ? 'ch-ph-acts' : 'ch-h-head__actions'}>
      <Button data-ctl={phone ? 'CTL-P002-063' : 'CTL-P002-058'} size={phone ? 'lg' : undefined} leftIcon={MessageSquare} href={messageCoachHref(coachUserId)}>
        Message coach
      </Button>
      {post && (
        <Button data-ctl={phone ? 'CTL-P002-064' : 'CTL-P002-059'} size={phone ? 'lg' : undefined} variant="primary" leftIcon={Plus} href={post}>
          New round
        </Button>
      )}
    </div>
  );
}
