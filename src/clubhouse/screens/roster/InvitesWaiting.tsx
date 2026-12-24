'use client';

import { emailPlayerInvites, removePlayerInvite } from '@/app/golf/actions/team-management';
import type { ChWaitingInvite } from '../../data/invites';
import { useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { ListPresence } from '../../ui/ListPresence';

/**
 * The invites nobody has joined from yet (Roster › Invite players, roster-23): the address, when it went, Resend and
 * Remove. A row goes when that person joins. Resend is the same send as "Or email them", so it needs email on; it is
 * offered from the day after, because the mail service takes one invite an address a day. Nothing waiting draws nothing.
 */
export function InvitesWaiting({ invites, emailOn }: { invites: readonly ChWaitingInvite[]; emailOn: boolean }) {
  const resend = useAction(
    'roster.emailPlayerInvites',
    async (email: string) => {
      const r = await emailPlayerInvites([email]);
      // One address, so one that didn't send is the whole send failing.
      return r.success && r.data?.failed.length ? { success: false } : r;
    },
    { done: 'Invite sent', failed: 'Couldn’t send the invite', code: 'CH-3080' },
    (result, c) => (result.success ? (result.data?.already?.length ? { ...c, done: 'They’re already on your team' } : c) : { ...c, hint: result.error }),
  );
  const remove = useAction('roster.removePlayerInvite', (email: string) => removePlayerInvite(email), {
    done: 'Invite removed',
    failed: 'Couldn’t remove the invite',
    code: 'CH-3013',
  });
  if (!invites.length) return null;
  return (
    <div className="ch-field">
      <span className="ch-field__label">Waiting to join</span>
      <GroupList inset="0px">
        <ListPresence>
          {invites.map((i) => (
            <GroupRow key={i.email} twoLine className="ch-rs-wait">
              <span className="ch-rs-wait__b">
                <b title={i.email}>{i.email}</b>
                <span className="ch-num">{i.sent}</span>
              </span>
              {emailOn && i.resend && (
                <Button data-ctl="CTL-P003-071" size="sm" variant="ghost" disabled={resend.pending || remove.pending} onClick={() => void resend.run(i.email)} aria={{ label: `Resend the invite to ${i.email}` }}>
                  Resend
                </Button>
              )}
              <Button data-ctl="CTL-P003-072" size="sm" variant="ghost" disabled={resend.pending || remove.pending} onClick={() => void remove.run(i.email)} aria={{ label: `Remove the invite to ${i.email}` }}>
                Remove
              </Button>
            </GroupRow>
          ))}
        </ListPresence>
      </GroupList>
    </div>
  );
}
