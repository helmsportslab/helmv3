'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { inactiveNextStep, stillOnTeam } from '@/lib/golf/inactive-team-words';
import { FINISH_ROUND_FIRST, leaveTeamWords } from '@/lib/golf/leave-team-words';
import { golfDetailsProblem, golfDetailsReady, golfDetailsShown, golfDetailsToSave, type ChGolfDetails, type ChMembership, type ChSettingsData, type ChSettingsSection, type ChSettingsWrites } from '../model';
import { continueRoundHref, SAVE_COPY, useMembership } from '../hooks';
import { ReadFailed, ReadsFailed, useSaveAction, useWrongField } from '../parts';
import { golfReadsFailed } from '../Golf';
import { PlayerLead } from '../widgets';
import { LiveRoundsGroup } from '../LiveRounds';
import { ActionSheet, FormSheet, useOpened, useSheetDraft } from './sheets';
import { FieldRow, Group, NavRow } from './ui';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';

/** Golf profile on the phone (player): golf details in an edit sheet, and the team: leave it, or ask to join one. */
export function GolfPhone({ data, writes, onSection }: { data: ChSettingsData; writes: ChSettingsWrites; onSection: (s: ChSettingsSection) => void }) {
  const failed = golfReadsFailed(data);
  const covered = failed.length > 1;
  const [editing, setEditing] = useState(false);
  return (
    <>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      {data.golf && !data.golf.error && <PlayerLead data={data} details={data.golf.value} onAdd={(what) => (what === 'photo' ? onSection('account') : setEditing(true))} />}
      {data.golf?.error ? (
        <Group title="Golf details">
          <ReadFailed bare what="Your golf details" code="CH-8209" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        data.golf && <DetailsPhone details={data.golf.value} writes={writes} editing={editing} setEditing={setEditing} />
      )}
      <LiveRoundsGroup />
      {data.membership?.error ? (
        <Group title="Team">
          <ReadFailed bare what="Your team membership" code="CH-8210" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        data.membership && <MembershipPhone m={data.membership.value} writes={writes} />
      )}
    </>
  );
}

// One handicap, "Handicap index", holding the number Home shows (model shownHandicapIndex).
const FIELDS: Array<{ key: keyof ChGolfDetails; label: string }> = [
  { key: 'handicapIndex', label: 'Handicap index' },
  { key: 'graduationYear', label: 'Graduation year' },
  { key: 'phone', label: 'Phone' },
  { key: 'hometown', label: 'Hometown' },
  { key: 'state', label: 'State' },
];

function DetailsPhone({ details, writes, editing, setEditing }: { details: ChGolfDetails; writes: ChSettingsWrites; editing: boolean; setEditing: (on: boolean) => void }) {
  const shown = golfDetailsShown(details);
  return (
    <>
      <Group title="Golf details" note="Your coaches and teammates see your handicap and class on the roster.">
        {FIELDS.map((f) => (
          <NavRow data-ctl="CTL-P008-060" key={f.key} label={f.label} value={shown[f.key] || 'Not set'} onClick={() => setEditing(true)} />
        ))}
      </Group>
      <GolfSheet open={editing} onClose={() => setEditing(false)} details={details} writes={writes} />
    </>
  );
}

/** Golf details in a full-height sheet: Save stays off until something changes (CH-8016, CH-8113 to CH-8115). */
function GolfSheet({ open, onClose, details, writes }: { open: boolean; onClose: () => void; details: ChGolfDetails; writes: ChSettingsWrites }) {
  const opened = useOpened(details, open);
  const shown = golfDetailsShown(opened);
  const { draft, setDraft, dirty } = useSheetDraft(shown, open);
  const save = useSaveAction('settings.saveGolf', (d: ChGolfDetails) => writes.saveGolf(golfDetailsToSave(d, opened), opened), SAVE_COPY.golf, () => onClose());
  const set = (k: keyof ChGolfDetails) => (e: React.ChangeEvent<HTMLInputElement>) => { const value = e.target.value; setDraft((d) => ({ ...d, [k]: value })); };
  const wrong = useWrongField(golfDetailsProblem(draft, shown), dirty);
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      full
      title="Golf details"
      actionLabel={save.pending ? 'Saving…' : 'Save'}
      busy={save.pending}
      dirty={dirty}
      actionDisabled={!dirty}
      onAction={() => wrong.refuse() || void save.run(golfDetailsReady(draft, shown))}
      note="Your coaches and teammates see your handicap and class on the roster."
    >
      <div className="ch-setm-card">
        {/* The full keyboard, not the decimal pad: iOS has no plus on that pad, so a plus handicap (+1.2) couldn't be typed. */}
        <FieldRow id="set-hcp-i" kind="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} label="Handicap index" inline placeholder="e.g. 4.8" error={wrong.errorAt('set-hcp-i')} onBlur={wrong.onBlur} value={draft.handicapIndex} onChange={set('handicapIndex')} />
        <FieldRow id="set-grad" kind="numeric" label="Graduation year" inline placeholder="e.g. 2028" error={wrong.errorAt('set-grad')} onBlur={wrong.onBlur} value={draft.graduationYear} onChange={set('graduationYear')} />
        <FieldRow id="set-phone" kind="tel" label="Phone" inline value={draft.phone} onChange={set('phone')} />
        <FieldRow id="set-home" kind="text" label="Hometown" inline autoComplete="address-level2" value={draft.hometown} onChange={set('hometown')} />
        <FieldRow id="set-state" kind="text" label="State" inline placeholder="e.g. NC" error={wrong.errorAt('set-state')} onBlur={wrong.onBlur} value={draft.state} onChange={(e) => { const value = e.target.value.toUpperCase(); setDraft((d) => ({ ...d, state: value })); }} />
      </div>
    </FormSheet>
  );
}

