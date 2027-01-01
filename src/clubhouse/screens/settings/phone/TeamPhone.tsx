'use client';

import { Users } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import {
  HEAD_COACH_ONLY,
  hoursLabel,
  isAssistantCoach,
  minutesLabel,
  programCodeLabel,
  programCodePhrase,
  REMINDER_RANGES,
  remindersProblem,
  splitProgramCodes,
  teamProblem,
  teamReady,
  type ChProblem,
  type ChProgramCode,
  type ChReminders,
  type ChResult,
  type ChSettingsData,
  type ChSettingsSection,
  type ChSettingsWrites,
  type ChTeamInfo,
} from '../model';
import { zoneOptions } from '@/lib/golf/team-zone-options';
import { SAVE_COPY, useFollowRead, useInvite, useScoring, useTeamCodeActions, useZoneChange, type Scoring } from '../hooks';
import { ReadFailed, ReadsFailed, useInstantSave, useSaveAction, useWrongField } from '../parts';
import { teamReadsFailed } from '../Team';
import { TEES } from '../Team';
import { BrassSeat } from '../../../ui/Brass';
import { ListPresence } from '../../../ui/ListPresence';
import { ActionSheet, FormSheet, useOpened, useSheetDraft } from './sheets';
import { DIVISIONS } from '../../onboard/logic';
import { StaffPhone } from './StaffPhone';
import { CourseLocationPhone } from '../course-location';
import { SchoolCalendarPhone } from '../school-calendar';
import { FieldRow, Group, InfoRow, NavRow, PickerRow, Problem, SliderRow, SwitchRow } from './ui';
import { REMINDERS_NOTE } from '../skeleton-shape';
import { ReminderLine, SetUpCard, TeamFigures } from '../widgets';
import { NoTeam } from '../../../ui/NoTeam';

/**
 * Team on the phone (coach): the team code, team details, scoring and reminders. Text edits open a sheet; choices
 * open a bottom sheet and save as they are picked (the same writes as desktop's Save).
 */
export function TeamPhone({ data, writes, onSection }: { data: ChSettingsData; writes: ChSettingsWrites; onSection: (s: ChSettingsSection) => void }) {
  if (!data.teamId) {
    return (
      <NoTeam code="CH-8301" coach body="Team settings appear once your program is set up and you’re on its staff." action={false} inline />
    );
  }
  return <TeamBody data={data} writes={writes} onSection={onSection} />;
}

function TeamBody({ data, writes, onSection }: { data: ChSettingsData; writes: ChSettingsWrites; onSection: (s: ChSettingsSection) => void }) {
  const team = data.team && !data.team.error ? data.team.value : null;
  // The timezone and the default tees are one saved record, so they share one state and one save at a time.
  const scoring = useScoring(data.scoring && !data.scoring.error ? data.scoring.value : null, writes);
  const failed = teamReadsFailed(data);
  const covered = failed.length > 1;
  const readOnly = isAssistantCoach(data);
  return (
    <>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      {data.joinCode?.error ? (
        <Group title="Invite players">
          <ReadFailed bare what="Your team code" code="CH-8206" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        data.joinCode && <InvitePhone data={data} code={data.joinCode.value} writes={writes} program={splitProgramCodes(data.programCodes, data.teamId)} readOnly={readOnly} />
      )}
      <SetUpCard data={data} onSection={onSection} onRetry={writes.refresh} />
      {data.team?.error && (
        <Group title="Team details">
          <ReadFailed bare what="Team details" code="CH-8205" onRetry={writes.refresh} covered={covered} />
        </Group>
      )}
      {(team || scoring.s) && <DetailsPhone team={team} scoring={scoring} writes={writes} season={data.seasonLabel} readOnly={readOnly} />}
      <StaffPhone coachId={data.coachId} assistant={readOnly} writes={writes} />
      {data.scoring?.error ? (
        <Group title="Team defaults">
          <ReadFailed bare what="The team defaults" code="CH-8207" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        scoring.s && <ScoringPhone scoring={scoring} />
      )}
      {data.reminders?.error ? (
        <Group title="Event reminders">
          <ReadFailed bare what="Event reminders" code="CH-8208" onRetry={writes.refresh} covered={covered} />
        </Group>
      ) : (
        data.reminders && <RemindersPhone data={data} reminders={data.reminders.value} writes={writes} />
      )}
      {data.teamId && <SchoolCalendarPhone teamId={data.teamId} teamTimeZone={data.scoring && !data.scoring.error ? data.scoring.value.timezone : null} onTermsChange={writes.refresh} />}
      {data.teamId && <CourseLocationPhone teamId={data.teamId} />}
    </>
  );
}

