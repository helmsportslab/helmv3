'use client';

import { Copy, Link2, Share, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { CARD_ICON } from './section-look';
import { DECLINE_NOTE, distinctStaffTitle, pendingCoachName, staffInviteNote, staffRoleLabel, STAFF_ROLE_HELP, STAFF_ROLE_OPTIONS, type ChPendingCoach, type ChSettingsWrites } from './model';
import { useCoachingStaff, useStaffInvite } from './hooks';
import { Card, Row } from './parts';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { SkelLine } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';

const STAFF_TITLE = 'Coaching staff';
const STAFF_SUB = 'Everyone with coaching access to this team.';

/**
 * The coaching staff on Team (coach): who is on it, the assistants waiting to be approved, and invites. The reads and
 * writes are the ones Fairway's Team page uses, and the server decides who may do what, so an assistant who tries is
 * told no. The staff's card is there from the start, so nothing below it moves when they land; the requests' card appears
 * only when someone is waiting (a failed read is not "no staff").
 */
export function StaffCards({ coachId, assistant, writes }: { coachId: string | null; /** Known from the page's own read, before the staff's. */ assistant: boolean; writes: ChSettingsWrites }) {
  const staff = useCoachingStaff(writes.staff, coachId);
  const invite = useStaffInvite(writes.staff);
  const { members, membersFailed, requests, requestsFailed } = staff;
  const deciding = staff.approve.pending || staff.decline.pending;
  // Decline sits beside Approve, so it asks first (CH-8511); Approve does not.
  const [declining, setDeclining] = useState<ChPendingCoach | null>(null);
  return (
    <>
      {!members && !membersFailed && (
        <TileLoading title={STAFF_TITLE} icon={CARD_ICON[STAFF_TITLE]} className="ch-set-card">
          <div className="ch-set-card__sub">{STAFF_SUB}</div>
          <div className="ch-set-stackbody" aria-hidden>
            {[0, 1].map((i) => (
              <div key={i} className="ch-set-row">
                <SkelLine line={24} bar={12} width={i ? 160 : 120} />
              </div>
            ))}
          </div>
        </TileLoading>
      )}
      {!members && membersFailed && (
        <Card id="set-staff" title={STAFF_TITLE} description={STAFF_SUB}>
          <InlineNotice code="CH-8215" title="The coaching staff didn’t load." body="Nothing was changed. Try again." onRetry={staff.retry} />
        </Card>
      )}
      {members && members.length > 0 && (
        <Card id="set-staff" title={STAFF_TITLE} description={STAFF_SUB}>
          {members.map((m) => {
            const label = staffRoleLabel(m.role);
            return (
              <Row key={m.coachId} label={<><Avatar name={m.fullName?.trim() || 'Coach'} size="sm" /> {m.fullName?.trim() || '—'}</>} help={distinctStaffTitle(m.title, label)}>
                <Badge tone={m.role === 'head_coach' ? 'accent' : 'neutral'}>{label}</Badge>
              </Row>
            );
          })}
        </Card>
      )}
      {requestsFailed && (
        <Card id="set-requests" title="Assistant coach requests">
          <InlineNotice code="CH-8213" title="Requests didn’t load." body="Nothing was changed. Try again." onRetry={staff.retry} />
        </Card>
      )}
      {/* The last request answered: its card fades out, then the rest close up. */}
      <ListPresence>
      {!requestsFailed && requests.length > 0 && (
        <PresenceRow as="div" key="requests">
          <Card
            id="set-requests"
            title="Assistant coach requests"
            description="These people signed up with your program and chose assistant coach. They can see nothing until you approve them."
            aside={<span className="ch-set-count ch-num">{requests.length}</span>}
          >
            {/* F3 / L1: a request approved or declined leaves in place and the rows close up. */}
            <ListPresence>
            {requests.map((c) => (
              <Row key={c.coachId} label={pendingCoachName(c)} help={c.fullName?.trim() ? c.email : null}>
                <Button data-ctl="CTL-P008-029" size="sm" variant="secondary" busy={staff.decline.pending && staff.busyId === c.coachId} disabled={deciding} onClick={() => setDeclining(c)}>
                  {staff.decline.pending && staff.busyId === c.coachId ? 'Declining…' : 'Decline'}
                </Button>
                <Button data-ctl="CTL-P008-030" size="sm" variant="primary" busy={staff.approve.pending && staff.busyId === c.coachId} disabled={deciding} onClick={() => void staff.approve.run(c)}>
                  {staff.approve.pending && staff.busyId === c.coachId ? 'Approving…' : 'Approve'}
                </Button>
              </Row>
            ))}
            </ListPresence>
          </Card>
        </PresenceRow>
      )}
      </ListPresence>
      <Modal
        head="large"
        open={!!declining}
        code="CH-8511"
        onClose={() => setDeclining(null)}
        icon={UserMinus}
        title={declining ? `Decline ${pendingCoachName(declining)}?` : 'Decline this request?'}
        description={DECLINE_NOTE}
        footer={
          <>
            <Button data-ctl="CTL-P008-031" variant="secondary" onClick={() => setDeclining(null)}>
              Keep request
            </Button>
            <Button data-ctl="CTL-P008-032"
              variant="danger"
              onClick={() => {
                const c = declining;
                setDeclining(null);
                if (c) void staff.decline.run(c);
              }}
            >
              Decline
            </Button>
          </>
        }
      />
      {!assistant && !staff.isAssistant && (
        <Card id="set-staffinv" title="Staff invitations" description="Add an assistant coach or a program admin. They sign up with the code or the link.">
          <Row label="Role" help={STAFF_ROLE_HELP[invite.role]}>
            <Segmented label="Staff role" size="sm" value={invite.role} options={STAFF_ROLE_OPTIONS} onChange={invite.setRole} />
          </Row>
          <Row label="New invite">
            <Button data-ctl="CTL-P008-033" size="sm" variant="secondary" leftIcon={UserPlus} busy={invite.create.pending} onClick={() => void invite.create.run(invite.role)}>
              {invite.create.pending ? 'Making…' : 'Create invite'}
            </Button>
          </Row>
          {/* The new invite rises in under Create invite; making another swaps it in place. */}
          <ListPresence>
          {invite.made && [
              <Row key="code" label="Staff code" help={staffInviteNote(invite.made)}>
                {invite.made.code ? (
                  <b className="ch-set-code ch-num" aria-live="polite">
                    {invite.made.code}
                  </b>
                ) : (
                  <span className="ch-set-value">No code this time; use the link</span>
                )}
              </Row>,
              <PresenceRow as="div" key="acts" className="ch-set-acts">
                {invite.made.code && (
                  <Button data-ctl="CTL-P008-034" size="sm" leftIcon={Copy} onClick={() => void invite.copy('code')}>
                    Copy staff code
                  </Button>
                )}
                <Button data-ctl="CTL-P008-035" size="sm" leftIcon={Link2} onClick={() => void invite.copy('link')}>
                  Copy staff invite link
                </Button>
                {invite.canShare && (
                  <Button data-ctl="CTL-P008-036" size="sm" leftIcon={Share} onClick={() => void invite.share()}>
                    Share
                  </Button>
                )}
              </PresenceRow>,
          ]}
          </ListPresence>
        </Card>
      )}
    </>
  );
}