function MembershipPhone({ m, writes }: { m: ChMembership; writes: ChSettingsWrites }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [joining, setJoining] = useState(false);
  const clear = () => {
    setJoining(false);
    setCode('');
    setNote('');
  };
  const router = useRouter();
  const { requests, leave, openRound, clearOpenRound, join, cancel } = useMembership(m, writes, { onLeft: () => setLeaving(false), onJoined: clear });

  if (m.team) {
    return (
      <>
        {/* L-087: the school once (not when it is the team's own name), the note under the team, and Leave team in a group
            of its own so the note never reads as its helper. */}
        <Group title="Team" note="The team you play for on GolfHelm.">
          <div className="ch-setm-row is-info">
            <span className="ch-setm-row__l">{m.team.name}</span>
            {m.team.orgName && m.team.orgName.trim() !== m.team.name.trim() && <span className="ch-setm-row__v">{m.team.orgName}</span>}
          </div>
        </Group>
        <Group>
          <NavRow data-ctl="CTL-P008-061" label="Leave team" danger disabled={leave.pending} onClick={() => setLeaving(true)} />
        </Group>
        <ActionSheet
          open={leaving}
          onClose={() => setLeaving(false)}
          code="CH-8502"
          title={`Leave ${m.team.name}?`}
          message={leaveTeamWords(m.team.rounds)}
          actions={[
            {
              label: 'Leave team',
              onClick: () => {
                setLeaving(false);
                void leave.run();
              },
            },
          ]}
        />
        <ActionSheet
          open={!!openRound}
          onClose={clearOpenRound}
          code="CH-8514"
          title="Finish your round first"
          message={FINISH_ROUND_FIRST}
          actions={[{ label: 'Open the round', onClick: () => router.push(continueRoundHref(openRound?.id ?? '')) }]}
          cancelLabel="Not now"
        />
      </>
    );
  }

  return (
    <>
      <Group
        title={m.inactiveOn ? 'Team' : 'Join a team'}
        code="CH-8302"
        note={m.inactiveOn ? 'You can be on one team at a time.' : 'Ask your coach for the team code. They approve your request from their roster.'}
      >
        {m.inactiveOn && (
          <div className="ch-setm-row is-info has-help">
            <span className="ch-setm-row__l">{stillOnTeam(m.inactiveOn.name)}</span>
            <span className="ch-setm-help">{inactiveNextStep()}</span>
          </div>
        )}
        {/* F3 / L1: a cancelled request leaves in place. */}
        <ListPresence>
        {requests.map((r) => (
          <PresenceRow as="div" key={r.id} className="ch-setm-row is-info has-help" data-ch-code="CH-8303">
            <span className="ch-setm-row__l">Waiting on {r.teamName}</span>
            <button data-ctl="CTL-P008-062" type="button" className="ch-setm-link" disabled={cancel.pending} onClick={() => void cancel.run(r.id)}>
              Cancel
            </button>
            <span className="ch-setm-help">Sent {new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
          </PresenceRow>
        ))}
        {requests.length === 0 && !m.inactiveOn && <NavRow key="code" data-ctl="CTL-P008-063" label="Team code" value="Enter" onClick={() => setJoining(true)} />}
        </ListPresence>
      </Group>
      <FormSheet
        open={joining}
        onClose={clear}
        title="Join a team"
        actionLabel={join.pending ? 'Sending…' : 'Send'}
        busy={join.pending}
        dirty={code.trim() !== '' || note.trim() !== ''}
        actionDisabled={!code.trim()}
        onAction={() => void join.run(code, note)}
        note="Your coaches approve the request from their roster."
      >
        <div className="ch-setm-card">
          <FieldRow id="set-join-code" kind="code" label="Team code" maxLength={12} placeholder="K7M2Q9XA" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <FieldRow id="set-join-note" kind="text" label="Note to the coaches" help="Optional." maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </FormSheet>
    </>
  );
}
