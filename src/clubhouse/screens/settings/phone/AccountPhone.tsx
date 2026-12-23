'use client';

import { useRef, useState } from 'react';
import { useCoachHelmConsent } from '@/hooks/coachhelm/coachhelm-consent';
import { privacyWords } from '../privacy-words';
import { initials } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { chTrail } from '../../../lib/track';
import { EMAIL_WAITING, emailProblem, passwordProblem, profileProblem, type ChProfileInput, type ChSettingsData, type ChSettingsWrites } from '../model';
import { SAVE_COPY, useAvatarUpload, useDeleteAccount, useWaitingEmail } from '../hooks';
import { focusProblemField, ReadFailed, useSaveAction } from '../parts';
import { useToast } from '../../../ui/Toast';
import { ActionSheet, FormSheet, useSheetDraft } from './sheets';
import { ActionRow, FieldRow, Group, NavRow, Problem } from './ui';
import { DeleteWords, DOWNLOAD_FIRST } from '../DeleteWords';
import { SoleCoachQuestion } from '../SoleCoachQuestion';
import { BlockedPeopleGroup } from '../BlockedPeople';
import { UsageShareGroup } from '../UsageShare';

/**
 * Account on the phone: Profile, the sign-in details and Delete account. The edit sheets (Profile, Email, Password) are
 * hosted by the page, because the identity row on the root opens Profile too.
 */
export function AccountPhone({
  data,
  writes,
  sentTo,
  onProfile,
  onEmail,
  onPassword,
  onDeleted,
  onTeam,
}: {
  data: ChSettingsData;
  writes: ChSettingsWrites;
  sentTo: string | null;
  onProfile: () => void;
  onEmail: () => void;
  onPassword: () => void;
  onDeleted: () => void;
  /** Opens the Team screen, where a coach invites another coach and finds the team's downloads. */
  onTeam: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const del = useDeleteAccount(writes, () => {
    setTyping(false);
    onDeleted();
  });
  const alone = del.soleCoachOf;
  const { waiting, sending, sendAgain } = useWaitingEmail(data, writes, sentTo);
  return (
    <>
      <Group title="Profile" note={data.role === 'coach' ? 'How players and staff see you across GolfHelm.' : 'How your coaches and teammates see you.'}>
        {data.profile.error ? (
          <ReadFailed bare what="Your profile" code="CH-8201" onRetry={writes.refresh} />
        ) : (
          <NavRow data-ctl="CTL-P008-053" label="Name and photo" value={data.profile.value.fullName} onClick={onProfile} />
        )}
      </Group>
      <Group title="Sign in" note={waiting ? `Waiting for you to confirm ${waiting}. ${EMAIL_WAITING}` : 'Where GolfHelm sends sign-in links and email notifications. You’ll confirm your current password before changing it.'}>
        <NavRow data-ctl="CTL-P008-054" label="Email" value={data.email ?? 'No email on file'} onClick={onEmail} />
        {waiting && <ActionRow data-ctl="CTL-P008-144" label={sending ? 'Sending…' : 'Send the link again'} disabled={sending} onClick={sendAgain} />}
        <NavRow data-ctl="CTL-P008-055" label="Password" disabled={!data.email} onClick={onPassword} />
      </Group>
      <PrivacyGroup />
      <UsageShareGroup />
      <BlockedPeopleGroup />
      <Group>
        <NavRow data-ctl="CTL-P008-056"
          label="Delete account"
          danger
          onClick={() => {
            chTrail('settings delete account open');
            setAsking(true);
          }}
        />
      </Group>

      <ActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        code="CH-8501"
        title="Delete your account?"
        message="You’ll see what goes and what stays before anything is deleted."
        actions={[
          {
            label: 'Delete account',
            onClick: () => {
              setAsking(false);
              setTyped('');
              del.clearSoleCoach();
              setTyping(true);
            },
          },
        ]}
      />
      <FormSheet
        open={typing}
        onClose={() => setTyping(false)}
        code={alone ? 'CH-8512' : 'CH-8510'}
        title="Delete account"
        actionLabel={del.pending ? 'Deleting…' : 'Delete'}
        danger
        busy={del.pending}
        actionDisabled={!!alone || typed.trim().toLowerCase() !== 'delete'}
        onAction={() => void del.run(false)}
        note={alone ? undefined : 'This can’t be undone.'}
      >
        {alone ? (
          <>
            <SoleCoachQuestion teams={alone} />
            <Group>
              <NavRow data-ctl="CTL-P008-106"
                label="Invite another coach"
                disabled={del.pending}
                onClick={() => {
                  setTyping(false);
                  onTeam();
                }}
              />
              <NavRow data-ctl="CTL-P008-107" label={del.pending ? 'Deleting…' : 'Delete anyway'} danger disabled={del.pending} onClick={() => void del.run(true)} />
            </Group>
          </>
        ) : (
          <>
          <DeleteWords role={data.role} />
          {data.role === 'coach' && (
            <Group>
              <NavRow data-ctl="CTL-P008-145"
                label={DOWNLOAD_FIRST}
                onClick={() => {
                  setTyping(false);
                  onTeam();
                }}
              />
            </Group>
          )}
          <div className="ch-setm-card">
            <FieldRow id="set-delete-type" kind="text" label="Type delete to confirm" autoCapitalize="none" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
          </>
        )}
      </FormSheet>
    </>
  );
}

/**
 * Privacy on the phone: CoachHelm's permission to send to Anthropic (App Store 5.1.2(i)), the same choice as the
 * desktop's Privacy card. Allowed: the row asks before withdrawing. Not allowed: the row opens the shell's consent
 * sheet. Outside the shell's consent gate (a fixture with none) the group is not drawn.
 */
export function PrivacyGroup() {
  const consent = useCoachHelmConsent();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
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
    <>
      <Group title="Privacy" note={allowed ? words.allowed : words.notAllowed}>
        <NavRow data-ctl="CTL-P008-101" label="CoachHelm and Anthropic" value={allowed ? 'Allowed' : 'Not allowed'} onClick={() => (allowed ? setAsking(true) : consent.review())} />
      </Group>
      <ActionSheet
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        title="Withdraw permission?"
        message={words.confirm}
        actions={[{ label: 'Withdraw', onClick: () => void withdraw() }]}
      />
    </>
  );
}

