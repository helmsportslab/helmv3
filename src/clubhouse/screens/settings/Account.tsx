'use client';

import { DeleteWords } from './DeleteWords';
import { SoleCoachQuestion } from './SoleCoachQuestion';
import { BlockedPeopleCard } from './BlockedPeople';
import { UsageShareRow } from './UsageShare';
import { Camera, FileText, ShieldCheck, LifeBuoy, LogOut, Trash2, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCoachHelmConsent } from '@/hooks/coachhelm/coachhelm-consent';
import { privacyWords } from './privacy-words';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { openInAppBrowser } from '../../lib/in-app-browser';
import { chTrail } from '../../lib/track';
import { emailProblem, passwordProblem, profileProblem, type ChProfileInput, type ChSettingsData, type ChSettingsWrites } from './model';
import { SAVE_COPY, useAppVersion, useAvatarUpload, useDeleteAccount, useReportProblem, useSignOut } from './hooks';
import { AccountLead, Columns, type ChLiveFace } from './widgets';
import { Card, Field, focusProblemField, ReadFailed, Row, useDraft, useReportDirty, useSaveAction, useWrongField } from './parts';

export function AccountSection({
  data,
  writes,
  onDeleted,
  onInvite,
}: {
  data: ChSettingsData;
  writes: ChSettingsWrites;
  onDeleted: () => void;
  /** Opens the Team section, where a coach invites another coach. */
  onInvite: () => void;
}) {
  // The green card shows the name and photo as they are typed, so the Profile card draws no second photo.
  const [live, setLive] = useState<ChLiveFace | null>(null);
  return (
    <Columns
      main={<>
      <AccountLead data={data} icon={UserRound} live={live} />
      {data.profile.error ? <ReadFailed what="Your profile" code="CH-8201" onRetry={writes.refresh} title="Profile" description={data.role === 'coach' ? 'How players and staff see you across GolfHelm.' : 'How your coaches and teammates see you.'} /> : <ProfileCard data={data} profile={data.profile.value} writes={writes} onFace={data.facts ? setLive : undefined} />}
      <EmailCard email={data.email} writes={writes} />
      <PasswordCard writes={writes} hasEmail={!!data.email} />
      </>}
      side={<>
      <PrivacyCard />
      <BlockedPeopleCard />
      <SessionCard writes={writes} />
      <HelpCard />
      <DangerCard role={data.role} writes={writes} onDeleted={onDeleted} onInvite={onInvite} />
      </>}
    />
  );
}