/**
 * The team code with Share, Copy code, Copy link and New code, which asks in an action sheet first (CH-8503). It is Team's one feature card
 * (the Mobile clubhouse pass, owner 2026-10-08): the code is what a coach most often opens Team for, so it sits first,
 * on the frame's green, with Share as its action and New code as the quiet way to replace it.
 */
function InvitePhone({ data, code: initial, writes, program = null, readOnly }: { data: ChSettingsData; code: string; writes: ChSettingsWrites; program?: ReturnType<typeof splitProgramCodes>; readOnly: boolean }) {
  const { code, canShare, regen, copy, copied, share } = useInvite(initial, writes);
  const [asking, setAsking] = useState(false);
  const labelId = useId();
  // A men's and women's coach: each card names its team, so the wrong code is never handed out.
  const activeLabel = program?.active ? programCodeLabel(program.active) : null;
  return (
    <>
      <section id="set-invite" className="ch-feat ch-set-lead ch-br-green ch-br-frame ch-setm-code" aria-labelledby={labelId} data-on-green="" data-team-code={program?.active?.gender ?? undefined}>
        <span className="ch-feat__k">
        <BrassSeat icon={Users} tone="foil" />
          <span className="ch-feat__kicker" id={labelId}>
            {activeLabel ? `${activeLabel} code` : 'Invite players'}
          </span>
          {canShare && <SharePill onShare={() => void share()} />}
        </span>
        <b className="ch-feat__title ch-setm-code__v ch-num" aria-live="polite">
          {code}
        </b>
        <span className="ch-feat__line">
          {activeLabel
            ? `Players who sign up with this code join ${programCodePhrase(program!.active!)} right away.`
            : 'Players who sign up with this code or open the invite link join right away.'}
        </span>
        <TeamFigures data={data} />
        <span className="ch-feat__foot">
          <button data-ctl="CTL-P008-085" type="button" className="ch-setm-link is-on-green" onClick={() => void copy('code')}>
            {copied === 'code' ? 'Copied' : 'Copy code'}
          </button>
          <button data-ctl="CTL-P008-123" type="button" className="ch-setm-link is-on-green" onClick={() => void copy('link')}>
            {copied === 'link' ? 'Copied' : 'Copy link'}
          </button>
          {!program && !readOnly && (
            <button data-ctl="CTL-P008-086" type="button" className="ch-setm-link is-on-green is-quiet" disabled={regen.pending} onClick={() => setAsking(true)}>
              {regen.pending ? 'Making…' : 'New code'}
            </button>
          )}
        </span>
      </section>
      {program?.others.map((t) => <OtherTeamCodePhone key={t.teamId} team={t} />)}
      {/* Two teams: every code card is the same, and replacing a code is its own row naming the team being viewed. */}
      {program && program.active && !readOnly && (
        <Group note={`Replaces the code for ${programCodePhrase(program.active)}, the team you’re viewing. To replace another team’s code, switch to that team.`}>
          <NavRow data-ctl="CTL-P008-087" label={regen.pending ? 'Making…' : 'New code'} disabled={regen.pending} onClick={() => setAsking(true)} />
        </Group>
      )}
      <ActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        code="CH-8503"
        title="Replace your team code?"
        message={`${code} stops working right away. Players who haven’t joined yet will need the new code.`}
        actions={[
          {
            label: 'Replace code',
            onClick: () => {
              setAsking(false);
              void regen.run();
            },
          },
        ]}
      />
    </>
  );
}

