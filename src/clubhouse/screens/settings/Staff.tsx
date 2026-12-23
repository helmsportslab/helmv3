'use client';

import { Copy, Ellipsis, Link2, Share, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import {
  DECLINE_NOTE,
  distinctStaffTitle,
  openInviteNote,
  pendingCoachName,
  staffChangeAsk,
  staffChanges,
  staffInviteNote,
  staffMemberName,
  staffRoleLabel,
  STAFF_ROLE_HELP,
  STAFF_ROLE_OPTIONS,
  type ChPendingCoach,
  type ChSettingsWrites,
  type ChStaffChange,
  type ChStaffMember,
} from './model';
import { useCoachingStaff, useStaffInvite } from './hooks';
import { Card, Row } from './parts';
import { ListPresence } from '../../ui/ListPresence';

/**
 * The coaching staff on Team (coach): who is on it, the assistants waiting to be approved, and invites. The reads and
 * writes are the ones Fairway's Team page uses, and the server decides who may do what, so an assistant who tries is
 * told no. Each card appears only when it has something to show (a failed read is not "no staff").
 */
export function StaffCards({ coachId, writes }: { coachId: string | null; writes: ChSettingsWrites }) {
  const staff = useCoachingStaff(writes.staff, coachId);
  const invite = useStaffInvite(writes.staff, staff);
  const { members, membersFailed, requests, requestsFailed } = staff;
  const deciding = staff.approve.pending || staff.decline.pending;
  // Decline sits beside Approve, so it asks first (CH-8511); Approve does not.
  const [declining, setDeclining] = useState<ChPendingCoach | null>(null);
  // A role change and a removal ask first (CH-8516).
  const [asking, setAsking] = useState<{ m: ChStaffMember; to: ChStaffChange } | null>(null);
  const ask = asking && staffChangeAsk(asking.m, asking.to);
  return (
    <>
      {!members && membersFailed && (
        <Card id="set-staff" title="Coaching staff" description="Everyone with coaching access to this team.">
          <InlineNotice code="CH-8215" title="The coaching staff didn’t load." body="Nothing was changed. Try again." onRetry={staff.retry} />
        </Card>
      )}
      {members && members.length > 0 && (
        <Card id="set-staff" title="Coaching staff" description="Everyone with coaching access to this team.">
          <ListPresence>
          {members.map((m) => {
            const label = staffRoleLabel(m.role);
            return (
              <Row key={m.coachId} label={m.fullName?.trim() || '—'} help={distinctStaffTitle(m.title, label)}>
                <Badge tone={m.role === 'head_coach' ? 'accent' : 'neutral'}>{label}</Badge>
                {staff.isHead && m.coachId !== coachId && (
                  <Menu
                    label={`Change ${staffMemberName(m)}`}
                    items={staffChanges(m).map((c) => ({ label: c.label, danger: c.to === 'remove', onSelect: () => setAsking({ m, to: c.to }) }))}
                    trigger={(t) => <IconButton data-ctl="CTL-P008-133" size="sm" icon={Ellipsis} label={`Change ${staffMemberName(m)}`} busy={staff.change.pending && staff.busyId === m.coachId} disabled={staff.change.pending} menu={t} onClick={t.onClick} />}
                  />
                )}
              </Row>
            );
          })}
          </ListPresence>
        </Card>
      )}
      {requestsFailed ? (
        <Card id="set-requests" title="Assistant coach requests">
          <InlineNotice code="CH-8213" title="Requests didn’t load." body="Nothing was changed. Try again." onRetry={staff.retry} />
        </Card>
      ) : (
        requests.length > 0 && (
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
        )
      )}
      <Modal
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
      <Modal
        open={!!ask}
        code="CH-8516"
        onClose={() => setAsking(null)}
        icon={asking?.to === 'remove' ? UserMinus : UserPlus}
        title={ask?.title ?? 'Change the staff?'}
        description={ask?.body}
        footer={
          <>
            <Button data-ctl="CTL-P008-134" variant="secondary" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              data-ctl="CTL-P008-135"
              variant={asking?.to === 'remove' ? 'danger' : 'primary'}
              onClick={() => {
                const a = asking;
                setAsking(null);
                if (a) void staff.change.run(a.m, a.to);
              }}
            >
              {ask?.confirm ?? 'Change'}
            </Button>
          </>
        }
      />
      {!staff.isAssistant && (
        <Card id="set-staffinv" title="Staff invitations" description="Add an assistant coach or a program admin. They sign up with the code or the link.">
          <Row label="Role" help={STAFF_ROLE_HELP[invite.role]}>
            <Segmented label="Staff role" size="sm" value={invite.role} options={STAFF_ROLE_OPTIONS} onChange={invite.setRole} />
          </Row>
          <Row label="New invite">
            <Button data-ctl="CTL-P008-033" size="sm" variant="secondary" leftIcon={UserPlus} busy={invite.create.pending} onClick={() => void invite.create.run(invite.role)}>
              {invite.create.pending ? 'Making…' : 'Create invite'}
            </Button>
          </Row>
          {invite.made && (
            <>
              <Row label="Staff code" help={staffInviteNote(invite.made)}>
                {invite.made.code ? (
                  <b className="ch-set-code ch-num" aria-live="polite">
                    {invite.made.code}
                  </b>
                ) : (
                  <span className="ch-set-value">No code this time; use the link</span>
                )}
              </Row>
              <div className="ch-set-acts">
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
              </div>
            </>
          )}
          {invite.openFailed && <InlineNotice code="CH-8221" title="Open invites didn’t load." body="Any you made still work. Try again." onRetry={invite.retryOpen} />}
          <ListPresence>
            {invite.open.map((i) => (
              <Row key={i.code} label={<span className="ch-num">{i.code}</span>} help={openInviteNote(i)}>
                <Button data-ctl="CTL-P008-136" size="sm" variant="secondary" aria={{ label: `Cancel invite ${i.code}` }} disabled={invite.cancel.pending} onClick={() => void invite.cancel.run(i.code)}>
                  Cancel invite
                </Button>
              </Row>
            ))}
          </ListPresence>
        </Card>
      )}
    </>
  );
}