function ProfileCard({ data, profile, writes, onFace }: { data: ChSettingsData; profile: ChProfileInput; writes: ChSettingsWrites; /** Where the name and photo are drawn instead of here. */ onFace?: (f: ChLiveFace) => void }) {
  const coach = data.role === 'coach';
  const f = useDraft<ChProfileInput>(profile);
  useReportDirty('profile', f.dirty);
  const file = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useAvatarUpload(writes, (url) => f.setDraft((d) => ({ ...d, avatarUrl: url })));
  const save = useSaveAction('settings.saveProfile', (p: ChProfileInput) => writes.saveProfile(p, f.saved), SAVE_COPY.profile, (_r, saved) => {
    f.commit(saved);
    writes.refresh();
  });
  // The coin keeps the saved initials while the name field is being edited or is empty.
  const name = (coach ? f.draft.fullName : `${f.draft.firstName} ${f.draft.lastName}`).trim() || profile.fullName;
  const url = f.draft.avatarUrl;
  useEffect(() => onFace?.({ name, url, busy: uploading }), [onFace, name, url, uploading]);
  const wrong = useWrongField(profileProblem(data.role, f.draft), f.dirty);
  // A photo that doesn't load falls back to the initials (the URL stays, so Replace and Remove still apply).
  const [broken, setBroken] = useState<string | null>(null);
  const photo = f.draft.avatarUrl && f.draft.avatarUrl !== broken ? f.draft.avatarUrl : null;

  return (
    <Card
      id="set-profile"
      title="Profile"
      description={coach ? 'How players and staff see you across GolfHelm.' : 'How your coaches and teammates see you.'}
      save={{ dirty: f.dirty, pending: save.pending, invalid: wrong.shown, savedAt: f.savedAt, onReset: f.reset, onSave: () => wrong.refuse() || void save.run(f.draft) }}
    >
      <div className="ch-set-photo">
        {!onFace && <span className={'ch-set-photo__img' + (uploading ? ' is-busy' : '')} data-ch-code={f.draft.avatarUrl ? undefined : 'CH-8304'}>
          {photo ? (
            // A user-uploaded storage URL, shown as a plain image.
            <img src={photo} alt="" width={64} height={64} onError={() => setBroken(photo)} />
          ) : (
            <Avatar name={name || 'You'} size="xl" />
          )}
        </span>}
        <div className="ch-set-photo__txt">
          <b>Photo</b>
          <span>A square photo works best. A large one is made smaller here first.</span>
          <div className="ch-set-photo__acts">
            <Button data-ctl="CTL-P008-001" size="sm" leftIcon={Camera} busy={uploading} onClick={() => file.current?.click()}>
              {/* CH-8404: the photo dims and the button says so while it uploads. */}
              {uploading ? 'Uploading…' : f.draft.avatarUrl ? 'Replace photo' : 'Add photo'}
            </Button>
            {f.draft.avatarUrl && !uploading && (
              <Button data-ctl="CTL-P008-002" size="sm" variant="ghost" onClick={() => f.setDraft((d) => ({ ...d, avatarUrl: null }))}>
                Remove
              </Button>
            )}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) void upload(picked);
            }}
          />
        </div>
      </div>
      <div className="ch-set-grid">
        {coach ? (
          <>
            <Field id="set-fullname" kind="name" label="Full name" error={wrong.errorAt('set-fullname')} value={f.draft.fullName} onChange={(e) => { const value = e.target.value; f.setDraft((d) => ({ ...d, fullName: value })); }} />
            {/* golf_coaches.title: read with the name in Messages, Hub announcements and Team › Coaching staff (P008). */}
            <Field
              id="set-title"
              kind="text"
              label="Title"
              placeholder="Assistant coach"
              maxLength={100}
              autoComplete="organization-title"
              help="With your name in Messages, on announcements and in Team settings."
              value={f.draft.title}
              onChange={(e) => { const value = e.target.value; f.setDraft((d) => ({ ...d, title: value })); }}
            />
          </>
        ) : (
          <>
            <Field id="set-first" kind="name" label="First name" error={wrong.errorAt('set-first')} autoComplete="given-name" value={f.draft.firstName} onChange={(e) => { const value = e.target.value; f.setDraft((d) => ({ ...d, firstName: value })); }} />
            <Field id="set-last" kind="name" label="Last name" error={wrong.errorAt('set-last')} autoComplete="family-name" value={f.draft.lastName} onChange={(e) => { const value = e.target.value; f.setDraft((d) => ({ ...d, lastName: value })); }} />
          </>
        )}
      </div>
    </Card>
  );
}

function EmailCard({ email, writes }: { email: string | null; writes: ChSettingsWrites }) {
  const [next, setNext] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  useReportDirty('email', next.trim() !== '');
  const send = useSaveAction(
    'settings.changeEmail',
    writes.changeEmail,
    SAVE_COPY.email,
    (_r, v) => {
      setSentTo(v);
      setNext('');
      setTouched(false);
      setSentAt(Date.now());
    },
  );
  const problem = next.trim() ? emailProblem(next, email) : null;
  return (
    <Card
      id="set-email"
      title="Email"
      description="Where GolfHelm sends sign-in links and email notifications."
      save={{
        dirty: next.trim() !== '',
        pending: send.pending,
        savedAt: sentAt,
        label: 'Send confirmation',
        enterSaves: true,
        onReset: () => {
          setNext('');
          setTouched(false);
        },
        onSave: () => {
          setTouched(true);
          if (problem || !next.trim()) {
            focusProblemField(problem);
            return;
          }
          void send.run(next.trim());
        },
      }}
    >
      <Row label="Current email" stack>
        <span className="ch-set-value">{email ?? 'No email on file'}</span>
      </Row>
      <ListPresence>
      {sentTo && (
        <PresenceRow as="div" key={sentTo}>
        <InlineNotice title={`Check ${sentTo}`} body="Open the link in that inbox to finish the change. If a link also arrives at your current address, open that one too. Your current email works until then." />
        </PresenceRow>
      )}
      </ListPresence>
      <div className="ch-set-grid">
        <Field
          id="set-newemail"
          kind="email"
          label="New email"
          placeholder="name@school.edu"
          span={2}
          // The card's Return sends the confirmation (enterSaves), so the key says so rather than "next".
          enterKeyHint="send"
          value={next}
          error={touched ? problem : null}
          onChange={(e) => setNext(e.target.value)}
          onBlur={() => setTouched(true)}
        />
      </div>
    </Card>
  );
}