/** Share on a code card: one pill for every team's card, drawn only where the device has a share sheet. Copy code and Copy link are
    always there, as on the desk (settings-45). */
function SharePill({ onShare }: { onShare: () => void }) {
  return (
    <button data-ctl="CTL-P008-088" type="button" className="ch-setm-pill is-on-green" onClick={onShare}>
      Share
    </button>
  );
}

/** Another team's code: the same green card, with the same Share, Copy code and Copy link, as the team being viewed. */
function OtherTeamCodePhone({ team }: { team: ChProgramCode }) {
  const label = programCodeLabel(team);
  const { canShare, copy, copied, share } = useTeamCodeActions(team.code, label);
  const labelId = useId();
  return (
    <section className="ch-feat ch-set-lead ch-br-green ch-br-frame ch-setm-code" aria-labelledby={labelId} data-on-green="" data-team-code={team.gender ?? undefined}>
      <span className="ch-feat__k">
        <BrassSeat icon={Users} tone="foil" />
        <span className="ch-feat__kicker" id={labelId}>
          {label} code
        </span>
        {canShare && <SharePill onShare={() => void share()} />}
      </span>
      <b className="ch-feat__title ch-setm-code__v ch-num">{team.code}</b>
      <span className="ch-feat__line">Players who sign up with this code join {programCodePhrase(team)} right away.</span>
      <span className="ch-feat__foot">
        <button data-ctl="CTL-P008-089" type="button" className="ch-setm-link is-on-green" onClick={() => void copy('code')}>
          {copied === 'code' ? 'Copied' : 'Copy code'}
        </button>
        <button data-ctl="CTL-P008-125" type="button" className="ch-setm-link is-on-green" onClick={() => void copy('link')}>
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </button>
      </span>
    </section>
  );
}

/**
 * Team details: the name and the school (each opens the details sheet), the computed season and the team timezone, which lives
 * with the team defaults, so it needs their read too.
 */
function DetailsPhone({ team, scoring, writes, season, readOnly }: { team: ChTeamInfo | null; scoring: Scoring; writes: ChSettingsWrites; season: string; readOnly: boolean }) {
  const [editing, setEditing] = useState(false);
  const zone = useZoneChange(writes);
  return (
    <>
      {/* The timezone row is here, so the sentence about it is too (wave-6 #19). */}
      <Group id="set-team" title="Team details" note={scoring.s ? 'The timezone sets when every event and reminder happens.' : undefined}>
        {team && !readOnly && <NavRow data-ctl="CTL-P008-090" label="Team name" value={team.name} onClick={() => setEditing(true)} />}
        {/* An assistant reads the name and school here: there is no sheet to open that they could save. */}
        {team && readOnly && <InfoRow label="Team name" value={team.name} help={HEAD_COACH_ONLY} />}
        {team?.org && !readOnly && <NavRow data-ctl="CTL-P008-124" label="School" value={team.org.name} onClick={() => setEditing(true)} />}
        {team?.org && readOnly && <InfoRow label="School" value={team.org.name} />}
        {/* #2865: the season is computed (1 August in the team's zone), as on every other tab; nothing for a coach to keep up to date. */}
        {team && <InfoRow label="Season" value={season} help="Turns over on August 1." />}
        {scoring.s && (
          <PickerRow
            label="Team timezone"
            value={scoring.s.timezone}
            options={zoneOptions(scoring.s.timezone)}
            disabled={scoring.busy || zone.checking}
            saved={scoring.saved.has('timezone')}
            onPick={(v) => void zone.start(scoring.s!.timezone, v, () => scoring.pick('timezone', v))}
          />
        )}
      </Group>
      <ActionSheet open={zone.open} onClose={zone.keep} code="CH-8513" title={zone.words.title} message={zone.words.message} actions={[{ label: zone.words.change, onClick: zone.change }]} cancelLabel={zone.words.keep} />
      {team && !readOnly && <TeamSheet open={editing} onClose={() => setEditing(false)} team={team} writes={writes} />}
    </>
  );
}

