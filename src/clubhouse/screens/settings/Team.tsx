'use client';

import { CourseLocationCard } from './course-location';
import { SchoolCalendarCard } from './school-calendar';
import { Clock, Copy, Link2, RotateCw, Share, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { Slider } from '../../ui/Slider';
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
  type ChProgramCode,
  type ChReminders,
  type ChSettingsData,
  type ChSettingsSection,
  type ChSettingsWrites,
  type ChTeamInfo,
} from './model';
import { zoneOptions } from '@/lib/golf/team-zone-options';
import { SAVE_COPY, useInvite, useScoring, useTeamCodeActions, useZoneChange, type Scoring } from './hooks';
import { Card, Field, failedReads, ReadFailed, ReadsFailed, Row, SettingSwitch, useDraft, useReportDirty, useSaveAction, useWrongField } from './parts';
import { DIVISIONS } from '../onboard/logic';
import { StaffCards } from './Staff';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { NoTeam } from '../../ui/NoTeam';
import { REMINDERS_NOTE } from './skeleton-shape';
import { Columns, Lead, LeadLink, ReminderLine, ROSTER, SetUpCard, TeamFigures } from './widgets';

/** Team's reads that failed, for its one section notice (shared with TeamPhone). */
export const teamReadsFailed = (data: ChSettingsData) =>
  failedReads([
    [data.joinCode?.error, 'your team code'],
    [data.team?.error, 'team details'],
    [data.scoring?.error, 'team defaults'],
    [data.reminders?.error, 'event reminders'],
  ]);

export function TeamSection({ data, writes, onSection }: { data: ChSettingsData; writes: ChSettingsWrites; onSection: (s: ChSettingsSection) => void }) {
  // The timezone sits in Team details and the default tees below: one saved record, so one state.
  const scoring = useScoring(data.scoring && !data.scoring.error ? data.scoring.value : null, writes);
  if (!data.teamId) {
    return (
      <Card id="set-noteam" title="Team">
        <NoTeam code="CH-8301" coach body="Team settings appear once your program is set up and you’re on its staff." action={false} inline />
      </Card>
    );
  }
  const failed = teamReadsFailed(data);
  const covered = failed.length > 1;
  const readOnly = isAssistantCoach(data);
  return (
    <>
      <ReadsFailed parts={failed} onRetry={writes.refresh} />
      <Columns
        main={<>
      {/* The team code first: it is what a coach comes here for most, and Team details ran it under the fold (wave-6 #20). */}
      {data.joinCode?.error ? <ReadFailed what="Your team code" code="CH-8206" onRetry={writes.refresh} title="Invite players" description="Players who sign up with your team code or open your invite link join right away. You can remove anyone from Roster." covered={covered} /> : data.joinCode && <InviteCard data={data} code={data.joinCode.value} writes={writes} program={splitProgramCodes(data.programCodes, data.teamId)} readOnly={readOnly} />}
      {data.team?.error ? (
        <Card title="Team details" description="Shown to your players, and on invites and exports.">
          <ReadFailed bare what="Team details" code="CH-8205" onRetry={writes.refresh} covered={covered} />
          <ZoneRow scoring={scoring} writes={writes} />
        </Card>
      ) : (
        data.team && <TeamCard team={data.team.value} writes={writes} season={data.seasonLabel} readOnly={readOnly} scoring={scoring} />
      )}
      {data.reminders?.error ? <ReadFailed what="Event reminders" code="CH-8208" onRetry={writes.refresh} title="Event reminders" description={REMINDERS_NOTE} covered={covered} /> : data.reminders && <RemindersCard data={data} reminders={data.reminders.value} writes={writes} />}
      <SchoolCalendarCard teamId={data.teamId} teamTimeZone={data.scoring && !data.scoring.error ? data.scoring.value.timezone : null} onTermsChange={writes.refresh} />
        </>}
        side={<>
      <SetUpCard data={data} onSection={onSection} onRetry={writes.refresh} />
      <StaffCards coachId={data.coachId} assistant={readOnly} writes={writes} />
      {data.scoring?.error ? <ReadFailed what="The team defaults" code="CH-8207" onRetry={writes.refresh} title="Team defaults" description="Defaults for new rounds, and the team timezone." covered={covered} /> : <ScoringCard scoring={scoring} />}
      {/* The global light's place (P001-A1): drawn only once its columns exist (migration 20261008150000). */}
      <CourseLocationCard teamId={data.teamId} />
        </>}
      />
    </>
  );
}