function PasswordCard({ writes, hasEmail }: { writes: ChSettingsWrites; hasEmail: boolean }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [changedAt, setChangedAt] = useState(0);
  useReportDirty('password', !!(cur || next || confirm));
  const clear = () => {
    setCur('');
    setNext('');
    setConfirm('');
    setTried(false);
  };
  const change = useSaveAction('settings.changePassword', writes.changePassword, SAVE_COPY.password, () => {
    clear();
    setChangedAt(Date.now());
  });
  const problem = passwordProblem(cur, next, confirm);
  const pwErrorAt = (id: string) => (tried && problem?.field === id ? problem : null);
  return (
    <Card
      id="set-password"
      title="Password"
      description="You’ll confirm your current password first."
      save={{
        dirty: hasEmail && !!(cur || next || confirm),
        pending: change.pending,
        savedAt: changedAt,
        label: 'Update password',
        invalid: tried ? problem : null,
        onReset: clear,
        onSave: () => {
          setTried(true);
          if (problem) {
            focusProblemField(problem);
            return;
          }
          void change.run(cur, next);
        },
      }}
    >
      <div className="ch-set-grid">
        {/* The field a refused save's problem names says it too, as the save bar does (as Team's fields do). The current
            password is the first of three here, so its Return moves on (the password kind's "go" is for a sign-in's last box). */}
        <Field id="set-pw-cur" kind="password" label="Current password" span={2} enterKeyHint="next" error={pwErrorAt('set-pw-cur')} value={cur} onChange={(e) => setCur(e.target.value)} />
        <Field id="set-pw-new" kind="new-password" label="New password" help="8 or more characters, with upper and lower case, a number and a symbol." error={pwErrorAt('set-pw-new')} value={next} onChange={(e) => setNext(e.target.value)} />
        <Field id="set-pw-confirm" kind="new-password" label="Confirm new password" error={pwErrorAt('set-pw-confirm')} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
    </Card>
  );
}

function HelpCard() {
  const { report, opening } = useReportProblem();
  const version = useAppVersion();
  return (
    <Card id="set-help" title="Help and legal">
      <div className="ch-set-links">
        <button data-ctl="CTL-P008-003" type="button" className="ch-set-link" onClick={report} disabled={opening}>
          <span className="ch-set-seat is-light"><Icon icon={LifeBuoy} size={16} /></span>
          <span>
            <b>Report a problem</b>
            <span>Tell us what went wrong. Screenshots help.</span>
          </span>
        </button>
        <a data-ctl="CTL-P008-004" className="ch-set-link" href="/privacy" target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
          <span className="ch-set-seat is-light"><Icon icon={ShieldCheck} size={16} /></span>
          <span>
            <b>Privacy policy</b>
          </span>
        </a>
        <a data-ctl="CTL-P008-005" className="ch-set-link" href="/terms" target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
          <span className="ch-set-seat is-light"><Icon icon={FileText} size={16} /></span>
          <span>
            <b>Terms of service</b>
          </span>
        </a>
      </div>
      {/* About: which GolfHelm this is, for a problem report or support. */}
      <Row label="Version">
        <span className="ch-set-value ch-num">{version}</span>
      </Row>
    </Card>
  );
}

/**
 * Privacy: what leaves the app about this person. CoachHelm's permission to send to Anthropic, then how they use the app.
 */
export function PrivacyCard() {
  return (
    <Card id="set-privacy" title="Privacy">
      <CoachHelmPermissionRow />
      <UsageShareRow />
    </Card>
  );
}

/**
 * CoachHelm's permission to send to Anthropic (App Store 5.1.2(i)), withdrawn or given here. The shell's consent gate
 * holds the answer; outside the shell (a fixture with no gate) the row is not drawn.
 */