/** Team name and school, in a full-height sheet (CH-8011, CH-8108 to CH-8110). The season is computed (#2865). */
function TeamSheet({ open, onClose, team, writes }: { open: boolean; onClose: () => void; team: ChTeamInfo; writes: ChSettingsWrites }) {
  const opened = useOpened(team, open);
  const { draft, setDraft, dirty } = useSheetDraft(opened, open);
  const save = useSaveAction('settings.saveTeam', (t: ChTeamInfo) => writes.saveTeam(t, opened), SAVE_COPY.team, () => {
    writes.refresh();
    onClose();
  });
  const org = draft.org;
  const setOrg = (k: keyof NonNullable<ChTeamInfo['org']>, v: string) => setDraft((d) => (d.org ? { ...d, org: { ...d.org, [k]: v } } : d));
  const wrong = useWrongField(teamProblem(draft, opened), dirty);
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      full
      title="Team details"
      actionLabel={save.pending ? 'Saving…' : 'Save'}
      busy={save.pending}
      dirty={dirty}
      actionDisabled={!dirty}
      onAction={() => wrong.refuse() || void save.run(teamReady(draft, opened))}
      note="Shown to your players, and on invites and exports."
    >
      <div className="ch-setm-card">
        <FieldRow id="set-team-name" kind="text" label="Team name" inline error={wrong.errorAt('set-team-name')} value={draft.name} onChange={(e) => { const value = e.target.value; setDraft((d) => ({ ...d, name: value })); }} />
      </div>
      {org && (
        <Group title="School">
          <FieldRow id="set-org-name" kind="text" label="Name" inline error={wrong.errorAt('set-org-name')} value={org.name} onChange={(e) => setOrg('name', e.target.value)} />
          <FieldRow id="set-org-city" kind="text" label="City" inline value={org.city} onChange={(e) => setOrg('city', e.target.value)} />
          <FieldRow id="set-org-state" kind="text" label="State" inline error={wrong.errorAt('set-org-state')} onBlur={wrong.onBlur} placeholder="e.g. NC" value={org.state} onChange={(e) => setOrg('state', e.target.value.toUpperCase())} />
          <FieldRow id="set-org-div" kind="text" label="Division" inline list="set-org-divs" placeholder="e.g. Division II" value={org.division} onChange={(e) => setOrg('division', e.target.value)} />
          <FieldRow id="set-org-conf" kind="text" label="Conference" inline placeholder="e.g. ACC" value={org.conference} onChange={(e) => setOrg('conference', e.target.value)} />
          <datalist id="set-org-divs">
            {DIVISIONS.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Group>
      )}
    </FormSheet>
  );
}

/** Team defaults: the tees, saved as they are picked (CH-8014). */
function ScoringPhone({ scoring }: { scoring: Scoring }) {
  const { s, pick, busy, saved } = scoring;
  if (!s) return null;
  return (
    <Group title="Team defaults" note="Defaults for new rounds.">
      <PickerRow label="Default tees" value={s.defaultTees} options={TEES} disabled={busy} saved={saved.has('defaultTees')} onPick={(v) => pick('defaultTees', v)} />
    </Group>
  );
}

type ReminderField = 'earlyHours' | 'lateMinutes';

/**
 * Event reminders: Send reminders saves as it flips; the two times open a sheet with a slider each. The first reminder
 * has to come before the final one (CH-8111), so a schedule that isn't valid is never sent.
 */