/** Profile: photo, name and the email, in a full-height sheet. Save stays off until something changes (CH-8101, CH-8102). */
export function ProfileSheet({
  open,
  onClose,
  data,
  profile,
  writes,
  onChangeEmail,
}: {
  open: boolean;
  onClose: () => void;
  data: ChSettingsData;
  profile: ChProfileInput;
  writes: ChSettingsWrites;
  onChangeEmail: () => void;
}) {
  const coach = data.role === 'coach';
  const { draft, setDraft, dirty } = useSheetDraft<ChProfileInput>(profile, open);
  const file = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useAvatarUpload(writes, (url) => setDraft((d) => ({ ...d, avatarUrl: url })));
  const save = useSaveAction('settings.saveProfile', writes.saveProfile, SAVE_COPY.profile, () => {
    writes.refresh();
    onClose();
  });
  // The coin keeps the saved initials while the name is being edited or is empty.
  const name = (coach ? draft.fullName : `${draft.firstName} ${draft.lastName}`).trim() || profile.fullName;
  const invalid = profileProblem(data.role, draft);
  // A photo that doesn't load falls back to the initials (the URL stays, so Replace and Remove still apply).
  const [broken, setBroken] = useState<string | null>(null);
  const photo = draft.avatarUrl && draft.avatarUrl !== broken ? draft.avatarUrl : null;
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      full
      title="Profile"
      actionLabel={save.pending ? 'Saving…' : 'Save'}
      busy={save.pending}
      dirty={dirty}
      actionDisabled={!dirty || !!invalid}
      onAction={() => void save.run(draft)}
      note="Save turns on once something changes. Swiping down with changes asks first."
    >
      <div className="ch-setm-photo">
        <span className={'ch-setm-coin is-big' + (uploading ? ' is-busy' : '')} data-ch-code={draft.avatarUrl ? undefined : 'CH-8304'}>
          {photo ? (
            // A user-uploaded storage URL, shown as a plain image.
            <img src={photo} alt="" width={84} height={84} onError={() => setBroken(photo)} />
          ) : (
            initials(name || 'You')
          )}
        </span>
        <div className="ch-setm-photo__acts">
          <button data-ctl="CTL-P008-057" type="button" className="ch-setm-link" disabled={uploading} onClick={() => file.current?.click()}>
            {uploading ? 'Uploading…' : draft.avatarUrl ? 'Replace photo' : 'Add photo'}
          </button>
          {draft.avatarUrl && !uploading && (
            <button data-ctl="CTL-P008-058" type="button" className="ch-setm-link is-quiet" onClick={() => setDraft((d) => ({ ...d, avatarUrl: null }))}>
              Remove photo
            </button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          hidden
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (picked) void upload(picked);
          }}
        />
      </div>

      <div className="ch-setm-card">
        {coach ? (
          <>
            <FieldRow id="set-fullname" kind="name" label="Full name" inline value={draft.fullName} onChange={(e) => { const value = e.target.value; setDraft((d) => ({ ...d, fullName: value })); }} />
            <FieldRow
              id="set-title"
              kind="text"
              label="Title"
              inline
              placeholder="Assistant coach"
              maxLength={100}
              autoComplete="organization-title"
              value={draft.title}
              onChange={(e) => { const value = e.target.value; setDraft((d) => ({ ...d, title: value })); }}
            />
          </>
        ) : (
          <>
            <FieldRow id="set-first" kind="name" label="First name" inline autoComplete="given-name" value={draft.firstName} onChange={(e) => { const value = e.target.value; setDraft((d) => ({ ...d, firstName: value })); }} />
            <FieldRow id="set-last" kind="name" label="Last name" inline autoComplete="family-name" value={draft.lastName} onChange={(e) => { const value = e.target.value; setDraft((d) => ({ ...d, lastName: value })); }} />
          </>
        )}
      </div>
      {invalid && dirty && <Problem problem={invalid} />}

      <Group title="Email" note="Where GolfHelm sends sign-in links and email notifications.">
        <button data-ctl="CTL-P008-059" type="button" className="ch-setm-row is-nav" onClick={onChangeEmail}>
          <span className="ch-setm-row__l">{data.email ?? 'No email on file'}</span> <span className="ch-setm-row__v is-link">Change</span>
        </button>
      </Group>
    </FormSheet>
  );
}