function CoachHelmPermissionRow() {
  const consent = useCoachHelmConsent();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  if (!consent) return null;
  const allowed = consent.status === 'granted';
  const words = privacyWords(consent.viewer);
  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await consent.withdraw();
    setBusy(false);
    setAsking(false);
    if (ok) {
      haptic('success');
      toast(words.withdrawn);
    } else {
      haptic('error');
      toast({ title: 'That didn’t save', body: 'Nothing changed. Try again.', tone: 'error' });
    }
  };
  return (
    <Row
      label="CoachHelm and Anthropic"
      help={allowed ? `Allowed. ${words.allowed}` : `Not allowed. ${words.notAllowed}`}
    >
      {allowed ? (
        <Button data-ctl="CTL-P008-099" size="sm" variant="secondary" onClick={() => setAsking(true)}>
          Withdraw
        </Button>
      ) : (
        <Button data-ctl="CTL-P008-100" size="sm" onClick={consent.review}>
          Allow
        </Button>
      )}
      {/* The phone's question, asked here too (settings-61). */}
      <Modal
        head="large"
        open={asking}
        code="CH-8515"
        onClose={() => !busy && setAsking(false)}
        title="Withdraw permission?"
        description={words.confirm}
        footer={
          <>
            <Button data-ctl="CTL-P008-121" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
              Keep it on
            </Button>
            <Button data-ctl="CTL-P008-122" variant="danger" busy={busy} onClick={() => void withdraw()}>
              {busy ? 'Withdrawing…' : 'Withdraw'}
            </Button>
          </>
        }
      />
    </Row>
  );
}

function SessionCard({ writes }: { writes: ChSettingsWrites }) {
  const { signOut, signingOut } = useSignOut(writes);
  return (
    <Card id="set-session" title="Session">
      <Row label="Sign out" help="Signs you out on this device.">
        <Button data-ctl="CTL-P008-006" size="sm" leftIcon={LogOut} busy={signingOut} onClick={() => void signOut()}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </Row>
    </Card>
  );
}

/** Last in the section, on its own: what can't be undone. Red is for this (D-42); the confirm below is unchanged. */
function DangerCard({ role, writes, onDeleted, onInvite }: { role: ChSettingsData['role']; writes: ChSettingsWrites; onDeleted: () => void; onInvite: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const del = useDeleteAccount(writes, () => {
    setConfirming(false);
    onDeleted();
  });
  const alone = del.soleCoachOf;
  const close = () => {
    setConfirming(false);
    del.clearSoleCoach();
  };
  return (
    <>
      <Card id="set-danger" title="Danger zone" description="Things that can’t be undone." tone="danger">
        <Row label="Delete account" help={role === 'coach' ? 'Your team stays with its players. This can’t be undone.' : 'Your rounds stay, without your name. This can’t be undone.'}>
          <Button data-ctl="CTL-P008-007"
            size="sm"
            variant="danger"
            leftIcon={Trash2}
            onClick={() => {
              chTrail('settings delete account open');
              setTyped('');
              del.clearSoleCoach();
              setConfirming(true);
            }}
          >
            Delete account
          </Button>
        </Row>
      </Card>
      {/* CH-8604: a confirm rises and fades in; CH-8806: it traps focus, Esc closes, focus returns (native dialog). */}
      <Modal
        head="large"
        open={confirming}
        code={alone ? 'CH-8512' : 'CH-8501'}
        onClose={() => !del.pending && close()}
        icon={UserRound}
        title={alone ? 'Your team would have no coach' : 'Delete your account?'}
        description={alone ? undefined : 'This can’t be undone.'}
        footer={
          alone ? (
            <>
              <Button data-ctl="CTL-P008-104" variant="danger" busy={del.pending} onClick={() => void del.run(true)}>
                {del.pending ? 'Deleting…' : 'Delete anyway'}
              </Button>
              <Button data-ctl="CTL-P008-105"
                variant="primary"
                disabled={del.pending}
                onClick={() => {
                  close();
                  onInvite();
                }}
              >
                Invite another coach
              </Button>
            </>
          ) : (
            <>
              <Button data-ctl="CTL-P008-008" variant="secondary" disabled={del.pending} onClick={close}>
                Keep my account
              </Button>
              <Button data-ctl="CTL-P008-009"
                variant="danger"
                busy={del.pending} disabled={typed.trim().toLowerCase() !== 'delete'}
                onClick={() => void del.run(false)}
              >
                {del.pending ? 'Deleting…' : 'Delete account'}
              </Button>
            </>
          )
        }
      >
        {alone ? (
          <SoleCoachQuestion teams={alone} />
        ) : (
          <>
            <DeleteWords role={role} />
            <Field id="set-delete-type" kind="text" label="Type delete to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </>
        )}
      </Modal>
    </>
  );
}