export function RemindersPhone({ data, reminders, writes }: { data?: ChSettingsData; reminders: ChReminders; writes: ChSettingsWrites }) {
  const [r, setR] = useState(reminders);
  const [field, setField] = useState<ReminderField | null>(null);
  const [refused, setRefused] = useState<ChProblem | null>(null);
  const save = useInstantSave('reminders');
  useFollowRead(reminders, save.pending.size === 0, setR);
  const flip = (enabled: boolean) => {
    const next = { ...r, enabled };
    const problem = remindersProblem(next);
    setRefused(problem);
    if (problem) return;
    void save.run({
      key: 'enabled',
      apply: () => setR((x) => ({ ...x, enabled })),
      rollback: () => setR((x) => ({ ...x, enabled: !enabled })),
      write: () => writes.saveReminders(next, r),
      failed: SAVE_COPY.reminders.failed,
      code: SAVE_COPY.reminders.code,
    });
  };
  return (
    <>
      <Group id="set-reminders" title="Event reminders" note={REMINDERS_NOTE}>
        <SwitchRow label="Send reminders" checked={r.enabled} busy={save.pending.has('enabled')} saved={save.saved.has('enabled')} onChange={flip} />
        <ListPresence>
          {r.enabled && [
            <NavRow key="first" data-ctl="CTL-P008-091" label="First reminder" value={hoursLabel(r.earlyHours)} onClick={() => setField('earlyHours')} />,
            <NavRow key="final" data-ctl="CTL-P008-092" label="Final reminder" value={minutesLabel(r.lateMinutes)} onClick={() => setField('lateMinutes')} />,
          ]}
        </ListPresence>
        {data?.facts?.reminder && (
          <div className="ch-setm-row is-info ch-setm-draw">
            <ReminderLine fact={data.facts.reminder} reminders={r} at={data.facts.at} teamZone={data.scoring && !data.scoring.error ? data.scoring.value.timezone : null} onRetry={writes.refresh} />
          </div>
        )}
      </Group>
      {refused && <Problem problem={refused} />}
      <ReminderSheet
        field={field}
        reminders={r}
        writes={writes}
        onClose={() => setField(null)}
        onSaved={(f, value) => {
          setR((x) => ({ ...x, [f]: value }));
          setRefused(null);
        }}
      />
    </>
  );
}

/** One reminder time on a slider, full width (CH-8015, CH-8111). */
function ReminderSheet({ field, reminders, writes, onClose, onSaved }: { field: ReminderField | null; reminders: ChReminders; writes: ChSettingsWrites; onClose: () => void; onSaved: (f: ReminderField, value: number) => void }) {
  const open = field != null;
  // Keep the last field while the sheet closes, so it doesn't change shape on the way out.
  const [last, setLast] = useState<ReminderField>('earlyHours');
  if (field && field !== last) setLast(field);
  const f = last;
  const { draft, setDraft, dirty } = useSheetDraft(reminders[f], open);
  const next: ChReminders = { ...reminders, [f]: draft };
  const invalid = remindersProblem(next);
  // Only this time is saved, on top of the reminders as they are now: a late Try again leaves the switch and the other time alone.
  const latest = useRef(reminders);
  latest.current = reminders;
  const save = useSaveAction(
    'settings.saveReminders',
    async (key: ReminderField, value: number): Promise<ChResult> => {
      const now = latest.current;
      const x = { ...now, [key]: value };
      const wrong = remindersProblem(x);
      return wrong ? { success: false, error: wrong.text } : writes.saveReminders(x, now);
    },
    SAVE_COPY.reminders,
    (_r, key, value) => {
      onSaved(key, value);
      onClose();
    },
    (key) => key,
  );
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title={f === 'earlyHours' ? 'First reminder' : 'Final reminder'}
      actionLabel={save.pending ? 'Saving…' : 'Save'}
      busy={save.pending}
      dirty={dirty}
      actionDisabled={!dirty || !!invalid}
      onAction={() => void save.run(f, draft)}
      note={f === 'earlyHours' ? 'How long before an event the first reminder goes out.' : 'How long before an event the last reminder goes out.'}
    >
      <div className="ch-setm-card">
        {f === 'earlyHours' ? (
          <SliderRow label="First reminder" value={draft} {...REMINDER_RANGES.earlyHours} format={hoursLabel} onChange={setDraft} />
        ) : (
          <SliderRow label="Final reminder" value={draft} {...REMINDER_RANGES.lateMinutes} format={minutesLabel} onChange={setDraft} />
        )}
      </div>
      {invalid && <Problem problem={invalid} />}
    </FormSheet>
  );
}