/** Change email: the new address, and a confirmation sent to it (CH-8003, CH-8103, CH-8104). Enter sends it (82001). */
export function EmailSheet({ open, onClose, email, writes, onSent }: { open: boolean; onClose: () => void; email: string | null; writes: ChSettingsWrites; onSent: (to: string) => void }) {
  const [next, setNext] = useState('');
  const [touched, setTouched] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNext('');
      setTouched(false);
    }
  }
  const send = useSaveAction('settings.changeEmail', writes.changeEmail, SAVE_COPY.email, (_r, v) => {
    onSent(v);
    onClose();
  });
  const problem = next.trim() ? emailProblem(next, email) : null;
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title="Change email"
      actionLabel={send.pending ? 'Sending…' : 'Send'}
      busy={send.pending}
      dirty={next.trim() !== ''}
      actionDisabled={!next.trim()}
      onAction={() => {
        setTouched(true);
        if (problem || !next.trim()) {
          focusProblemField(problem);
          return;
        }
        void send.run(next.trim());
      }}
      note="We email a link to the new address. Your current email works until you open it."
    >
      <div className="ch-setm-card">
        <FieldRow
          id="set-newemail"
          kind="email"
          label="New email"
          placeholder="name@school.edu"
          value={next}
          error={touched ? problem : null}
          onChange={(e) => setNext(e.target.value)}
          onBlur={() => setTouched(true)}
        />
      </div>
    </FormSheet>
  );
}

/** Change password: the current one first, then the new one twice (CH-8004, CH-8105 to CH-8107). */
export function PasswordSheet({ open, onClose, hasEmail, writes }: { open: boolean; onClose: () => void; hasEmail: boolean; writes: ChSettingsWrites }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCur('');
      setNext('');
      setConfirm('');
      setTried(false);
    }
  }
  const change = useSaveAction('settings.changePassword', writes.changePassword, SAVE_COPY.password, () => onClose());
  const problem = passwordProblem(cur, next, confirm);
  const invalidAt = (id: string) => (tried && problem?.field === id ? true : undefined);
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title="Password"
      actionLabel={change.pending ? 'Updating…' : 'Update'}
      busy={change.pending}
      dirty={!!(cur || next || confirm)}
      actionDisabled={!hasEmail || !(cur || next || confirm)}
      onAction={() => {
        setTried(true);
        if (problem) {
          focusProblemField(problem);
          return;
        }
        void change.run(cur, next);
      }}
      note="You’ll confirm your current password first."
    >
      <div className="ch-setm-card">
        {/* The field the problem names is marked invalid; its words are the Problem line under the card. The current
            password's Return moves on to the new one ("go" here submitted Update with two boxes still empty). */}
        <FieldRow id="set-pw-cur" kind="password" label="Current password" enterKeyHint="next" aria-invalid={invalidAt('set-pw-cur')} value={cur} onChange={(e) => setCur(e.target.value)} />
        <FieldRow id="set-pw-new" kind="new-password" label="New password" help="8 or more characters, with upper and lower case, a number and a symbol." aria-invalid={invalidAt('set-pw-new')} value={next} onChange={(e) => setNext(e.target.value)} />
        <FieldRow id="set-pw-confirm" kind="new-password" label="Confirm new password" aria-invalid={invalidAt('set-pw-confirm')} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {tried && problem && <Problem problem={problem} />}
    </FormSheet>
  );
}
