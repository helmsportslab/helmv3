'use client';

import { Clock, Flag, LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { inactiveNextStep, stillOnTeam } from '@/lib/golf/inactive-team-words';
import { FINISH_ROUND_FIRST, leaveTeamWords } from '@/lib/golf/leave-team-words';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { golfDetailsProblem, golfDetailsReady, golfDetailsShown, golfDetailsToSave, type ChGolfDetails, type ChMembership, type ChSettingsData, type ChSettingsSection, type ChSettingsWrites } from './model';
import { continueRoundHref, SAVE_COPY, useMembership } from './hooks';
import { LiveRoundsCard } from './LiveRounds';
import { Card, Field, failedReads, ReadFailed, ReadsFailed, Row, useDraft, useReportDirty, useSaveAction, useWrongField } from './parts';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { revealCard } from './reveal';
import { Columns, PlayerLead } from './widgets';

/** Golf profile's reads that failed, for its one section notice (shared with GolfPhone). */
export const golfReadsFailed = (data: ChSettingsData) =>
  failedReads([
    [data.golf?.error, 'your golf details'],
    [data.membership?.error, 'your team membership'],
  ]);

export function GolfSection({ data, writes, onSection }: { data: ChSettingsData; writes: ChSettingsWrites; onSection: (s: ChSettingsSection) => void }) {
  const failed = golfReadsFailed(data);
  const covered = failed.length > 1;
  // The card above the form reads as it is typed.
  const [typed, setTyped] = useState<ChGolfDetails | null>(null);
  const details = typed ?? (data.golf && !data.golf.error ? data.golf.value : null);
  return (
    <>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      <Columns
        main={<>
      {details && <PlayerLead data={data} details={details} onAdd={(what) => (what === 'photo' ? onSection('account') : revealCard('set-golf'))} />}
      {data.golf?.error ? <ReadFailed what="Your golf details" code="CH-8209" onRetry={writes.refresh} title="Golf details" description="Your coaches and teammates see your handicap and class on the roster." covered={covered} /> : data.golf && <DetailsCard details={data.golf.value} writes={writes} onTyped={setTyped} />}
        </>}
        side={<>
      <LiveRoundsCard />
      {data.membership?.error ? <ReadFailed what="Your team membership" code="CH-8210" onRetry={writes.refresh} title="Team" description="The team you play for on GolfHelm." covered={covered} /> : data.membership && <MembershipCard m={data.membership.value} writes={writes} />}
        </>}
      />
    </>
  );
}

function DetailsCard({ details, writes, onTyped }: { details: ChGolfDetails; writes: ChSettingsWrites; onTyped: (d: ChGolfDetails) => void }) {
  // One handicap, "Handicap index", holding the number Home shows (model shownHandicapIndex).
  const f = useDraft(golfDetailsShown(details));
  // The stored details this form is a change to: what it opened with, then what it last saved. The page's own copy may have
  // been read again since, with another device's change in it, and comparing with that would send the old value back.
  const stored = useRef(details);
  useReportDirty('golf', f.dirty);
  const { draft } = f;
  useEffect(() => onTyped(draft), [draft, onTyped]);
  const save = useSaveAction('settings.saveGolf', (d: ChGolfDetails) => writes.saveGolf(golfDetailsToSave(d, stored.current), stored.current), SAVE_COPY.golf, (_r, saved) => {
    stored.current = golfDetailsToSave(saved, stored.current);
    f.commit(saved);
  });
  const wrong = useWrongField(golfDetailsProblem(f.draft, f.saved), f.dirty);
  const set = (k: keyof ChGolfDetails) => (e: React.ChangeEvent<HTMLInputElement>) => { const value = e.target.value; f.setDraft((d) => ({ ...d, [k]: value })); };
  return (
    <Card
      id="set-golf"
      title="Golf details"
      description="Your coaches and teammates see your handicap and class on the roster."
      save={{ dirty: f.dirty, pending: save.pending, invalid: wrong.shown, savedAt: f.savedAt, onReset: f.reset, onSave: () => {
        if (wrong.refuse()) return;
        // A state typed as its name becomes its code on the way, where they can see it.
        const ready = golfDetailsReady(f.draft, f.saved);
        f.setDraft(ready);
        void save.run(ready);
      } }}
    >
      <div className="ch-set-grid">
        {/* The full keyboard, not the decimal pad: iOS has no plus on that pad, so a plus handicap (+1.2) couldn't be typed. */}
        <Field id="set-hcp-i" kind="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} label="Handicap index" placeholder="e.g. 4.8" error={wrong.errorAt('set-hcp-i')} onBlur={wrong.onBlur} value={f.draft.handicapIndex} onChange={set('handicapIndex')} />
        <Field id="set-grad" kind="numeric" label="Graduation year" placeholder="e.g. 2028" error={wrong.errorAt('set-grad')} onBlur={wrong.onBlur} value={f.draft.graduationYear} onChange={set('graduationYear')} />
        <Field id="set-phone" kind="tel" label="Phone" value={f.draft.phone} onChange={set('phone')} />
        <Field id="set-home" kind="text" label="Hometown" autoComplete="address-level2" value={f.draft.hometown} onChange={set('hometown')} />
        <Field id="set-state" kind="text" label="State" placeholder="e.g. NC" error={wrong.errorAt('set-state')} onBlur={wrong.onBlur} value={f.draft.state} onChange={(e) => { const value = e.target.value.toUpperCase(); f.setDraft((d) => ({ ...d, state: value })); }} />
      </div>
    </Card>
  );
}

function MembershipCard({ m, writes }: { m: ChMembership; writes: ChSettingsWrites }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [leaving, setLeaving] = useState(false);
  useReportDirty('join', code.trim() !== '');
  const { requests, leave, openRound, clearOpenRound, join, cancel } = useMembership(m, writes, {
    onLeft: () => setLeaving(false),
    onJoined: () => {
      setCode('');
      setNote('');
    },
  });

  if (m.team) {
    return (
      <>
        <Card id="set-membership" title="Team" description="The team you play for on GolfHelm.">
          <Row label={m.team.name} help={m.team.orgName ?? undefined}>
            <span className="ch-set-value">On the roster</span>
          </Row>
        </Card>
        {/* Last in the section, on its own: leaving can't be undone from here (D-42). The confirm is unchanged. */}
        <Card id="set-leave" title="Danger zone" description="Things that can’t be undone." tone="danger">
          <Row label="Leave team" help="You come off the roster right away.">
            <Button data-ctl="CTL-P008-014" size="sm" variant="danger" leftIcon={LogOut} onClick={() => setLeaving(true)}>
              Leave team
            </Button>
          </Row>
        </Card>
        <Modal
          head="large"
          open={leaving}
          code="CH-8502"
          onClose={() => !leave.pending && setLeaving(false)}
          icon={LogOut}
          title={`Leave ${m.team.name}?`}
          description={leaveTeamWords(m.team.rounds)}
          footer={
            <>
              <Button data-ctl="CTL-P008-015" variant="secondary" disabled={leave.pending} onClick={() => setLeaving(false)}>
                Stay on the team
              </Button>
              <Button data-ctl="CTL-P008-016" variant="danger" busy={leave.pending} onClick={() => void leave.run()}>
                {leave.pending ? 'Leaving…' : 'Leave team'}
              </Button>
            </>
          }
        />
        <Modal
          head="large"
          open={!!openRound}
          code="CH-8514"
          onClose={clearOpenRound}
          icon={Flag}
          title="Finish your round first"
          description={FINISH_ROUND_FIRST}
          footer={
            <>
              <Button data-ctl="CTL-P008-110" variant="secondary" onClick={clearOpenRound}>
                Not now
              </Button>
              <Button data-ctl="CTL-P008-111" href={continueRoundHref(openRound?.id ?? '')}>Open the round</Button>
            </>
          }
        />
      </>
    );
  }

  return (
    <Card
      id="set-membership"
      code="CH-8302"
      title={m.inactiveOn ? 'Team' : 'Join a team'}
      description={m.inactiveOn ? 'You can be on one team at a time.' : 'Ask your coach for the team code. They approve your request from their roster.'}
      save={
        requests.length === 0 && !m.inactiveOn
          ? { dirty: code.trim() !== '', pending: join.pending, savedAt: 0, label: 'Ask to join', enterSaves: true, onReset: () => { setCode(''); setNote(''); }, onSave: () => void join.run(code, note) }
          : undefined
      }
    >
      {m.inactiveOn && (
        <Row label={stillOnTeam(m.inactiveOn.name)} help={inactiveNextStep()}>
          <span className="ch-set-value">Inactive</span>
        </Row>
      )}
      {/* The last request cancelled fades out as the form comes in. */}
      <ListPresence>
      {requests.length > 0 && (
        <PresenceRow as="div" key="requests" className="ch-set-requests">
          {/* F3 / L1: a cancelled request leaves in place. */}
          <ListPresence>
          {requests.map((r) => (
            <PresenceRow as="div" key={r.id} className="ch-set-request" data-ch-code="CH-8303">
              <Icon icon={Clock} size={15} />
              <span>
                <b>Waiting on {r.teamName}</b>
                <span>Sent {new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
              </span>
              <Button data-ctl="CTL-P008-017"
                size="sm"
                variant="ghost"
                disabled={cancel.pending}
                onClick={() => void cancel.run(r.id)}
              >
                Cancel
              </Button>
            </PresenceRow>
          ))}
          </ListPresence>
        </PresenceRow>
      )}
      {requests.length === 0 && !m.inactiveOn && (
        <PresenceRow as="div" key="form" className="ch-set-grid">
          <Field id="set-join-code" kind="code" label="Team code" maxLength={12} placeholder="K7M2Q9XA" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <Field id="set-join-note" kind="text" label="Note to the coaches" help="Optional." maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </PresenceRow>
      )}
      </ListPresence>
    </Card>
  );
}