function TeamCard({ team, writes, season, readOnly, scoring }: { team: ChTeamInfo; writes: ChSettingsWrites; season: string; readOnly: boolean; scoring: Scoring }) {
  const f = useDraft(team);
  useReportDirty('team', f.dirty);
  const save = useSaveAction('settings.saveTeam', (t: ChTeamInfo) => writes.saveTeam(t, f.saved), SAVE_COPY.team, (_r, saved) => {
    f.commit(saved);
    writes.refresh();
  });
  const org = f.draft.org;
  const setOrg = (k: keyof NonNullable<ChTeamInfo['org']>, v: string) => f.setDraft((d) => (d.org ? { ...d, org: { ...d.org, [k]: v } } : d));
  // The field a problem names says it too, once there are changes, as the save bar does (wave-6 #22).
  const wrong = useWrongField(teamProblem(f.draft, f.saved), f.dirty);
  const { errorAt } = wrong;
  const send = () => {
    if (wrong.refuse()) return;
    // A state typed as its name becomes its code on the way, where they can see it.
    const ready = teamReady(f.draft, f.saved);
    f.setDraft(ready);
    void save.run(ready);
  };
  return (
    <Card
      id="set-team"
      title="Team details"
      description={readOnly ? `Shown to your players, and on invites and exports. ${HEAD_COACH_ONLY}` : 'Shown to your players, and on invites and exports.'}
      save={readOnly ? undefined : { dirty: f.dirty, pending: save.pending, invalid: wrong.shown, savedAt: f.savedAt, onReset: f.reset, onSave: send }}
    >
      <div className="ch-set-grid">
        <Field id="set-team-name" kind="text" readOnly={readOnly} label="Team name" error={errorAt('set-team-name')} value={f.draft.name} onChange={(e) => { const value = e.target.value; f.setDraft((d) => ({ ...d, name: value })); }} />
        {/* #2865: computed from 1 August in the team's zone, as every other tab reads it; a typed season never turned over. */}
        <Field id="set-team-season" kind="text" label="Season" readOnly value={season} help="Turns over on August 1." />
      </div>
      {org && (
        <>
          <div className="ch-set-sub">School</div>
          <div className="ch-set-grid">
            <Field id="set-org-name" kind="text" readOnly={readOnly} label="Name" span={2} error={errorAt('set-org-name')} value={org.name} onChange={(e) => setOrg('name', e.target.value)} />
            <Field id="set-org-city" kind="text" readOnly={readOnly} label="City" value={org.city} onChange={(e) => setOrg('city', e.target.value)} />
            <Field id="set-org-state" kind="text" readOnly={readOnly} label="State" onBlur={wrong.onBlur} placeholder={readOnly ? undefined : 'e.g. NC'} error={errorAt('set-org-state')} value={org.state} onChange={(e) => setOrg('state', e.target.value.toUpperCase())} />
            <Field id="set-org-div" kind="text" readOnly={readOnly} label="Division" list={readOnly ? undefined : 'set-org-divs'} placeholder={readOnly ? undefined : 'e.g. Division II'} value={org.division} onChange={(e) => setOrg('division', e.target.value)} />
            <Field id="set-org-conf" kind="text" readOnly={readOnly} label="Conference" placeholder={readOnly ? undefined : 'e.g. ACC'} value={org.conference} onChange={(e) => setOrg('conference', e.target.value)} />
            <datalist id="set-org-divs">
              {DIVISIONS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        </>
      )}
      <ZoneRow scoring={scoring} writes={writes} />
    </Card>
  );
}

function InviteCard({ data, code: initial, writes, program = null, readOnly }: { data: ChSettingsData; code: string; writes: ChSettingsWrites; program?: ReturnType<typeof splitProgramCodes>; readOnly: boolean }) {
  const { code, canShare, regen, copy, copied, share } = useInvite(initial, writes);
  const [confirm, setConfirm] = useState(false);
  // A men's and women's coach: each team's code, named, so the wrong one is never handed out.
  const activeLabel = program?.active ? programCodeLabel(program.active) : null;
  return (
    <>
    <Lead icon={Users} title="Invite players" go={<LeadLink href={ROSTER} data-ctl="CTL-P008-150">Roster</LeadLink>} className="is-pass">
      <div id="set-invite" className="ch-set-pass">
      {/* One code style for the app: large, tabular, Instrument Sans (.ch-set-code), with its actions beside it. Every
          team's code is drawn by the same box with the same actions, so no team's code reads as the lesser one. */}
      <CodeBox label={activeLabel ? `${activeLabel} code` : 'Team code'} code={code} live gender={program?.active?.gender} named={!!program} actions={{ canShare, copy, copied, share }} />
      {program?.others.map((t) => <OtherTeamCode key={t.teamId} team={t} />)}
      <TeamFigures data={data} />
      <p className="ch-set-lead__p">
        {program
          ? 'Each team has its own code. Players who sign up with a code join that team right away. You can remove anyone from Roster.'
          : 'Players who sign up with your team code or open your invite link join right away. You can remove anyone from Roster.'}
      </p>
      {!readOnly && (
        <div className="ch-set-pass__new">
          <p>
            {activeLabel
              ? `Replaces the code for ${programCodePhrase(program!.active!)}, the team you’re viewing, and stops the old one working right away. To replace another team’s code, switch to that team.`
              : 'A new code stops the current one right away. Anyone mid-join will need the new one.'}
          </p>
          <Button data-ctl="CTL-P008-037" size="sm" variant="ghost" className="ch-btn--on-green" leftIcon={RotateCw} busy={regen.pending} onClick={() => setConfirm(true)}>
            {regen.pending ? 'Making…' : 'Make a new code'}
          </Button>
        </div>
      )}
      </div>
    </Lead>
      <Modal
        head="large"
        open={confirm}
        code="CH-8503"
        onClose={() => setConfirm(false)}
        icon={RotateCw}
        title="Replace your team code?"
        description={`${code} stops working as soon as the new code is made. Share the new one with anyone who hasn’t joined yet.`}
        footer={
          <>
            <Button data-ctl="CTL-P008-038" variant="secondary" onClick={() => setConfirm(false)}>
              Keep this code
            </Button>
            <Button data-ctl="CTL-P008-039"
              variant="primary"
              onClick={() => {
                setConfirm(false);
                void regen.run();
              }}
            >
              Make a new code
            </Button>
          </>
        }
      />
    </>
  );
}

type CodeActions = { canShare: boolean; copy: (what: 'code' | 'link') => Promise<void>; copied: 'code' | 'link' | null; share: () => Promise<void> };

/** A team's code with Copy code, Copy link and Share: the same box for every team. */
function CodeBox({ label, code, live = false, gender, named = false, actions }: { label: string; code: string; live?: boolean; gender?: string | null; named?: boolean; actions: CodeActions }) {
  const { canShare, copy, copied, share } = actions;
  // With two teams on screen each action says whose code it is; one team keeps the plain names.
  const name = label.toLowerCase();
  const aria = (l: string) => (named ? { label: l } : undefined);
  return (
    <div className="ch-set-codebox" data-team-code={gender ?? undefined}>
      <div className="ch-set-codebox__c">
        <span>{label}</span>
        <b className="ch-set-code ch-num" aria-live={live ? 'polite' : undefined}>
          {code}
        </b>
      </div>
      <div className="ch-set-codebox__acts">
        {/* The key's own done face crossfades to a check and "Copied" (W1); the toast says it, so the key doesn't. */}
        <Button data-ctl="CTL-P008-040" size="sm" className="ch-br-chosen" leftIcon={Copy} done={copied === 'code'} doneLabel="Copied" announceDone={false} onClick={() => void copy('code')} aria={aria(`Copy ${name}`)}>
          Copy code
        </Button>
        <Button data-ctl="CTL-P008-041" size="sm" variant="ghost" className="ch-btn--on-green" leftIcon={Link2} done={copied === 'link'} doneLabel="Copied" announceDone={false} onClick={() => void copy('link')} aria={aria(`Copy ${name} link`)}>
          Copy link
        </Button>
        {canShare && (
          <Button data-ctl="CTL-P008-042" size="sm" variant="ghost" className="ch-btn--on-green" leftIcon={Share} onClick={() => void share()} aria={aria(`Share ${name}`)}>
            Share
          </Button>
        )}
      </div>
    </div>
  );
}

/** Another team's code: the same box and actions as the team being viewed. */
function OtherTeamCode({ team }: { team: ChProgramCode }) {
  const label = programCodeLabel(team);
  const actions = useTeamCodeActions(team.code, label);
  return <CodeBox label={`${label} code`} code={team.code} gender={team.gender} named actions={actions} />;
}

export const TEES = [
  { value: 'black', label: 'Black' },
  { value: 'blue', label: 'Blue' },
  { value: 'white', label: 'White' },
  { value: 'gold', label: 'Gold' },
] as const;

/** The default tees, saved as they are picked (the phone's own save, settings-45). */
function ScoringCard({ scoring }: { scoring: Scoring }) {
  if (!scoring.s) return null;
  return (
    <Card id="set-scoring" title="Team defaults" description="Defaults for new rounds.">
      <Row label="Default tees" saved={scoring.saved.has('defaultTees')}>
        <Segmented label="Default tees" size="sm" value={scoring.s.defaultTees} options={TEES.map((t) => ({ ...t, label: <><i className={`ch-set-tee is-${t.value}`} aria-hidden="true" />{t.label}</>, disabled: scoring.busy }))} onChange={(v) => scoring.pick('defaultTees', v)} />
      </Row>
    </Card>
  );
}

/** The team timezone in Team details, as on the phone: it asks first when coming events would move (CH-8513), then saves. */
function ZoneRow({ scoring, writes }: { scoring: Scoring; writes: ChSettingsWrites }) {
  const zone = useZoneChange(writes);
  const now = scoring.s?.timezone;
  if (!now) return null;
  return (
    <>
      <Row label="Team timezone" htmlFor="set-tz" help="Sets when every event and reminder happens." saved={scoring.saved.has('timezone')}>
        <Select id="set-tz" value={now} options={zoneOptions(now)} disabled={scoring.busy || zone.checking} onChange={(v) => void zone.start(now, v, () => scoring.pick('timezone', v))} />
      </Row>
      <Modal
        head="large"
        open={zone.open}
        code="CH-8513"
        onClose={zone.keep}
        icon={Clock}
        title={zone.words.title}
        description={zone.words.message}
        footer={
          <>
            <Button data-ctl="CTL-P008-108" variant="secondary" onClick={zone.keep}>
              {zone.words.keep}
            </Button>
            <Button data-ctl="CTL-P008-109" variant="primary" onClick={zone.change}>
              {zone.words.change}
            </Button>
          </>
        }
      />
    </>
  );
}

function RemindersCard({ data, reminders, writes }: { data: ChSettingsData; reminders: ChReminders; writes: ChSettingsWrites }) {
  const f = useDraft(reminders);
  useReportDirty('reminders', f.dirty);
  const save = useSaveAction('settings.saveReminders', (r: ChReminders) => writes.saveReminders(r, f.saved), SAVE_COPY.reminders, (_r, saved) => f.commit(saved));
  // The database checks the order whether or not reminders are on (golf_team_settings_event_reminder_ordering), as
  // Fairway's panel does: times left out of order and then switched off would otherwise send and fail.
  const invalid = remindersProblem({ ...f.draft, enabled: true });
  return (
    <Card
      id="set-reminders"
      title="Event reminders"
      description={REMINDERS_NOTE}
      save={{ dirty: f.dirty, pending: save.pending, invalid, savedAt: f.savedAt, onReset: f.reset, onSave: () => void save.run(f.draft) }}
    >
      <Row label="Send reminders">
        <SettingSwitch label="Send reminders" hideLabel checked={f.draft.enabled} onChange={(v) => f.setDraft((d) => ({ ...d, enabled: v }))} />
      </Row>
      {/* Out of order with reminders off, the two times stay on screen so the problem can be fixed. */}
      <ListPresence>
      {(f.draft.enabled || !!invalid) && (
        <PresenceRow as="div" key="times" className="ch-set-sliders">
          <Slider
            label="First reminder"
            value={f.draft.earlyHours}
            {...REMINDER_RANGES.earlyHours}
            format={hoursLabel}
            onChange={(v) => f.setDraft((d) => ({ ...d, earlyHours: v }))}
          />
          <Slider
            label="Final reminder"
            value={f.draft.lateMinutes}
            {...REMINDER_RANGES.lateMinutes}
            format={minutesLabel}
            onChange={(v) => f.setDraft((d) => ({ ...d, lateMinutes: v }))}
          />
        </PresenceRow>
      )}
      </ListPresence>
      {data.facts && <ReminderLine fact={data.facts.reminder} reminders={f.draft} at={data.facts.at} teamZone={data.scoring && !data.scoring.error ? data.scoring.value.timezone : null} onRetry={writes.refresh} />}
    </Card>
  );
}
